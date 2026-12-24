import Foundation

/// Writes a track as GPX 1.1, the format OsmAnd, CoMaps, Garmin and Strava all read.
///
/// The output is a pure function of the track, so the same recording always produces the
/// same file. Coordinates use a dot decimal point in every locale; times are UTC.
enum GpxWriter {

    static let creator = "Koro Maps"

    /// A complete GPX 1.1 document for the track.
    ///
    /// A track with no points still produces a valid document with an empty segment; the
    /// store refuses to save an empty track, so this only happens if a caller asks for it.
    static func document(for track: Track) -> String {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime]
        iso.timeZone = TimeZone(secondsFromGMT: 0)

        let name = escape(track.name)
        var lines: [String] = [
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
            "<gpx version=\"1.1\" creator=\"\(creator)\" xmlns=\"http://www.topografix.com/GPX/1/1\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\" xsi:schemaLocation=\"http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd\">",
            "  <metadata>",
            "    <name>\(name)</name>",
            "    <time>\(iso.string(from: track.startedAt))</time>",
            "  </metadata>",
            "  <trk>",
            "    <name>\(name)</name>",
            "    <trkseg>",
        ]
        for point in track.points {
            lines.append("      <trkpt lat=\"\(coordinate(point.latitude))\" lon=\"\(coordinate(point.longitude))\">")
            if let elevation = point.elevation {
                lines.append("        <ele>\(decimal(elevation, places: 1))</ele>")
            }
            lines.append("        <time>\(iso.string(from: point.at))</time>")
            lines.append("      </trkpt>")
        }
        lines.append("    </trkseg>")
        lines.append("  </trk>")
        lines.append("</gpx>")
        return lines.joined(separator: "\n") + "\n"
    }

    /// Escapes the five characters XML reserves, `&` first so the other escapes are not
    /// escaped a second time.
    static func escape(_ text: String) -> String {
        var out = text.replacingOccurrences(of: "&", with: "&amp;")
        out = out.replacingOccurrences(of: "<", with: "&lt;")
        out = out.replacingOccurrences(of: ">", with: "&gt;")
        out = out.replacingOccurrences(of: "\"", with: "&quot;")
        out = out.replacingOccurrences(of: "'", with: "&apos;")
        return out
    }

    /// A safe file name stem for an exported track: ASCII letters and digits, with runs of
    /// anything else turned into a single hyphen. Falls back to "track".
    static func fileStem(for name: String) -> String {
        var out = ""
        var lastWasDash = false
        for scalar in name.unicodeScalars {
            let value = scalar.value
            let kept = (value >= 48 && value <= 57)
                || (value >= 65 && value <= 90)
                || (value >= 97 && value <= 122)
            if kept {
                out.unicodeScalars.append(scalar)
                lastWasDash = false
            } else if !lastWasDash && !out.isEmpty {
                out.append("-")
                lastWasDash = true
            }
        }
        while out.hasSuffix("-") {
            out.removeLast()
        }
        return out.isEmpty ? "track" : out
    }

    /// A number with a dot decimal point whatever the phone's locale is: GPX readers expect
    /// "144.969000", never "144,969000".
    private static func decimal(_ value: Double, places: Int) -> String {
        String(format: "%.\(places)f", locale: Locale(identifier: "en_US_POSIX"), value)
    }

    private static func coordinate(_ value: Double) -> String {
        decimal(value, places: 6)
    }
}
