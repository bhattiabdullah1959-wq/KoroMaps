import XCTest
@testable import KoroMaps

/// Track maths, GPX output and the track store: the parts of recording that can be
/// checked without a location manager or a phone. A real GPS fix, background recording
/// and a locked screen are covered by `TEST-PROTOCOL.md`.
final class TrackTests: XCTestCase {

    /// 2027-01-15T08:00:00Z, a plain UTC moment so the GPX time string is exact.
    private let start = Date(timeIntervalSince1970: 1_800_000_000)

    private func point(
        _ latitude: Double,
        _ longitude: Double,
        ele: Double? = nil,
        offset: TimeInterval = 0
    ) -> TrackPoint {
        TrackPoint(
            latitude: latitude,
            longitude: longitude,
            elevation: ele,
            at: start.addingTimeInterval(offset),
            horizontalAccuracy: 5
        )
    }

    private func sampleTrack(name: String = "Walk") -> Track {
        Track(
            name: name,
            startedAt: start,
            endedAt: start.addingTimeInterval(120),
            points: [
                point(-37.8165, 144.9690, ele: 20),
                point(-37.8065, 144.9690, ele: 50, offset: 120),
            ]
        )
    }

    // MARK: Distance and elevation

    func testDistanceBetweenTwoPointsFollowsTheEarth() {
        // 0.01 degree of latitude is about 1.11 km anywhere.
        let metres = TrackMath.distance([point(-37.8165, 144.9690), point(-37.8065, 144.9690)])
        XCTAssertEqual(metres, 1112, accuracy: 15)
    }

    func testDistanceIsZeroForFewerThanTwoPoints() {
        XCTAssertEqual(TrackMath.distance([]), 0, accuracy: 0.0001)
        XCTAssertEqual(TrackMath.distance([point(-37.8, 144.9)]), 0, accuracy: 0.0001)
    }

    func testElevationNoiseBelowTheGateIsNotAClimb() {
        let points = [
            point(-37.8, 144.9, ele: 100),
            point(-37.8, 144.9, ele: 100.4),
            point(-37.8, 144.9, ele: 99.6),
            point(-37.8, 144.9, ele: 100.3),
        ]
        XCTAssertEqual(TrackMath.elevationGain(points), 0, accuracy: 0.001)
        XCTAssertEqual(TrackMath.elevationLoss(points), 0, accuracy: 0.001)
    }

    func testElevationGainAndLossFollowTheClimbAndTheDescent() {
        let points = [
            point(-37.8, 144.9, ele: 100),
            point(-37.8, 144.9, ele: 105),
            point(-37.8, 144.9, ele: 103),
            point(-37.8, 144.9, ele: 108),
        ]
        XCTAssertEqual(TrackMath.elevationGain(points), 10, accuracy: 0.001)
        XCTAssertEqual(TrackMath.elevationLoss(points), 2, accuracy: 0.001)
    }

    func testPointsWithoutAltitudeAreIgnoredForGain() {
        let points = [
            point(-37.8, 144.9, ele: nil),
            point(-37.8, 144.9, ele: 50),
            point(-37.8, 144.9, ele: nil),
            point(-37.8, 144.9, ele: 60),
        ]
        XCTAssertEqual(TrackMath.elevationGain(points), 10, accuracy: 0.001)
    }

    func testTrackStatsComeFromItsPoints() {
        let track = sampleTrack()
        XCTAssertEqual(track.distanceM, 1112, accuracy: 15)
        XCTAssertEqual(track.ascentM, 30, accuracy: 0.001)
        XCTAssertEqual(track.elapsed, 120, accuracy: 0.001)
        XCTAssertTrue(track.isFinished)
    }

    func testARunningTrackCountsUpToItsLastFix() {
        let track = Track(
            name: "Running",
            startedAt: start,
            points: [point(-37.8165, 144.9690, offset: 0), point(-37.8160, 144.9690, offset: 45)]
        )
        XCTAssertFalse(track.isFinished)
        XCTAssertEqual(track.elapsed, 45, accuracy: 0.001)
    }

    // MARK: GPX

    func testGpxDocumentIsVersion11AndCarriesEveryPoint() {
        let track = Track(
            name: "Flinders & <Peak>",
            startedAt: start,
            endedAt: start.addingTimeInterval(60),
            points: [
                point(-37.8165, 144.9690, ele: 12.34, offset: 0),
                point(-37.8160, 144.9695, ele: nil, offset: 30),
            ]
        )
        let gpx = GpxWriter.document(for: track)
        XCTAssertTrue(gpx.hasPrefix("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"))
        XCTAssertTrue(gpx.contains("<gpx version=\"1.1\" creator=\"Koro Maps\""))
        XCTAssertTrue(gpx.contains("xmlns=\"http://www.topografix.com/GPX/1/1\""))
        XCTAssertTrue(
            gpx.contains("<name>Flinders &amp; &lt;Peak&gt;</name>"),
            "special characters in the name have to be escaped"
        )
        XCTAssertTrue(gpx.contains("<trkpt lat=\"-37.816500\" lon=\"144.969000\">"))
        XCTAssertTrue(gpx.contains("<ele>12.3</ele>"))
        XCTAssertEqual(gpx.components(separatedBy: "<ele>").count - 1, 1, "a point without altitude has no ele element")
        XCTAssertTrue(gpx.contains("<time>2027-01-15T08:00:00Z</time>"), "times are UTC")
        XCTAssertTrue(gpx.contains("<time>2027-01-15T08:00:30Z</time>"))
        XCTAssertEqual(gpx.components(separatedBy: "<trkpt ").count - 1, 2)
        XCTAssertTrue(gpx.hasSuffix("</gpx>\n"))
    }

