import CoreLocation
import XCTest
@testable import KoroMaps

/// Turning a pack's `style.json` into a style MapLibre Native can load on the phone: the
/// basemap token becomes a `pmtiles://file://` URL, the pack itself is never rewritten,
/// and a pack without a basemap falls back to plain ground instead of a blank or networked
/// style.
///
/// The tests write into the real `AppPaths.engine` folder, under pack ids of their own, so
/// they do not collide with each other or with a real pack's resolved style.
final class PackStyleTests: XCTestCase {

    private func makePack(
        id: String,
        style: String? = "{\"version\": 8, \"sources\": {\"basemap\": {\"type\": \"vector\", \"url\": \"{{BASEMAP}}\"}}, \"layers\": []}",
        withBasemap: Bool = true
    ) throws -> InstalledPack {
        let root = FileManager.default.temporaryDirectory
            .appendingPathComponent("michi-style-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: root) }
        addTeardownBlock { PackStyle.forget(id) }

        if let style {
            try style.write(to: root.appendingPathComponent("style.json"), atomically: true, encoding: .utf8)
        }
        if withBasemap {
            try Data("pmtiles".utf8).write(to: root.appendingPathComponent("basemap.pmtiles"))
        }
        let manifest = RegionPackManifest(
            id: id,
            name: "Style Test",
            builtAt: "2026-12-23T00:00:00Z",
            bounds: [144.5, -38.0, 145.5, -37.5],
            tiles: "tiles.tar",
            basemap: withBasemap ? "basemap.pmtiles" : nil,
            style: style == nil ? nil : "style.json",
            places: nil,
            sha256: nil
        )
        return InstalledPack(manifest: manifest, directory: root, bytes: 1, verified: true)
    }

    func testTheBasemapTokenBecomesALocalPMTilesURL() throws {
        let id = "test-style-\(UUID().uuidString.prefix(8))"
        let pack = try makePack(id: id)
        let originalStyle = try Data(contentsOf: pack.styleURL!)

        let url = try XCTUnwrap(PackStyle.styleURL(for: pack))
        let resolved = try String(contentsOf: url, encoding: .utf8)

        XCTAssertTrue(
            resolved.contains("pmtiles://file://" + pack.basemapURL!.path),
            "the token must become a pmtiles://file:// URL to the pack's own basemap"
        )
        XCTAssertFalse(resolved.contains("{{BASEMAP}}"), "no token is left for MapLibre to choke on")
        XCTAssertEqual(url.deletingLastPathComponent(), AppPaths.engine, "the resolved copy lives in engine/")
        XCTAssertEqual(
            try Data(contentsOf: pack.styleURL!),
            originalStyle,
            "the pack's own style.json is never rewritten"
        )
    }

    func testForgettingAPackDropsTheResolvedCopyFromTheCache() throws {
        let id = "test-style-\(UUID().uuidString.prefix(8))"
        let pack = try makePack(id: id)
        let first = try XCTUnwrap(PackStyle.styleURL(for: pack))
        XCTAssertEqual(PackStyle.styleURL(for: pack), first, "a second look is the cached URL")

        // A re-imported pack with a changed style must resolve again, not keep the old text.
        let changed = "{\"version\": 8, \"name\": \"changed\", \"sources\": {\"basemap\": {\"type\": \"vector\", \"url\": \"{{BASEMAP}}\"}}, \"layers\": []}"
        try changed.write(to: pack.styleURL!, atomically: true, encoding: .utf8)
        PackStyle.forget(id)

        let second = try XCTUnwrap(PackStyle.styleURL(for: pack))
        let text = try String(contentsOf: second, encoding: .utf8)
        XCTAssertTrue(text.contains("\"changed\""), "the style is read again after forget")
        XCTAssertTrue(text.contains("pmtiles://file://"))
    }

    func testAPackWithoutABasemapOrStyleFallsBackToPlainGround() throws {
        let noBasemap = try makePack(id: "test-nobase-\(UUID().uuidString.prefix(8))", withBasemap: false)
        let groundFromNoBasemap = try XCTUnwrap(PackStyle.styleURL(for: noBasemap))

        let noStyle = try makePack(id: "test-nostyle-\(UUID().uuidString.prefix(8))", style: nil)
        let groundFromNoStyle = try XCTUnwrap(PackStyle.styleURL(for: noStyle))

        XCTAssertEqual(groundFromNoBasemap.lastPathComponent, "style-ground.json")
        XCTAssertEqual(groundFromNoStyle.lastPathComponent, "style-ground.json")

        let data = try Data(contentsOf: groundFromNoStyle)
        let style = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(style["version"] as? Int, 8)
        let sources = try XCTUnwrap(style["sources"] as? [String: Any])
        XCTAssertTrue(sources.isEmpty, "the fallback style loads nothing, not even from the network")
        let layers = try XCTUnwrap(style["layers"] as? [[String: Any]])
        XCTAssertEqual(layers.count, 1)
        XCTAssertEqual(layers.first?["type"] as? String, "background")
        let paint = try XCTUnwrap(layers.first?["paint"] as? [String: Any])
        XCTAssertEqual(paint["background-color"] as? String, "#0B0E0F")
    }
}
