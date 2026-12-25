import CoreLocation
import XCTest
@testable import KoroMaps

/// Lucky Dip: the past-trip list and the random pick. Each test uses its own visits file
/// in a temporary folder, so the phone's real list is never read or written. Not run on
/// a simulator: there is none here.
final class LuckyDipTests: XCTestCase {

    private func makeFileURL() -> URL {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-visits-\(UUID().uuidString)", isDirectory: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: directory) }
        return directory.appendingPathComponent("visits.json")
    }

    // MARK: The list

    func testAPlannedTripIsRememberedAndTheSamePlaceCountsUp() {
        let t0 = Date(timeIntervalSince1970: 1_800_000_000)
        var visits = LuckyDip.record([], id: "a", name: "Kmart Mildura", latitude: -34.18, longitude: 142.15, at: t0)
        visits = LuckyDip.record(visits, id: "b", name: "K Hub Portland", latitude: -38.35, longitude: 141.6, at: t0.addingTimeInterval(10))
        XCTAssertEqual(visits.map(\.name), ["K Hub Portland", "Kmart Mildura"])

        visits = LuckyDip.record(visits, id: "a", name: "Kmart Mildura", latitude: -34.18, longitude: 142.15, at: t0.addingTimeInterval(20))
        XCTAssertEqual(visits.map(\.id), ["a", "b"], "planning the same place again moves it to the front")
        XCTAssertEqual(visits.first?.count, 2, "and counts it, not a second row")
        XCTAssertEqual(visits.first?.lastVisited, t0.addingTimeInterval(20))
        XCTAssertEqual(visits.count, 2)
    }

    func testTheListKeepsOnlyTheNewestSixtyPlaces() {
        let t0 = Date(timeIntervalSince1970: 1_800_000_000)
        var visits: [PastVisit] = []
        for i in 0..<(LuckyDip.maxVisits + 5) {
            visits = LuckyDip.record(visits, id: "x\(i)", name: "Place \(i)", latitude: -37.8, longitude: 144.9, at: t0.addingTimeInterval(Double(i)))
        }
        XCTAssertEqual(visits.count, LuckyDip.maxVisits)
        XCTAssertEqual(visits.first?.id, "x\(LuckyDip.maxVisits + 4)")
        XCTAssertFalse(visits.contains { $0.id == "x0" }, "the oldest places fall off the end")
    }

    func testStoredVisitsSurviveARelaunch() {
        let fileURL = makeFileURL()
        let first = VisitStore(fileURL: fileURL)
        XCTAssertTrue(first.visits.isEmpty)
        first.record(id: "a", name: "Kmart Mildura", coordinate: CLLocationCoordinate2D(latitude: -34.18, longitude: 142.15))
        first.record(id: "a", name: "Kmart Mildura", coordinate: CLLocationCoordinate2D(latitude: -34.18, longitude: 142.15))
        first.record(id: "b", name: "K Hub Portland", coordinate: CLLocationCoordinate2D(latitude: -38.35, longitude: 141.6))

        let second = VisitStore(fileURL: fileURL)
        XCTAssertEqual(second.visits.map(\.id), ["b", "a"])
        XCTAssertEqual(second.visits.first { $0.id == "a" }?.count, 2)
        XCTAssertEqual(second.visits.first { $0.id == "a" }?.latitude ?? 0, -34.18, accuracy: 0.0001)
    }

    func testADamagedVisitsFileReadsAsEmpty() throws {
        let fileURL = makeFileURL()
        try FileManager.default.createDirectory(at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("not a list".utf8).write(to: fileURL)
        XCTAssertTrue(VisitStore(fileURL: fileURL).visits.isEmpty)
    }

    // MARK: The pick

    private func visit(_ id: String, count: Int, last: Date) -> PastVisit {
        PastVisit(id: id, name: "Place \(id)", latitude: -37.8, longitude: 144.9, count: count, lastVisited: last)
    }

    func testLuckyDipPicksOnlyFromPastVisitsWeightedByVisitsAndRecency() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        // a: 3 trips, last one 31 days ago -> 3 shares. b: 1 trip yesterday -> 1 + 1 recent = 2 shares.
        let a = visit("a", count: 3, last: now.addingTimeInterval(-31 * 24 * 60 * 60))
        let b = visit("b", count: 1, last: now.addingTimeInterval(-24 * 60 * 60))
        let visits = [a, b]

        XCTAssertEqual(LuckyDip.pick(from: visits, now: now, random: { 0 })?.id, "a")
        XCTAssertEqual(LuckyDip.pick(from: visits, now: now, random: { 0.59 })?.id, "a", "the first 3/5 of the roll")
        XCTAssertEqual(LuckyDip.pick(from: visits, now: now, random: { 0.61 })?.id, "b", "the last 2/5 of the roll")
        XCTAssertEqual(LuckyDip.pick(from: visits, now: now, random: { 1 })?.id, "b", "a roll of 1 stays in range")
        XCTAssertNil(LuckyDip.pick(from: [], now: now, random: { 0.5 }), "nothing is invented when there are no past trips")
    }

    func testSpinAgainLeavesOutThePlaceJustShownWhenThereIsAnother() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let a = visit("a", count: 5, last: now)
        let b = visit("b", count: 1, last: now)
        XCTAssertEqual(LuckyDip.pick(from: [a, b], now: now, excluding: "a", random: { 0 })?.id, "b")
        XCTAssertEqual(LuckyDip.pick(from: [a, b], now: now, excluding: "b", random: { 0 })?.id, "a")
        XCTAssertEqual(LuckyDip.pick(from: [a], now: now, excluding: "a", random: { 0.5 })?.id, "a", "the only place stays")
    }
}
