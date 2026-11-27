import CoreLocation
import Foundation

/// One row of a pack's place index (`places.json`).
struct IndexedPlace: Identifiable, Decodable, Hashable, Sendable {
    let id: String
    let name: String
    var address: String?
    var kind: String?
    let latitude: Double
    let longitude: Double

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }

    /// The second line of a row. Two places can share a name, so the row has to say
    /// which one it is: the address when the pack has one, otherwise the kind.
    var subtitle: String {
        if let address, !address.isEmpty { return address }
        guard let kind, !kind.isEmpty else { return "Place" }
        return kind.replacingOccurrences(of: "_", with: " ").capitalized
    }
}

/// The document as the pack builder writes it:
///
///     { "places": [ { "id": "node/123", "name": "Swanston St", "address": "Melbourne",
///                     "kind": "primary", "latitude": -37.8114, "longitude": 144.9632 } ] }
///
/// Unknown keys are ignored, so a pack may carry extra columns without breaking the app.
private struct PlaceIndexFile: Decodable {
    let places: [IndexedPlace]
}

/// A pack's places, ready to search.
///
/// Loading is one decode and one fold per name, done off the main thread by the screen
/// that needs it. Search itself is a linear scan: at a few hundred thousand rows that is
/// a handful of milliseconds, and a scan cannot disagree with the file the way a second
/// index structure could.
struct PlaceIndex: Sendable {

    /// One letter matches most of a region, which reads as noise rather than a result.
    static let minimumQuery = 2
    /// More than this and the list stops being scannable at a set of traffic lights.
    static let resultLimit = 8

    struct Entry: Sendable {
        let place: IndexedPlace
        /// Folded once at load: folding every name on every keystroke is the one thing
        /// that would make a large index feel slow.
        let foldedName: String
    }

    let packID: String
    let entries: [Entry]

    var count: Int { entries.count }

    static func load(from url: URL, packID: String) throws -> PlaceIndex {
        let data = try Data(contentsOf: url, options: [.mappedIfSafe])
        let file = try JSONDecoder().decode(PlaceIndexFile.self, from: data)
        return PlaceIndex(
            packID: packID,
            entries: file.places.map { Entry(place: $0, foldedName: folded($0.name)) }
        )
    }

    /// Name matches, ranked the way the web client ranks its results: where in the name
    /// the match starts, then nearest first, then alphabetical. The same words find the
    /// same place in both clients.
    func search(_ query: String, near origin: CLLocationCoordinate2D?) -> [IndexedPlace] {
        let needle = Self.folded(query)
        guard needle.count >= Self.minimumQuery else { return [] }

        var ranked: [(entry: Entry, offset: Int, metres: CLLocationDistance)] = []
        for entry in entries {
            guard let range = entry.foldedName.range(of: needle) else { continue }
            let offset = entry.foldedName.distance(from: entry.foldedName.startIndex, to: range.lowerBound)
            let metres = origin.map { Self.metres(from: $0, to: entry.place.coordinate) } ?? .infinity
            ranked.append((entry, offset, metres))
        }

        ranked.sort { left, right in
            if left.offset != right.offset { return left.offset < right.offset }
            if left.metres != right.metres { return left.metres < right.metres }
            return left.entry.foldedName < right.entry.foldedName
        }
        return ranked.prefix(Self.resultLimit).map { $0.entry.place }
    }

    /// Case, accents and punctuation folded, so "st kilda" finds "St. Kilda Rd" and an
    /// accent cannot be typed on a keyboard held in one hand.
    static func folded(_ text: String) -> String {
        let folded = text.folding(
            options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive],
            locale: .current
        )
        var out = ""
        var pendingSpace = false
        for character in folded {
            if character.isLetter || character.isNumber {
                if pendingSpace && !out.isEmpty { out.append(" ") }
                out.append(character)
                pendingSpace = false
            } else {
                pendingSpace = true
            }
        }
        return out
    }

    /// Great-circle distance in metres: the same formula as the web client's
    /// `metresBetween`, so one distance never disagrees between the two clients.
    static func metres(from: CLLocationCoordinate2D, to: CLLocationCoordinate2D) -> CLLocationDistance {
        let earthRadius = 6_371_000.0
        func radians(_ degrees: Double) -> Double { degrees * .pi / 180 }
        let deltaLat = radians(to.latitude - from.latitude)
        let deltaLon = radians(to.longitude - from.longitude)
        let a = sin(deltaLat / 2) * sin(deltaLat / 2)
            + cos(radians(from.latitude)) * cos(radians(to.latitude))
            * sin(deltaLon / 2) * sin(deltaLon / 2)
        return 2 * earthRadius * asin(min(1, sqrt(max(0, a))))
    }
}
