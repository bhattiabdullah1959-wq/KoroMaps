import Combine
import CoreLocation
import Foundation

/// A place the driver has planned a trip to on this phone before. It is kept in
/// `Application Support/Michi/visits.json` only: there is no account, no server and no
/// group drive, so nothing about past trips leaves the phone.
struct PastVisit: Codable, Identifiable, Hashable {
    let id: String
    var name: String
    var latitude: Double
    var longitude: Double
    /// How many times a trip to this place was planned.
    var count: Int
    /// When the latest planned trip to this place happened.
    var lastVisited: Date

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }
}

/// The Lucky Dip rules: which past trips are kept, and how one is picked.
///
/// Lucky Dip only picks from the driver's own past trips. Each place gets one share per
/// planned trip, plus one share when its latest trip is within 30 days, so places the
/// driver goes back to come up more often without hiding the rest. Pure functions, so
/// the rules can be tested without a phone.
enum LuckyDip {

    /// The list keeps the 60 most recently planned places.
    static let maxVisits = 60
    /// A trip inside this window adds one extra share to the pick.
    static let recentWindow: TimeInterval = 30 * 24 * 60 * 60

    /// Adds one planned trip: a known place counts up and moves to the front; a new
    /// place starts at one. The oldest places fall off past `maxVisits`.
    static func record(
        _ visits: [PastVisit],
        id: String,
        name: String,
        latitude: Double,
        longitude: Double,
        at date: Date = Date()
    ) -> [PastVisit] {
        let count = (visits.first { $0.id == id }?.count ?? 0) + 1
        let entry = PastVisit(
            id: id,
            name: name,
            latitude: latitude,
            longitude: longitude,
            count: count,
            lastVisited: date
        )
        var next = visits.filter { $0.id != id }
        next.insert(entry, at: 0)
        if next.count > maxVisits {
            next.removeLast(next.count - maxVisits)
        }
        return next
    }

    /// One share per planned trip, plus one when the latest trip is recent.
    static func weights(_ visits: [PastVisit], now: Date) -> [Double] {
        visits.map { visit in
            let age = now.timeIntervalSince(visit.lastVisited)
            let recent = age >= 0 && age <= recentWindow
            return Double(max(1, visit.count)) + (recent ? 1 : 0)
        }
    }

    /// Picks one past visit at random. `excluding` (for "Spin again") leaves out the
    /// place just shown, unless it is the only one. Nil when there is nothing to pick.
    static func pick(
        from visits: [PastVisit],
        now: Date = Date(),
        excluding: String? = nil,
        random: () -> Double = { Double.random(in: 0..<1) }
    ) -> PastVisit? {
        let pool = excluding != nil && visits.count > 1 ? visits.filter { $0.id != excluding } : visits
        guard !pool.isEmpty else { return nil }
        let shares = weights(pool, now: now)
        let total = shares.reduce(0, +)
        guard total > 0 else { return nil }
        var left = min(max(random(), 0), 0.999999) * total
        for (index, visit) in pool.enumerated() {
            left -= shares[index]
            if left < 0 { return visit }
        }
        return pool.last
    }
}

/// Past visits on disk, next to settings and packs. A missing or damaged file reads as
/// an empty list; the next planned trip writes a fresh one.
final class VisitStore: ObservableObject {

    @Published private(set) var visits: [PastVisit] {
        didSet { save() }
    }

    /// Injected so a test never touches the phone's real visits file.
    private let fileURL: URL

    init(fileURL: URL = AppPaths.visits) {
        self.fileURL = fileURL
        if let data = try? Data(contentsOf: fileURL),
           let decoded = try? JSONDecoder().decode([PastVisit].self, from: data) {
            visits = Array(decoded.prefix(LuckyDip.maxVisits))
        } else {
            visits = []
        }
    }

    func record(id: String, name: String, coordinate: CLLocationCoordinate2D, at date: Date = Date()) {
        visits = LuckyDip.record(
            visits,
            id: id,
            name: name,
            latitude: coordinate.latitude,
            longitude: coordinate.longitude,
            at: date
        )
    }

    func pick(excluding: String? = nil) -> PastVisit? {
        LuckyDip.pick(from: visits, excluding: excluding)
    }

    func save() {
        guard let data = try? JSONEncoder().encode(visits) else { return }
        if fileURL == AppPaths.visits {
            try? AppPaths.ensure()
        } else {
            try? FileManager.default.createDirectory(
                at: fileURL.deletingLastPathComponent(),
                withIntermediateDirectories: true
            )
        }
        try? data.write(to: fileURL, options: .atomic)
    }
}
