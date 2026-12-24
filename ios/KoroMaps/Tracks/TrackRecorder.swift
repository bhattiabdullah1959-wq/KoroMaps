import Combine
import CoreLocation
import Foundation

/// Records a GPS track in the background: the phone stays the only device involved.
///
/// `allowsBackgroundLocationUpdates` with the existing `location` background mode keeps
/// fixes coming while the screen is locked or another app is open, and the blue
/// status-bar indicator says so for as long as recording runs. Points are written to disk
/// every few seconds, so a force-quit or a flat battery loses at most the last few
/// seconds, and the next launch offers the recording back paused.
///
/// One instance is shared by the map screen and the tracks sheet (`shared`): there is one
/// recording and one location manager, whatever is on screen.
final class TrackRecorder: NSObject, ObservableObject {

    enum State: Equatable {
        case idle
        case recording
        case paused
    }

    static let shared = TrackRecorder()

    @Published private(set) var state: State = .idle
    /// The recording in progress (or paused), including every point kept so far.
    @Published private(set) var active: Track?
    /// Finished tracks on this phone, newest first.
    @Published private(set) var tracks: [Track] = []
    @Published private(set) var authorization: CLAuthorizationStatus = .notDetermined
    @Published private(set) var lastError: String?
    @Published private(set) var lastFix: CLLocation?
    /// Seconds recorded so far, excluding paused time. Ticks once a second while recording.
    @Published private(set) var elapsed: TimeInterval = 0

    private let manager = CLLocationManager()
    private let store: TrackStore
    private var pausedTotal: TimeInterval = 0
    private var pausedAt: Date?
    private var lastSavedAt: Date = .distantPast
    private var ticker: Timer?

    /// The store and its folders are injected so a test never touches the phone's real
    /// tracks; every production path takes the defaults.
    init(store: TrackStore = TrackStore()) {
        self.store = store
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = 5
        manager.activityType = .fitness
        // A rest stop is part of the track; the system must not decide to stop recording.
        manager.pausesLocationUpdatesAutomatically = false
        authorization = manager.authorizationStatus
        tracks = store.loadTracks()
        // A recording that was running when the app was killed comes back paused, so the
        // person decides whether to keep going or finish it.
        if let recovered = store.loadActive(), recovered.endedAt == nil, !recovered.points.isEmpty {
            active = recovered
            state = .paused
            elapsed = Self.elapsed(of: recovered)
        } else if store.loadActive() != nil {
            try? store.saveActive(nil)
        }
    }

    deinit {
        ticker?.invalidate()
    }

    var hasPermission: Bool {
        authorization == .authorizedAlways || authorization == .authorizedWhenInUse
    }

    var isDenied: Bool {
        authorization == .denied || authorization == .restricted
    }

    var isRecording: Bool { state != .idle }

    // MARK: Permission

