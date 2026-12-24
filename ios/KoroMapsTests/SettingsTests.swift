import CoreLocation
import XCTest
@testable import KoroMaps

/// What the app remembers between launches: a settings file must never quietly reset
/// Home, Work or the chosen pack, and a deleted pack must not leave routing pointing
/// at nothing.
///
/// Each test uses its own settings file in a temporary folder, so the phone's real
/// settings are never read or written. Not run on a simulator: there is none here.
final class SettingsTests: XCTestCase {

    private func makeFileURL() -> URL {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-settings-\(UUID().uuidString)", isDirectory: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: directory) }
        return directory.appendingPathComponent("settings.json")
    }

    private func makePack(id: String, name: String) -> InstalledPack {
        let manifest = RegionPackManifest(
            id: id,
            name: name,
            builtAt: "2026-11-27T00:00:00Z",
            bounds: [144.5, -38.0, 145.5, -37.5],
            tiles: "tiles.tar",
            basemap: nil,
            style: nil,
            places: nil,
            sha256: nil
        )
        return InstalledPack(
            manifest: manifest,
            directory: URL(fileURLWithPath: "/tmp").appendingPathComponent(id, isDirectory: true),
            bytes: 0,
            verified: true
        )
    }

    // MARK: Reading an older file

    /// A file written before the switches existed (or with a key someone deleted) must
    /// keep the places it does have instead of resetting to an empty file.
    func testAFileWithoutEveryKeyKeepsThePlacesItHas() throws {
        let fileURL = makeFileURL()
        try FileManager.default.createDirectory(
            at: fileURL.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        let old = """
        {
          "activePackID": "au-vic",
          "home": {"id": "h", "name": "Home", "latitude": -37.81, "longitude": 144.96},
          "work": {"id": "w", "name": "Work", "latitude": -37.82, "longitude": 144.95}
        }
        """
        try Data(old.utf8).write(to: fileURL)

        let store = SettingsStore(fileURL: fileURL)
        XCTAssertEqual(store.settings.activePackID, "au-vic")
        XCTAssertEqual(store.settings.home?.name, "Home")
        XCTAssertEqual(store.settings.work?.name, "Work")
        XCTAssertTrue(store.settings.voiceEnabled, "a missing switch takes its default")
        XCTAssertFalse(store.settings.avoidHighways)
        XCTAssertNil(store.settings.policeReports, "a missing police switch is read as on")
    }

    func testSavedSettingsSurviveARelaunch() throws {
        let fileURL = makeFileURL()
        let store = SettingsStore(fileURL: fileURL)
        store.settings.activePackID = "au-vic"
        store.settings.home = SavedPlace(id: "home", name: "Home", latitude: -37.81, longitude: 144.96)
        store.settings.voiceEnabled = false
        store.settings.avoidHighways = true
        store.settings.policeReports = false

        let reopened = SettingsStore(fileURL: fileURL)
        XCTAssertEqual(reopened.settings.activePackID, "au-vic")
        XCTAssertEqual(reopened.settings.home?.id, "home")
        XCTAssertEqual(reopened.settings.voiceEnabled, false)
        XCTAssertEqual(reopened.settings.avoidHighways, true)
        XCTAssertEqual(reopened.settings.policeReports, false)
    }

    // MARK: The active pack

    func testTheChosenPackIsUsedWhenItIsInstalled() {
        let store = SettingsStore(fileURL: makeFileURL())
        let first = makePack(id: "au-nsw", name: "New South Wales")
        let second = makePack(id: "au-vic", name: "Victoria")
        store.settings.activePackID = "au-vic"
        XCTAssertEqual(store.activePack(in: [first, second])?.id, "au-vic")
    }

    /// If the stored pack is gone, routing falls back to a pack on disk rather than
    /// pointing at nothing. The fallback is the same pack the packs screen marks ACTIVE
    /// and picks after a delete: the first in the list.
    func testAMissingStoredPackFallsBackToTheFirstInstalledPack() {
        let store = SettingsStore(fileURL: makeFileURL())
        let first = makePack(id: "au-nsw", name: "New South Wales")
        let second = makePack(id: "au-vic", name: "Victoria")
        store.settings.activePackID = "deleted-pack"
        XCTAssertEqual(store.activePack(in: [first, second])?.id, "au-nsw")
        store.settings.activePackID = nil
        XCTAssertEqual(store.activePack(in: [first, second])?.id, "au-nsw")
        XCTAssertNil(store.activePack(in: []), "no packs on disk means nothing to route with")
    }
}
