import CoreLocation
import XCTest
@testable import KoroMaps

/// The outbox's rules: what is written down, what is refused, and the rounding that keeps
/// a report from carrying more precision than the product promised.
///
/// The clock is moved by the test, so "within a minute" and "in ten minutes" are exact
/// rather than waited for. Not run: there is no simulator in the environment that wrote it.
final class ReportOutboxTests: XCTestCase {

    /// Moved by the test. `@unchecked Sendable` because the closure the outbox holds is
    /// `@Sendable` and this is only ever touched from the test method.
    private final class Clock: @unchecked Sendable {
        var now = Date(timeIntervalSince1970: 1_800_000_000)
    }

    private let cbd = CLLocationCoordinate2D(latitude: -37.8165, longitude: 144.9690)

    private func makeOutbox() throws -> (outbox: ReportOutbox, fileURL: URL, clock: Clock) {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-reports-\(UUID().uuidString)", isDirectory: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: directory) }
        let clock = Clock()
        let outbox = ReportOutbox(fileURL: directory.appendingPathComponent("reports.json"), now: { clock.now })
        return (outbox, directory.appendingPathComponent("reports.json"), clock)
    }

    // MARK: Saving

    func testASavedReportIsThereForTheNextLaunch() async throws {
        let (outbox, fileURL, _) = try makeOutbox()
        _ = try await outbox.add(kind: .traffic, subtype: "Stopped", at: cbd)

        // A second instance over the same file is what a relaunch does.
        let reopened = ReportOutbox(fileURL: fileURL)
        let pending = try await reopened.pending()
        XCTAssertEqual(pending.count, 1)
        XCTAssertEqual(pending.first?.kind, .traffic)
        XCTAssertEqual(pending.first?.subtype, "Stopped")
    }

    func testTheLocationIsRoundedBeforeItIsWritten() async throws {
        let (outbox, _, _) = try makeOutbox()
        let precise = CLLocationCoordinate2D(latitude: -37.81651234, longitude: 144.96912345)
        let report = try await outbox.add(kind: .hazard, subtype: "On the road", at: precise)

        XCTAssertEqual(report.latitude, -37.817, accuracy: 0.000_000_1)
        XCTAssertEqual(report.longitude, 144.969, accuracy: 0.000_000_1)

        let moved = PlaceIndex.metres(from: precise, to: report.coordinate)
        XCTAssertLessThan(moved, 100, "rounding must not move the report further than it promised")
    }

    // MARK: Refusals

    func testTheSameKindAtTheSameSpotWithinAMinuteIsRefused() async throws {
        let (outbox, _, clock) = try makeOutbox()
        _ = try await outbox.add(kind: .traffic, subtype: "Stopped", at: cbd)

        do {
            _ = try await outbox.add(kind: .traffic, subtype: "Slow", at: cbd)
            XCTFail("a second traffic report at the same spot must be refused")
        } catch let refusal as ReportRefusal {
            guard case .duplicate = refusal else {
                return XCTFail("expected a duplicate refusal, got \(refusal)")
            }
            XCTAssertTrue(
                refusal.message.contains("traffic"),
                "the sentence has to say what was already reported"
            )
        }

        // A minute later it is a new fact, not a repeat.
        clock.now = clock.now.addingTimeInterval(61)
        _ = try await outbox.add(kind: .traffic, subtype: "Slow", at: cbd)
        let count = try await outbox.count()
        XCTAssertEqual(count, 2)
    }

    func testADifferentKindAtTheSameSpotIsNotADuplicate() async throws {
        let (outbox, _, _) = try makeOutbox()
        _ = try await outbox.add(kind: .traffic, subtype: "Stopped", at: cbd)
        _ = try await outbox.add(kind: .hazard, subtype: "On the road", at: cbd)
        let count = try await outbox.count()
        XCTAssertEqual(count, 2, "a crash and a hazard can both be true of one spot")
    }

    func testTheFifthReportInTenMinutesIsRefused() async throws {
        let (outbox, _, clock) = try makeOutbox()
        for (index, kind) in [ReportKind.traffic, .crash, .hazard, .closure].enumerated() {
            clock.now = clock.now.addingTimeInterval(Double(index) * 30)
            _ = try await outbox.add(kind: kind, subtype: kind.defaultSubtype, at: cbd)
        }

        do {
            _ = try await outbox.add(kind: .camera, subtype: "Fixed", at: cbd)
            XCTFail("the fifth report inside ten minutes must be refused")
        } catch let refusal as ReportRefusal {
            guard case .rateLimited(let retryAfter, let limit) = refusal else {
                return XCTFail("expected a rate limit, got \(refusal)")
            }
            XCTAssertEqual(limit, 4)
            XCTAssertGreaterThan(retryAfter, 0)
            XCTAssertTrue(refusal.message.contains("ten minutes"))
        }

        // The window slides: once the oldest is more than ten minutes old, there is room.
        clock.now = clock.now.addingTimeInterval(11 * 60)
        _ = try await outbox.add(kind: .camera, subtype: "Fixed", at: cbd)
        let count = try await outbox.count()
        XCTAssertEqual(count, 5)
    }

