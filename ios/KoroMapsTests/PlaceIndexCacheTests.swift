import XCTest
@testable import KoroMaps

/// The cache keeps one decoded index per pack and must drop it when the pack goes away —
/// including when the drop happens while a decode is already running.
///
/// These tests schedule that interleaving instead of hoping for it: the cache takes its
/// loader as a parameter, so a test can hold the first decode open, forget the pack, and
/// only then let the decode finish. None of this has been run — there is no simulator in
/// the environment that wrote it.
final class PlaceIndexCacheTests: XCTestCase {

    // MARK: Fixtures

    private func temporaryIndexURL() throws -> URL {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: directory) }
        return directory.appendingPathComponent("places.json")
    }

    private func write(_ names: [String], to url: URL) throws {
        let rows = names.enumerated().map { index, name in
            """
            {"id":"\(index)","name":"\(name)","kind":"local","latitude":-37.81,"longitude":144.96}
            """
        }
        let document = "{\"places\":[" + rows.joined(separator: ",") + "]}"
        try document.write(to: url, atomically: true, encoding: .utf8)
    }

    // MARK: Forgetting

    /// The case that was wrong before the generation guard: `index(for:)` leaves the actor
    /// for its decode, `forget` runs in between, then the decode writes the pack back.
    func testForgetWhileDecodingIsNotUndoneByThatDecode() async throws {
        let url = try temporaryIndexURL()
        try write(["Alpha Street"], to: url)

        let started = expectation(description: "the first decode started")
        let gate = DecodeGate(started: started)
        let cache = PlaceIndexCache(load: { source in
            gate.holdFirstDecode()
            return try PlaceIndex.load(from: source)
        })

        let inFlight = Task { try await cache.index(for: url, packID: "au-vic") }
        await fulfillment(of: [started], timeout: 10)

        await cache.forget(packID: "au-vic")
        gate.releaseDecode()
        let decoded = try await inFlight.value
        XCTAssertFalse(decoded.fromCache, "the caller still receives the index it asked for")

        let next = try await cache.index(for: url, packID: "au-vic")
        XCTAssertFalse(next.fromCache, "a decode that finished after forget must not be kept")
    }

    func testForgetAfterACachedDecodeDropsIt() async throws {
        let url = try temporaryIndexURL()
        try write(["Alpha Street"], to: url)
        let cache = PlaceIndexCache()

        _ = try await cache.index(for: url, packID: "au-vic")
        let hit = try await cache.index(for: url, packID: "au-vic")
        XCTAssertTrue(hit.fromCache)

        await cache.forget(packID: "au-vic")
        let after = try await cache.index(for: url, packID: "au-vic")
        XCTAssertFalse(after.fromCache)
    }

    func testForgetLeavesAnotherPacksEntryAlone() async throws {
        let url = try temporaryIndexURL()
        try write(["Alpha Street"], to: url)
        let cache = PlaceIndexCache()

        _ = try await cache.index(for: url, packID: "au-vic")
        await cache.forget(packID: "nz-akl")

        let hit = try await cache.index(for: url, packID: "au-vic")
        XCTAssertTrue(hit.fromCache, "forgetting another pack must not evict this one")
    }

    /// Why `PackStore.importPack` forgets as well as `delete`: a re-import can write a file
    /// of the same size within the same second, which the size-and-date key cannot tell
    /// apart. Without the forget, the old contents would be served and nothing would know.
    func testReimportWithTheSameKeyIsOnlyCaughtByForget() async throws {
        let url = try temporaryIndexURL()
        // One fixed date for both versions: restoring the original date would depend on how
        // FileManager rounds it, and the fixture would then fail for the wrong reason.
        let stamp = Date(timeIntervalSince1970: 1_700_000_000)

        try write(["Alpha Street"], to: url)
        try FileManager.default.setAttributes([.modificationDate: stamp], ofItemAtPath: url.path)
        let cache = PlaceIndexCache()
        _ = try await cache.index(for: url, packID: "au-vic")
        let firstAttributes = try FileManager.default.attributesOfItem(atPath: url.path)
        let firstSize = try XCTUnwrap(firstAttributes[.size] as? NSNumber)

        // Same byte count, different name, same date: the key cannot see the change.
        try write(["Bravo Street"], to: url)
        try FileManager.default.setAttributes([.modificationDate: stamp], ofItemAtPath: url.path)
        let secondAttributes = try FileManager.default.attributesOfItem(atPath: url.path)
        let secondSize = try XCTUnwrap(secondAttributes[.size] as? NSNumber)
        XCTAssertEqual(secondSize, firstSize, "the fixture must keep the size equal or this proves nothing")

        let stale = try await cache.index(for: url, packID: "au-vic")
        XCTAssertTrue(stale.fromCache, "same size and date: the key cannot see the change")
        XCTAssertTrue(
            stale.index.search("Bravo", near: nil).isEmpty,
            "which is exactly why a replacement has to forget rather than trust the key"
        )

        await cache.forget(packID: "au-vic")
        let fresh = try await cache.index(for: url, packID: "au-vic")
        XCTAssertFalse(fresh.fromCache)
        XCTAssertEqual(fresh.index.search("Bravo", near: nil).count, 1)
    }
}

/// Holds the first decode open until the test releases it, so the race is deterministic.
///
/// `@unchecked Sendable` because the loader closure is `@Sendable`: every mutable field is
/// read or written under the lock, and the semaphore is only ever signalled once.
private final class DecodeGate: @unchecked Sendable {

    private let lock = NSLock()
    private var opened = false
    private let started: XCTestExpectation
    private let gate = DispatchSemaphore(value: 0)

    init(started: XCTestExpectation) {
        self.started = started
    }

    func holdFirstDecode() {
        lock.lock()
        let first = !opened
        opened = true
        lock.unlock()
        guard first else { return }
        started.fulfill()
        _ = gate.wait(timeout: .now() + 10)
    }

    func releaseDecode() {
        gate.signal()
    }
}
