import CoreLocation
import Foundation

/// One row of a pack's place index (`places.json`): a named street, at the point the
/// map labels it.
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

    /// The second line of a row. Two streets can share a name, so the row has to say
    /// which one it is: an address when the builder supplied one, otherwise the OSM
    /// highway class.
    var subtitle: String {
        if let address, !address.isEmpty { return address }
        guard let kind, !kind.isEmpty else { return "Street" }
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

    let entries: [Entry]

    var count: Int { entries.count }

    static func load(from url: URL) throws -> PlaceIndex {
        let data = try Data(contentsOf: url, options: [.mappedIfSafe])
        let file = try JSONDecoder().decode(PlaceIndexFile.self, from: data)
        return PlaceIndex(entries: file.places.map { Entry(place: $0, foldedName: folded($0.name)) })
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

/// One decoded index per pack, kept between openings of the search sheet.
///
/// Opening the sheet used to re-read and re-decode `places.json` every time. A region's
/// index is large once decoded, so it is held; only one is kept, because the app routes
/// with one pack at a time. The entry is keyed by the pack id plus the file's size and
/// modification date, so a re-imported pack is never answered from the old decode.
///
/// An actor rather than a lock: Sendable by construction, and no lock is ever held across
/// the decode. Two openings that arrive together may both decode — a wasted decode, never
/// a read of a half-built index.
actor PlaceIndexCache {

    static let shared = PlaceIndexCache()

    /// Turns a pack's file into an index. Injectable so a test can hold a decode open and
    /// race `forget` against it, rather than hoping a real decode is slow enough.
    typealias Loader = @Sendable (URL) throws -> PlaceIndex

    private let load: Loader

    init(load: @escaping Loader = { try PlaceIndex.load(from: $0) }) {
        self.load = load
    }

    private struct Key: Hashable {
        let packID: String
        let size: Int64
        let modified: Date
    }

    private var cached: (key: Key, index: PlaceIndex)?
    /// Per-pack counters, bumped by `forget`. A decode reads its counter before starting and
    /// only writes back when the counter has not moved, so a pack deleted mid-decode is not
    /// resurrected by the decode that was already running. A re-import needs no reset: the
    /// next request reads the current counter and caches normally.
    private var generations: [String: Int] = [:]

    /// The decoded index, and whether this call had to decode it.
    func index(for url: URL, packID: String) async throws -> (index: PlaceIndex, fromCache: Bool) {
        let key = Self.key(for: url, packID: packID)
        if let cached, cached.key == key { return (cached.index, true) }

        let generation = generations[packID, default: 0]
        let loader = load
        let decoded = try await Task.detached(priority: .userInitiated) {
            try loader(url)
        }.value

        // The decode left the actor, so `forget` may have run in between. The caller still
        // gets its index; it is simply not kept, because the pack it came from is gone.
        guard generations[packID, default: 0] == generation else { return (decoded, false) }
        cached = (key, decoded)
        return (decoded, false)
    }

    /// Drops the kept decode when its pack goes away, so a deleted pack does not hold tens
    /// of megabytes until the next search — and stays durable against a decode in flight.
    func forget(packID: String) {
        generations[packID, default: 0] += 1
        if cached?.key.packID == packID { cached = nil }
    }

    private static func key(for url: URL, packID: String) -> Key {
        let values = try? url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
        return Key(
            packID: packID,
            size: Int64(values?.fileSize ?? 0),
            modified: values?.contentModificationDate ?? .distantPast
        )
    }
}
