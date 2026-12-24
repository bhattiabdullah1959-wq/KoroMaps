import Foundation
import CoreLocation

/// Turns a pack's `style.json` into something MapLibre Native can load on this
/// device.
///
/// A style built on the server cannot know where the app keeps its files, so the pack
/// ships the basemap reference as `{{BASEMAP}}` and it is replaced here with a
/// `pmtiles://file://` URL (supported since MapLibre iOS 6.10). The resolved copy is
/// written under Application Support/engine, never into the pack: the pack stays
/// byte-identical to what the server produced, so its checksum keeps meaning something.
///
/// Called from `body`, which redraws on every GPS fix while driving, so the result is
/// kept per process rather than re-read from disk each time. `forget(_:)` clears it
/// when a pack is replaced or deleted.
enum PackStyle {

    private static var resolved: [String: URL] = [:]
    private static var ground: URL?
    private static var groundResolved = false

    static func styleURL(for pack: InstalledPack) -> URL? {
        if let cached = resolved[pack.id] { return cached }

        guard
            let source = pack.styleURL,
            let text = try? String(contentsOf: source, encoding: .utf8),
            let basemap = pack.basemapURL
        else {
            // A pack with no basemap still needs a style that loads: the ground, the
            // route and the puck are enough to navigate, and the UI says the basemap
            // is missing.
            return fallbackStyleURL()
        }

        let reference = "pmtiles://file://" + basemap.path
        let resolvedText = text.replacingOccurrences(of: "{{BASEMAP}}", with: reference)

        do {
            try AppPaths.ensure()
            let destination = AppPaths.engine.appendingPathComponent("style-\(pack.id).json")
            // Rewrite only when the resolved text actually changed: the same pack is
            // resolved on every launch and the file is already correct.
            if let existing = try? String(contentsOf: destination, encoding: .utf8), existing == resolvedText {
                resolved[pack.id] = destination
                return destination
            }
            try resolvedText.write(to: destination, atomically: true, encoding: .utf8)
            resolved[pack.id] = destination
            return destination
        } catch {
            Diagnostics.shared.log("Style: could not resolve pack style — \(error.localizedDescription)")
            return fallbackStyleURL()
        }
    }

    /// Drops a pack's resolved style. Called when the pack is replaced or deleted.
    static func forget(_ packID: String) {
        resolved[packID] = nil
    }

    /// Asphalt only. Not a placeholder image and not a spinner over nothing: it is the
    /// same ground colour the real basemap uses, so a missing pack reads as "no map
    /// here yet", which the notice above the map explains.
    static func fallbackStyleURL() -> URL? {
        if groundResolved { return ground }
        groundResolved = true

        let style: [String: Any] = [
            "version": 8,
            "name": "michi-ground",
            "sources": [:],
            "layers": [
                [
                    "id": "ground",
                    "type": "background",
                    "paint": ["background-color": "#0B0E0F"],
                ]
            ],
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: style) else { return nil }
        do {
            try AppPaths.ensure()
            let destination = AppPaths.engine.appendingPathComponent("style-ground.json")
            try data.write(to: destination, options: .atomic)
            ground = destination
            return destination
        } catch {
            return nil
        }
    }
}