    // MARK: An unreadable file

    /// A `reports.json` that exists but cannot be decoded, the way a half-written or
    /// hand-edited one looks.
    private func writeDamagedQueue(to fileURL: URL) throws {
        try FileManager.default.createDirectory(
            at: fileURL.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        try Data(#"[{"id":"not a report"}]"#.utf8).write(to: fileURL)
    }

    func testAnUnreadableQueueIsNotReportedAsNone() async throws {
        let (_, fileURL, _) = try makeOutbox()
        try writeDamagedQueue(to: fileURL)
        let damaged = try Data(contentsOf: fileURL)

        let reader = ReportOutbox(fileURL: fileURL)
        do {
            let count = try await reader.count()
            XCTFail("a queue it cannot read must not be reported as \(count) reports")
        } catch let kept as ReportOutbox.Unreadable {
            let keptBytes = try Data(contentsOf: kept.keptAt)
            XCTAssertEqual(
                keptBytes,
                damaged,
                "the bytes are kept, not swapped for an empty queue"
            )
            XCTAssertFalse(
                FileManager.default.fileExists(atPath: fileURL.path),
                "the unreadable file is moved aside, so nothing can write over it"
            )
        }
    }

    func testAnUnreadableQueueIsNotOverwrittenAndTheNextReportStartsANewOne() async throws {
        let (outbox, fileURL, _) = try makeOutbox()
        try writeDamagedQueue(to: fileURL)
        let damaged = try Data(contentsOf: fileURL)

        do {
            _ = try await outbox.add(kind: .traffic, subtype: "Stopped", at: cbd)
            XCTFail("an add over a queue it cannot read must refuse, not start from empty")
        } catch let kept as ReportOutbox.Unreadable {
            let keptBytes = try Data(contentsOf: kept.keptAt)
            XCTAssertEqual(keptBytes, damaged)
        }

        // One tap later the loop works again: the file it could not read is out of the way.
        _ = try await outbox.add(kind: .traffic, subtype: "Stopped", at: cbd)
        let pending = try await outbox.pending()
        XCTAssertEqual(pending.count, 1)
        XCTAssertEqual(pending.first?.kind, .traffic)
    }

    // MARK: Undo and the cap

    func testUndoRemovesTheReportFromDisk() async throws {
        let (outbox, fileURL, _) = try makeOutbox()
        let report = try await outbox.add(kind: .police, subtype: "Visible", at: cbd)
        try await outbox.remove(id: report.id)

        let reopened = ReportOutbox(fileURL: fileURL)
        let pending = try await reopened.pending()
        XCTAssertTrue(pending.isEmpty, "undo has to reach the file, not just the cache")
    }

    // MARK: Order

    /// Newest first, and a report added in the same second as the one before it stays
    /// above it: the sheet shows what was just added at the top.
    func testAReportAddedInTheSameSecondIsListedFirst() async throws {
        let (outbox, _, _) = try makeOutbox()
        _ = try await outbox.add(kind: .traffic, subtype: "Stopped", at: cbd)
        _ = try await outbox.add(kind: .hazard, subtype: "On the road", at: cbd)

        let pending = try await outbox.pending()
        XCTAssertEqual(pending.map(\.kind), [.hazard, .traffic], "the report just added is at the top")
    }

    func testTheQueueKeepsTheNewestTwoHundredReports() async throws {
        let (outbox, _, clock) = try makeOutbox()
        var firstID: UUID?
        for index in 0..<205 {
            // Eleven minutes apart: no duplicate and no rate limit, so this measures the
            // cap alone.
            if index > 0 { clock.now = clock.now.addingTimeInterval(11 * 60) }
            let report = try await outbox.add(kind: .hazard, subtype: "On the road", at: cbd)
            if index == 0 { firstID = report.id }
        }

        let pending = try await outbox.pending()
        XCTAssertEqual(pending.count, 200, "a queue without a cap is a queue that grows until the phone is full")
        XCTAssertFalse(pending.contains { $0.id == firstID }, "the oldest report is the one that goes")
    }
}
