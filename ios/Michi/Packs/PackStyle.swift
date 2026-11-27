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
enum PackStyle {

    static func styleURL(for pack: InstalledPack) -> URL? {
        guard let source = pack.styleURL, let text = try? String(contentsOf: source, encoding: .utf8) else {
            return fallbackStyleURL()
        }

        var resolved = text
        if let basemap = pack.basemapURL {
            let reference = "pmtiles://file://" + basemap.path
            resolved = resolved.replacingOccurrences(of: "{{BASEMAP}}", with: reference)
        }
        // A pack with no basemap still needs a style that loads: the ground, the route
        // and the puck are enough to navigate, and the UI says the basemap is missing.
        if pack.basemapURL == nil {
            return fallbackStyleURL()
        }

        do {
            try AppPaths.ensure()
            let destination = AppPaths.engine.appendingPathComponent("style-\(pack.id).json")
            try resolved.write(to: destination, atomically: true, encoding: .utf8)
            return destination
        } catch {
            Diagnostics.shared.log("Style: could not resolve pack style — \(error.localizedDescription)")
            return fallbackStyleURL()
        }
    }

    /// Asphalt only. Not a placeholder image and not a spinner over nothing: it is the
    /// same ground colour the real basemap uses, so a missing pack reads as "no map
    /// here yet", which the notice above the map explains.
    static func fallbackStyleURL() -> URL? {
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
            return destination
        } catch {
            return nil
        }
    }
}