    func testATrackWithNoPointsGivesAnEmptySegment() {
        let gpx = GpxWriter.document(for: Track(name: "Empty", startedAt: start))
        XCTAssertTrue(gpx.contains("<trkseg>"))
        XCTAssertTrue(gpx.contains("</trkseg>"))
        XCTAssertFalse(gpx.contains("<trkpt"))
    }

    func testFileStemKeepsLettersAndDigitsOnly() {
        XCTAssertEqual(GpxWriter.fileStem(for: "Track 24 Dec 2026, 10:30"), "Track-24-Dec-2026-10-30")
        XCTAssertEqual(GpxWriter.fileStem(for: "  /\\ "), "track")
        XCTAssertEqual(GpxWriter.fileStem(for: "Flinders-Peak"), "Flinders-Peak")
    }

    func testDefaultTrackNameCarriesTheDate() {
        let name = TrackRecorder.defaultName(for: start)
        XCTAssertTrue(name.hasPrefix("Track "))
        XCTAssertTrue(name.contains(","), "the name is \"Track <date>, <time>\"")
        XCTAssertTrue(name.count > "Track ".count + 8)
    }

    // MARK: Store

    private func makeStore() -> TrackStore {
        let root = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-tracks-\(UUID().uuidString)", isDirectory: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: root) }
        return TrackStore(
            directory: root.appendingPathComponent("tracks", isDirectory: true),
            exportsDirectory: root.appendingPathComponent("export", isDirectory: true)
        )
    }

    func testAFinishedTrackIsSavedAsIndexAndGpxAndReadBack() throws {
        let store = makeStore()
        let track = sampleTrack()
        try store.save(track)

        XCTAssertTrue(FileManager.default.fileExists(atPath: store.gpxURL(for: track.id).path))
        let gpx = try String(contentsOf: store.gpxURL(for: track.id), encoding: .utf8)
        XCTAssertTrue(gpx.contains("<trkpt "))
        let loaded = store.loadTracks()
        XCTAssertEqual(loaded.map(\.id), [track.id])
        XCTAssertEqual(loaded.first?.points.count, 2)
        XCTAssertEqual(loaded.first?.name, "Walk")
    }

    func testAnEmptyTrackIsNotSaved() {
        let store = makeStore()
        XCTAssertThrowsError(try store.save(Track(name: "Empty", startedAt: start))) { error in
            XCTAssertEqual(error as? TrackStoreError, .empty)
        }
        XCTAssertTrue(store.loadTracks().isEmpty)
    }

    func testRenameRewritesTheGpxAndDeleteRemovesBothCopies() throws {
        let store = makeStore()
        let track = sampleTrack()
        try store.save(track)

        try store.rename(id: track.id, to: "  River walk  ")
        XCTAssertEqual(store.loadTracks().first?.name, "River walk")
        let gpx = try String(contentsOf: store.gpxURL(for: track.id), encoding: .utf8)
        XCTAssertTrue(gpx.contains("<name>River walk</name>"))

        try store.delete(id: track.id)
        XCTAssertTrue(store.loadTracks().isEmpty)
        XCTAssertFalse(FileManager.default.fileExists(atPath: store.gpxURL(for: track.id).path))
    }

    func testExportCopiesTheTrackIntoTheExportFolder() throws {
        let store = makeStore()
        let track = sampleTrack(name: "Flinders Peak")
        try store.save(track)

        let exported = try store.export(track)
        XCTAssertEqual(exported.lastPathComponent, "Flinders-Peak.gpx")
        XCTAssertEqual(exported.deletingLastPathComponent().lastPathComponent, "export")
        let text = try String(contentsOf: exported, encoding: .utf8)
        XCTAssertTrue(text.contains("creator=\"Koro Maps\""))
        XCTAssertTrue(text.contains("<trkpt "))
    }

    func testTheActiveRecordingSurvivesOnDiskUntilRemoved() throws {
        let store = makeStore()
        var track = sampleTrack()
        track.endedAt = nil
        try store.saveActive(track)

        let reopened = TrackStore(directory: store.directory, exportsDirectory: store.exportsDirectory)
        XCTAssertEqual(reopened.loadActive()?.id, track.id)
        XCTAssertEqual(reopened.loadActive()?.points.count, 2)

        try reopened.saveActive(nil)
        XCTAssertNil(reopened.loadActive())
    }

    func testTracksAreListedNewestFirst() throws {
        let store = makeStore()
        let older = sampleTrack(name: "Older")
        let newer = Track(
            name: "Newer",
            startedAt: start.addingTimeInterval(3600),
            endedAt: start.addingTimeInterval(3700),
            points: [
                point(-37.8, 144.9, offset: 3600),
                point(-37.79, 144.9, offset: 3700),
            ]
        )
        try store.save(older)
        try store.save(newer)

        XCTAssertEqual(store.loadTracks().map(\.name), ["Newer", "Older"])
    }
}