    func requestPermission() {
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestAlwaysAuthorization()
        case .authorizedWhenInUse:
            // Upgrading to Always is what keeps a track alive on a locked screen.
            manager.requestAlwaysAuthorization()
        default:
            break
        }
    }

    // MARK: Controls

    func start() {
        guard state == .idle else { return }
        guard hasPermission else {
            requestPermission()
            lastError = "Koro Maps needs location access to record a track. Allow location, then tap Start again."
            return
        }
        let now = Date()
        active = Track(name: Self.defaultName(for: now), startedAt: now)
        pausedTotal = 0
        pausedAt = nil
        elapsed = 0
        lastError = nil
        state = .recording
        beginUpdates()
        persistActive(force: true)
        startTicker()
    }

    func pause() {
        guard state == .recording, let track = active else { return }
        state = .paused
        let moment = Date()
        pausedAt = moment
        elapsed = Self.activeSeconds(track: track, pausedTotal: pausedTotal, pausedAt: moment)
        stopTicker()
        manager.stopUpdatingLocation()
        persistActive(force: true)
    }

    func resume() {
        guard state == .paused, let track = active else { return }
        if let pausedAt {
            pausedTotal += Date().timeIntervalSince(pausedAt)
        }
        pausedAt = nil
        state = .recording
        if hasPermission { beginUpdates() }
        elapsed = Self.activeSeconds(track: track, pausedTotal: pausedTotal, pausedAt: nil)
        startTicker()
    }

    /// Stops the recording and saves it. Returns the finished track, or nil when there was
    /// nothing to save (no points, or nothing was active); `lastError` then says why.
    @discardableResult
    func finish() -> Track? {
        guard state != .idle, var track = active else { return nil }
        let now = Date()
        stopTicker()
        stopUpdates()
        if pausedAt != nil {
            pausedAt = nil
        }
        track.endedAt = now
        state = .idle
        active = nil
        elapsed = 0
        guard !track.points.isEmpty else {
            lastError = "No GPS points were recorded, so the track was not saved. Move somewhere with a view of the sky and try again."
            try? store.saveActive(nil)
            return nil
        }
        do {
            try store.save(track)
            try? store.saveActive(nil)
            tracks = store.loadTracks()
            lastError = nil
            Diagnostics.shared.log("Track saved: \(track.points.count) points, \(Int(track.distanceM.rounded())) m")
            return track
        } catch {
            lastError = "Koro Maps could not save the track on this phone. Check that there is free space, then try again."
            return nil
        }
    }

    /// Throws the recording away: nothing is saved and the location manager stops.
    func discard() {
        stopTicker()
        stopUpdates()
        state = .idle
        active = nil
        elapsed = 0
        pausedAt = nil
        pausedTotal = 0
        try? store.saveActive(nil)
    }

    // MARK: Saved tracks

    func refresh() {
        tracks = store.loadTracks()
    }

    /// Copies a saved track into the Files-facing export folder. Returns the new file, or
    /// nil with `lastError` set.
    @discardableResult
    func export(_ track: Track) -> URL? {
        do {
            let url = try store.export(track)
            lastError = nil
            Diagnostics.shared.log("Track exported: \(url.lastPathComponent)")
            return url
        } catch let error as TrackStoreError {
            lastError = error.errorDescription
            return nil
        } catch {
            lastError = "Koro Maps could not export the track. Check that there is free space, then try again."
            return nil
        }
    }

    func rename(_ track: Track, to name: String) {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        do {
            try store.rename(id: track.id, to: trimmed)
            tracks = store.loadTracks()
            lastError = nil
        } catch {
            lastError = "Koro Maps could not rename the track on this phone. Try again."
        }
    }

    func delete(_ track: Track) {
        do {
            try store.delete(id: track.id)
            tracks = store.loadTracks()
            lastError = nil
        } catch {
            lastError = "Koro Maps could not delete the track on this phone. Try again."
        }
    }

    // MARK: Recording

    private func beginUpdates() {
        manager.allowsBackgroundLocationUpdates = true
        manager.showsBackgroundLocationIndicator = true
        manager.startUpdatingLocation()
    }

    private func stopUpdates() {
        manager.stopUpdatingLocation()
        manager.allowsBackgroundLocationUpdates = false
        manager.showsBackgroundLocationIndicator = false
    }

    private func append(_ fix: CLLocation) {
        guard state == .recording, var track = active else { return }
        let accuracy = fix.horizontalAccuracy
        // A fix with no accuracy or a 50 m error circle cannot place a walk; keeping it
        // would draw a jagged line through buildings.
        guard accuracy > 0, accuracy <= 50 else { return }
        let elevation: Double? = fix.verticalAccuracy > 0 ? fix.altitude : nil
        let point = TrackPoint(
            latitude: fix.coordinate.latitude,
            longitude: fix.coordinate.longitude,
            elevation: elevation,
            at: fix.timestamp,
            horizontalAccuracy: accuracy
        )
        if let last = track.points.last {
            // A stationary phone still jitters a few metres; keeping every jitter would add
            // distance nobody walked and thousands of points to the file.
            if point.at < last.at { return }
            if TrackMath.metres(from: last, to: point) < TrackMath.minPointGapM { return }
        }
        track.points.append(point)
        active = track
        elapsed = Self.activeSeconds(track: track, pausedTotal: pausedTotal, pausedAt: pausedAt)
        persistActive(force: false)
    }

    private func persistActive(force: Bool) {
        let now = Date()
        if !force, now.timeIntervalSince(lastSavedAt) < 3 { return }
        lastSavedAt = now
        try? store.saveActive(active)
    }

    private func startTicker() {
        stopTicker()
        let timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
            guard let self, let track = self.active, self.state == .recording else { return }
            self.elapsed = Self.activeSeconds(
                track: track,
                pausedTotal: self.pausedTotal,
                pausedAt: self.pausedAt
            )
        }
        RunLoop.main.add(timer, forMode: .common)
        ticker = timer
    }

    private func stopTicker() {
        ticker?.invalidate()
        ticker = nil
    }

    // MARK: Maths and names

    /// Seconds from the start to the last fix (or to the pause moment while paused), minus
    /// paused time.
    private static func activeSeconds(track: Track, pausedTotal: TimeInterval, pausedAt: Date?) -> TimeInterval {
        let end = pausedAt ?? track.points.last?.at ?? track.startedAt
        return max(0, end.timeIntervalSince(track.startedAt) - pausedTotal)
    }

    private static func elapsed(of track: Track) -> TimeInterval {
        max(0, (track.endedAt ?? track.points.last?.at ?? track.startedAt).timeIntervalSince(track.startedAt))
    }

    /// "Track 24 Dec 2026, 10:30" — the date and minute it started, so two walks on the
    /// same day can be told apart without opening them.
    static func defaultName(for date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_AU")
        formatter.dateFormat = "d MMM yyyy, HH:mm"
        return "Track \(formatter.string(from: date))"
    }
}

extension TrackRecorder: CLLocationManagerDelegate {

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        DispatchQueue.main.async {
            self.authorization = status
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let fix = locations.last else { return }
        DispatchQueue.main.async {
            self.lastFix = fix
            self.append(fix)
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // A single missed fix in a tunnel is normal and needs no notice; a denied permission
        // and a longer loss of signal do, in words rather than system error text.
        if let clError = error as? CLError {
            switch clError.code {
            case .locationUnknown:
                return
            case .denied:
                DispatchQueue.main.async {
                    self.lastError = "Location access is off for Koro Maps, so the track cannot continue. Allow location in iOS Settings, then tap Resume."
                }
                return
            default:
                break
            }
        }
        DispatchQueue.main.async {
            self.lastError = "Koro Maps lost the GPS signal for a moment. Recording continues, and points are added when fixes come back."
        }
    }
}
