import Combine
import CoreLocation
import Foundation

/// The evidence trail for the one test that cannot be faked: a real phone, in
/// airplane mode, with the screen locked.
///
/// Every fix, step change, reroute and background transition is written to
/// `Application Support/OffGrid/diagnostics.log` and kept in memory for the on-screen
/// log. If guidance stops while locked, this file says exactly when.
final class Diagnostics: ObservableObject {

    static let shared = Diagnostics()

    struct Entry: Identifiable {
        let id = UUID()
        let at: Date
        let text: String
    }

    @Published private(set) var entries: [Entry] = []
    @Published private(set) var fixes = 0
    @Published private(set) var backgroundSeconds: TimeInterval = 0

    private let time = DateFormatter()
    private var backgroundedAt: Date?
    private let maxEntries = 400

    private init() {
        time.dateFormat = "HH:mm:ss"
        try? AppPaths.ensure()
    }

    func log(_ text: String) {
        let entry = Entry(at: Date(), text: text)
        entries.append(entry)
        if entries.count > maxEntries { entries.removeFirst(entries.count - maxEntries) }
        append("\(time.string(from: entry.at))  \(text)")
    }

    func logFix(_ fix: CLLocation, step: Int, remaining: Double, offRoute: Bool) {
        fixes += 1
        // One line per 10 fixes: the log has to stay readable, and the gaps between
        // fixes are what matters when the screen is locked.
        guard fixes % 10 == 1 else { return }
        let speed = Int((max(0, fix.speed) * 3.6).rounded())
        let latitude = String(format: "%.5f", fix.coordinate.latitude)
        let longitude = String(format: "%.5f", fix.coordinate.longitude)
        let line = "fix \(fixes)  \(latitude),\(longitude)  ±\(Int(fix.horizontalAccuracy))m  \(speed) km/h  step \(step + 1)"
        let remainingText = "  \(Format.distance(remaining)) left"
        let offRouteText = offRoute ? "  OFF ROUTE" : ""
        log(line + remainingText + offRouteText)
    }

    func enteredBackground() {
        backgroundedAt = Date()
        log("App backgrounded")
    }

    func enteredForeground() {
        if let start = backgroundedAt {
            backgroundSeconds += Date().timeIntervalSince(start)
            log("App foregrounded after \(Int(Date().timeIntervalSince(start))) s")
        }
        backgroundedAt = nil
    }

    func clear() {
        entries.removeAll()
        fixes = 0
        backgroundSeconds = 0
        try? FileManager.default.removeItem(at: AppPaths.diagnostics)
    }

    var exportText: String {
        entries.map { "\(time.string(from: $0.at))  \($0.text)" }.joined(separator: "\n")
    }

    private func append(_ line: String) {
        guard let data = (line + "\n").data(using: .utf8) else { return }
        if let handle = try? FileHandle(forWritingTo: AppPaths.diagnostics) {
            defer { try? handle.close() }
            _ = try? handle.seekToEnd()
            try? handle.write(contentsOf: data)
        } else {
            try? data.write(to: AppPaths.diagnostics)
        }
    }
}
