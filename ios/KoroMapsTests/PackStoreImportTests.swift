import XCTest
@testable import KoroMaps

/// Importing over a pack must leave nothing searchable from the pack it replaced.
///
/// The cache key is the index file's size and modification date, and a replacement can
/// produce a file with both unchanged. So `importPack` forgets the old decode and waits for
/// it: a search started the moment the import returns has to see the pack now installed.
///
/// This goes through the real `PackStore` with a real pack folder in a directory of its own
/// and its own `PlaceIndexCache`, so it covers the path the packs screen uses rather than only
/// the cache underneath it, and no state is shared with the app or another test.
///
/// On the old code the spawned forget usually still won, so this pins the ordering instead
/// of reproducing the scheduler's choice: it fails when the ordering is broken rather than
/// on every run of the old code. It has not been run — there is no simulator here.
final class PackStoreImportTests: XCTestCase {

    private let packID = "au-vic-test"
    /// One date for every version of `places.json`, so the size-and-date key really does
    /// collide and the test measures the forget rather than the key.
    private let stamp = Date(timeIntervalSince1970: 1_700_000_000)

    // MARK: Fixtures

    /// A pack folder shaped like the builder's output: a manifest, a tiles tarball and the
    /// place index. Small, because the store copies whatever it is handed.
    private func makePackFolder(street: String, id: String? = nil) throws -> URL {
        let root = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-pack-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: root) }

        let manifest = """
        {
          "id": "\(id ?? packID)",
          "name": "Test Region",
          "builtAt": "2026-11-27T00:00:00Z",
          "bounds": [144.5, -38.0, 145.5, -37.5],
          "tiles": "tiles.tar",
          "places": "places.json"
        }
        """
        try manifest.write(
            to: root.appendingPathComponent("pack.json"),
            atomically: true,
            encoding: .utf8
        )
        try Data("tiles".utf8).write(to: root.appendingPathComponent("tiles.tar"))

        // "Alpha Street" and "Bravo Street" are the same length, so only the name differs.
        let places = """
        {"places":[{"id":"1","name":"\(street)","kind":"local","latitude":-37.81,"longitude":144.96}]}
        """
        let placesURL = root.appendingPathComponent("places.json")
        try places.write(to: placesURL, atomically: true, encoding: .utf8)
        try FileManager.default.setAttributes([.modificationDate: stamp], ofItemAtPath: placesURL.path)
        return root
    }

    private func attributes(of url: URL) throws -> (size: NSNumber, modified: Date) {
        let values = try FileManager.default.attributesOfItem(atPath: url.path)
        let size = try XCTUnwrap(values[.size] as? NSNumber, "the index must have a size")
        let modified = try XCTUnwrap(values[.modificationDate] as? Date, "the index must have a date")
        return (size, modified)
    }

    // MARK: The ordering

    /// @MainActor because the packs screen awaits the import from the main actor, and this
    /// should exercise the store the way that screen does.
    @MainActor
    func testASearchAfterAReplacingImportIsNotAnsweredFromTheOldIndex() async throws {
        let storeRoot = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-packs-\(UUID().uuidString)", isDirectory: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: storeRoot) }
        // Its own cache: the test must not inherit an entry from another test, and nothing it
        // decodes should outlive it in the app's singleton.
        let cache = PlaceIndexCache()
        let store = PackStore(directory: storeRoot, indexCache: cache)

        // First install, then make the cache hold its index: a stale answer is only possible
        // if there was something to be stale.
        let firstFolder = try makePackFolder(street: "Alpha Street")
        let first = try await store.importPack(from: firstFolder)
        let placesURL = try XCTUnwrap(first.placesURL, "the fixture pack declares places.json")
        // Stamp the installed copy too: copyItem does not promise to keep the file's date
        // on every platform, and this test needs both versions to share one key.
        try FileManager.default.setAttributes([.modificationDate: stamp], ofItemAtPath: placesURL.path)
        let warm = try await cache.index(for: placesURL, packID: first.id)
        XCTAssertFalse(warm.fromCache, "nothing is cached for a pack imported for the first time")
        XCTAssertEqual(warm.index.search("Street", near: nil).map(\.name), ["Alpha Street"])
        let before = try attributes(of: placesURL)

        // Replace it over the same id: different street, same byte count, same date.
        let secondFolder = try makePackFolder(street: "Bravo Street")
        let second = try await store.importPack(from: secondFolder)
        let replacedURL = try XCTUnwrap(second.placesURL, "the re-imported pack declares places.json")
        try FileManager.default.setAttributes([.modificationDate: stamp], ofItemAtPath: replacedURL.path)
        let after = try attributes(of: replacedURL)
        XCTAssertEqual(after.size, before.size, "same byte count or the key cannot collide and this proves nothing")
        XCTAssertEqual(after.modified, before.modified, "same date or the key cannot collide and this proves nothing")

        // The search the fix exists for: started the moment the import returned.
        let hit = try await cache.index(for: replacedURL, packID: second.id)
        XCTAssertFalse(
            hit.fromCache,
            "the import must not return while the replaced pack's decode is still cached"
        )
        XCTAssertEqual(
            hit.index.search("Street", near: nil).map(\.name),
            ["Bravo Street"],
            "a search right after the import must see the pack that is now installed"
        )
        XCTAssertTrue(
            hit.index.search("Alpha", near: nil).isEmpty,
            "the replaced pack's street must not be reachable"
        )
    }

    // MARK: Pack ids

    /// The manifest id becomes a folder name under the packs directory, so an id that is
    /// a path, or starts with a dot, must be refused before anything is copied.
    @MainActor
    func testAPackIdThatIsNotAPlainFolderNameIsRefused() async throws {
        let storeRoot = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-packs-\(UUID().uuidString)", isDirectory: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: storeRoot) }
        let store = PackStore(directory: storeRoot, indexCache: PlaceIndexCache())

        for unsafe in ["../escaped", "au-vic/../../escaped", ".hidden", "au vic"] {
            let folder = try makePackFolder(street: "Alpha Street", id: unsafe)
            do {
                _ = try await store.importPack(from: folder)
                XCTFail("pack id \(unsafe) must not be used as a folder name")
            } catch let error as PackError {
                guard case .invalidID = error else {
                    return XCTFail("pack id \(unsafe): expected invalidID, got \(error)")
                }
            }
        }
        XCTAssertTrue(store.packs.isEmpty, "nothing was installed")

        // What the builder writes is still accepted.
        XCTAssertTrue(PackStore.isSafeID("au-vic"))
        XCTAssertTrue(PackStore.isSafeID("au-vic.2026"))
        XCTAssertFalse(PackStore.isSafeID(""))
        XCTAssertFalse(PackStore.isSafeID(".."))
    }

    // MARK: Export

    /// Export is the one path that survives deleting the app, so it must copy the whole
    /// pack folder (every file, byte for byte) under the pack id. `exportAsync` is what
    /// the packs screen calls: the copy runs off the main thread, so the screen stays
    /// alive while a few hundred megabytes move.
    @MainActor
    func testExportCopiesTheWholePackUnderItsId() async throws {
        let storeRoot = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-packs-\(UUID().uuidString)", isDirectory: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: storeRoot) }
        let store = PackStore(directory: storeRoot, indexCache: PlaceIndexCache())

        let id = "au-vic-export-test"
        let folder = try makePackFolder(street: "Alpha Street", id: id)
        let installed = try await store.importPack(from: folder)
        addTeardownBlock { try? FileManager.default.removeItem(at: AppPaths.exports.appendingPathComponent(id, isDirectory: true)) }

        let exported = try await store.exportAsync(installed)
        XCTAssertEqual(exported.lastPathComponent, id)
        XCTAssertEqual(exported.deletingLastPathComponent(), AppPaths.exports, "the copy lands in the Files-visible export folder")
        for name in ["pack.json", "tiles.tar", "places.json"] {
            let source = try Data(contentsOf: installed.directory.appendingPathComponent(name))
            let copy = try Data(contentsOf: exported.appendingPathComponent(name))
            XCTAssertEqual(copy, source, "\(name) must be copied byte for byte")
        }

        // Exporting again replaces the earlier copy instead of failing on it.
        let again = try await store.exportAsync(installed)
        XCTAssertEqual(again, exported)

        // The same copy through the synchronous entry point gives the same folder.
        let sync = try store.export(installed)
        XCTAssertEqual(sync, exported)
    }

    // MARK: Replacing a pack

    /// A re-import over the same id copies into a hidden staging folder and swaps it in.
    /// A replace that fails before the copy must leave the working pack as it was, and a
    /// replace that succeeds must leave no hidden folder behind for `reload` to trip on.
    @MainActor
    func testAReplacementKeepsTheOldPackOnFailureAndLeavesNoStagingFolder() async throws {
        let storeRoot = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-packs-\(UUID().uuidString)", isDirectory: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: storeRoot) }
        let store = PackStore(directory: storeRoot, indexCache: PlaceIndexCache())

        let first = try await store.importPack(from: try makePackFolder(street: "Alpha Street"))

        // A broken re-import: the manifest promises tiles the folder does not have.
        let broken = try makePackFolder(street: "Bravo Street")
        try FileManager.default.removeItem(at: broken.appendingPathComponent("tiles.tar"))
        do {
            _ = try await store.importPack(from: broken)
            XCTFail("a folder missing its tiles must not replace the installed pack")
        } catch let error as PackError {
            guard case .missingFile = error else {
                return XCTFail("expected missingFile, got \(error)")
            }
        }

        XCTAssertEqual(store.packs.map(\.id), [packID], "the working pack is still installed")
        let firstPlaces = try XCTUnwrap(first.placesURL)
        XCTAssertEqual(
            try PlaceIndex.load(from: firstPlaces).search("Street", near: nil).map(\.name),
            ["Alpha Street"],
            "the working pack keeps its own contents after a failed replace"
        )

        // A good re-import swaps in the new copy and cleans up after itself.
        let second = try await store.importPack(from: try makePackFolder(street: "Bravo Street"))
        XCTAssertEqual(second.id, packID)
        XCTAssertEqual(
            try PlaceIndex.load(from: XCTUnwrap(second.placesURL)).search("Street", near: nil).map(\.name),
            ["Bravo Street"]
        )
        let entries = try FileManager.default.contentsOfDirectory(atPath: storeRoot.path)
        XCTAssertEqual(entries, [packID], "no hidden staging or backup folder may be left behind")
    }
}
