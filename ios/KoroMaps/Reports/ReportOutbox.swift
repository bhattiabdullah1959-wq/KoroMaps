import CoreLocation
import Foundation

/// A report this phone has taken, waiting for somewhere to go.
struct QueuedReport: Codable, Sendable {
    let id: UUID
    let kind: ReportKind
    let subtype: String
    /// Already rounded to three decimals — about 100 m — before it is written down.
    let latitude: Double
    let longitude: Double
    let at: Date

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }
}

/// Why a report was not taken.
///
/// Both cases are refusals rather than failures: the person did nothing wrong, and the
/// sentence they get says what Koro Maps does about it.
enum ReportRefusal: Error {
    case duplicate(QueuedReport)
    case rateLimited(retryAfter: TimeInterval, limit: Int)

    var message: String {
        switch self {
        case .duplicate(let report):
            return "You already reported \(report.kind.title.lowercased()) here less than a minute ago. Koro Maps keeps one report per spot so a busy road does not become a list."
        case .rateLimited(let retryAfter, let limit):
            let minutes = max(1, Int((retryAfter / 60).rounded(.up)))
            return "Koro Maps has taken \(limit) reports in the last ten minutes. Try again in about \(minutes) \(minutes == 1 ? "minute" : "minutes")."
        }
    }
}

/// Reports on disk, oldest first, with the three rules that keep a queue useful: one
/// report per kind per spot per minute, a cap on how fast they can be added, and a limit
/// on how many are kept.
///
/// **Nothing leaves the phone.** There is no server in this build — `replica-backend` has
/// not run — so this queue is the whole feature for now. Every surface says so in words
/// rather than implying a report was delivered; when a backend exists, the only change is
/// a flush that reads this file.
///
/// An actor, like `PlaceIndexCache`, so the file is never read and written at once from
/// two places, and the JSON-on-disk pattern matches settings.
actor ReportOutbox {

    static let shared = ReportOutbox()

    /// A `reports.json` that exists but could not be read or decoded.
    ///
    /// Never treated as an empty queue: an empty queue is saved straight back over reports
    /// nobody has read. The bytes are moved beside the queue first, so the only thing lost
    /// is the name `reports.json`.
    struct Unreadable: Error {
        /// The same bytes as the queue it could not read, kept here instead.
        let keptAt: URL
    }

    /// The privacy rule from the architecture: a report says where the road is, not where
    /// the driver is. Three decimals is about 110 m of latitude and 88 m of longitude here.
    private static let coordinatePrecision = 1000.0

    private let fileURL: URL
    private let now: @Sendable () -> Date

    private let limitPerWindow = 4
    private let window: TimeInterval = 10 * 60
    private let duplicateWindow: TimeInterval = 60
    private let duplicateMetres: CLLocationDistance = 150
    private let maxQueued = 200

    /// Read once, then kept: the file is a few kilobytes and the sheet asks for it on
    /// every open.
    private var cached: [QueuedReport]?

    /// The file and the clock are the only things a test needs to vary; the three rules
    /// are the product's, so they are constants rather than parameters nobody passes.
    init(
        fileURL: URL = AppPaths.reports,
        now: @escaping @Sendable () -> Date = { Date() }
    ) {
        self.fileURL = fileURL
        self.now = now
    }

    // MARK: Writing

    func add(kind: ReportKind, subtype: String, at coordinate: CLLocationCoordinate2D) throws -> QueuedReport {
        let moment = now()
        let point = Self.rounded(coordinate)
        var all = try load()

        if let recent = all.first(where: { report in
            report.kind == kind
                && moment.timeIntervalSince(report.at) < duplicateWindow
                && PlaceIndex.metres(from: report.coordinate, to: point) < duplicateMetres
        }) {
            throw ReportRefusal.duplicate(recent)
        }

        let inWindow = all.filter { moment.timeIntervalSince($0.at) < window }
        if inWindow.count >= limitPerWindow {
            let oldest = inWindow.map(\.at).min() ?? moment
            throw ReportRefusal.rateLimited(
                retryAfter: max(0, window - moment.timeIntervalSince(oldest)),
                limit: limitPerWindow
            )
        }

        let report = QueuedReport(
            id: UUID(),
            kind: kind,
            subtype: subtype,
            latitude: point.latitude,
            longitude: point.longitude,
            at: moment
        )
        all.append(report)
        if all.count > maxQueued { all.removeFirst(all.count - maxQueued) }
        try save(all)
        return report
    }

    /// Undo, which is the only way a queued report goes away until there is a server to
    /// send it to.
    func remove(id: UUID) throws {
        var all = try load()
        all.removeAll { $0.id == id }
        try save(all)
    }

    // MARK: Reading

    /// Newest first: the sheet shows what was just added at the top. Two reports added
    /// in the same second keep the later one first, because the sort alone does not
    /// promise to keep the order of equal dates.
    func pending() throws -> [QueuedReport] {
        try load()
            .enumerated()
            .sorted { left, right in
                if left.element.at != right.element.at { return left.element.at > right.element.at }
                return left.offset > right.offset
            }
            .map { $0.element }
    }

    func count() throws -> Int {
        try load().count
    }

    // MARK: Coordinates

    static func rounded(_ coordinate: CLLocationCoordinate2D) -> CLLocationCoordinate2D {
        CLLocationCoordinate2D(
            latitude: (coordinate.latitude * coordinatePrecision).rounded() / coordinatePrecision,
            longitude: (coordinate.longitude * coordinatePrecision).rounded() / coordinatePrecision
        )
    }

    // MARK: Disk

    /// A missing file is a fresh install, and that is the only case that is an empty queue.
    ///
    /// A file that exists and cannot be read or decoded is moved aside before anything
    /// reads it as nothing: decoding it to `[]` would let the very next save write an empty
    /// queue over reports nobody has looked at.
    private func load() throws -> [QueuedReport] {
        if let cached { return cached }
        guard FileManager.default.fileExists(atPath: fileURL.path) else {
            cached = []
            return []
        }
        do {
            let data = try Data(contentsOf: fileURL)
            let decoded = try JSONDecoder().decode([QueuedReport].self, from: data)
            cached = decoded
            return decoded
        } catch {
            // Named for the second it was set aside, because the name is the only thing
            // that dates it. If the move itself fails, a file error goes up instead and
            // nothing is moved and nothing is written.
            let keptAt = fileURL
                .deletingLastPathComponent()
                .appendingPathComponent("reports.unreadable-\(Int(now().timeIntervalSince1970)).json")
            try FileManager.default.moveItem(at: fileURL, to: keptAt)
            cached = []
            throw Unreadable(keptAt: keptAt)
        }
    }

    private func save(_ reports: [QueuedReport]) throws {
        try FileManager.default.createDirectory(
            at: fileURL.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        let data = try JSONEncoder().encode(reports)
        try data.write(to: fileURL, options: .atomic)
        cached = reports
    }
}
