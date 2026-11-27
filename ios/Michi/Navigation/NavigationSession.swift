import AVFoundation
import CoreLocation
import Foundation

/// Spoken guidance.
///
/// The audio session is `.playback` with `.duckOthers`: when Michi speaks, music
/// drops, then comes back. It is configured only while a trip is active, so the app
/// never holds the audio route open while idle.
final class VoiceGuide {

    private let synthesizer = AVSpeechSynthesizer()
    private var announced: Set<String> = []
    private var sessionConfigured = false

    var enabled = true

    func activate() {
        guard !sessionConfigured else { return }
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers])
            try session.setActive(true, options: [])
            sessionConfigured = true
        } catch {
            // Guidance still shows on screen; only the voice is lost.
            Diagnostics.shared.log("Voice: audio session unavailable — \(error.localizedDescription)")
        }
    }

    func deactivate() {
        guard sessionConfigured else { return }
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        sessionConfigured = false
    }

    /// Announces once per step per distance band. Repeating "turn left" on every fix
    /// is the fastest way to make a driver turn the voice off for good.
    func announce(_ text: String, id: String) {
        guard enabled, !announced.contains(id) else { return }
        announced.insert(id)

        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "en-GB")
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 0.95
        synthesizer.speak(utterance)
    }

    func reset() {
        announced.removeAll()
        synthesizer.stopSpeaking(at: .immediate)
    }
}

/// One trip in progress: which step, how far to it, how much is left, and whether
/// the driver has left the route.
///
/// All state changes happen on the main actor from location fixes; the only
/// asynchronous work is a reroute, which is dropped if a newer one supersedes it.
final class NavigationSession: ObservableObject {

    /// Something guidance could not do on its own.
    ///
    /// Shown in place of the turn card: a driver who has left the route needs to know
    /// the reroute failed, not to keep reading instructions for a route they are no
    /// longer on.
    struct Failure {
        let reason: String
        /// False when there is nothing left to retry with: the engine itself is gone.
        let canRetry: Bool
    }

    enum Status: Equatable {
        case idle
        case running
        case rerouting
        case arrived
    }

    @Published private(set) var status: Status = .idle
    @Published private(set) var step: Route.Step?
    @Published private(set) var nextStep: Route.Step?
    @Published private(set) var distanceToManeuver: Double = 0
    @Published private(set) var remainingDistance: Double = 0
    @Published private(set) var remainingTime: Double = 0
    @Published private(set) var speedKPH: Int = 0
    @Published private(set) var offRoute = false
    @Published private(set) var route: Route?
    @Published private(set) var progress: Double = 0
    @Published private(set) var failure: Failure?

    private let guide = VoiceGuide()
    private var geometry: RouteGeometry?
    private var stepIndex = 0
    private var offRouteFixes = 0
    private var lastReroute = Date.distantPast
    private var lastFix: CLLocationCoordinate2D?
    private var destination: CLLocationCoordinate2D?
    private var router: ValhallaRouter?
    private var rerouteGeneration = 0

    var voiceEnabled: Bool {
        get { guide.enabled }
        set { guide.enabled = newValue }
    }

    func configure(router: ValhallaRouter?, voiceEnabled: Bool) {
        self.router = router
        guide.enabled = voiceEnabled
    }

    func start(route: Route) {
        self.route = route
        geometry = RouteGeometry(shape: route.shape)
        stepIndex = 0
        offRouteFixes = 0
        destination = route.destination
        remainingDistance = route.distanceMeters
        remainingTime = route.durationSeconds
        progress = 0
        failure = nil
        status = .running
        guide.activate()
        guide.reset()
        advanceStepIfNeeded(forShapeIndex: 0, force: true)
        Diagnostics.shared.log(
            "Trip started: \(Format.distance(route.distanceMeters)), \(route.steps.count) steps, "
            + "\(route.shape.count) shape points"
        )
    }

    func stop(reason: String = "ended by user") {
        guide.deactivate()
        guide.reset()
        status = .idle
        route = nil
        geometry = nil
        step = nil
        nextStep = nil
        destination = nil
        speedKPH = 0
        distanceToManeuver = 0
        remainingDistance = 0
        remainingTime = 0
        progress = 0
        offRoute = false
        offRouteFixes = 0
        failure = nil
        lastFix = nil
        Diagnostics.shared.log("Trip stopped: \(reason)")
    }

    func handle(fix: CLLocation) {
        guard status == .running || status == .rerouting, let geometry else { return }

        lastFix = fix.coordinate
        speedKPH = max(0, Int((fix.speed * 3.6).rounded()))
        let nearest = geometry.nearest(to: fix.coordinate)
        progress = geometry.length > 0 ? min(1, nearest.along / geometry.length) : 0

        // Off-route: four consecutive fixes away from the line, so a single bad fix in
        // a tunnel or between buildings does not trigger a pointless reroute.
        if nearest.offRoute > 45 {
            offRouteFixes += 1
        } else {
            offRouteFixes = 0
            if offRoute { offRoute = false }
            // Back on the route: whatever went wrong belongs to the failed attempt, and
            // the turn card is the right thing to show the driver again.
            if status == .running, failure != nil { failure = nil }
        }

        if offRouteFixes >= 4, status != .rerouting, Date().timeIntervalSince(lastReroute) > 8 {
            offRoute = true
            reroute(from: fix.coordinate)
            return
        }

        // Only trust progress along the line while actually on it.
        let along = nearest.offRoute <= 45 ? nearest.along : progress * geometry.length
        advanceStepIfNeeded(forShapeIndex: nearest.index)

        if let step {
            let index = max(0, min(step.beginShapeIndex, geometry.cumulative.count - 1))
            distanceToManeuver = max(0, geometry.cumulative[index] - along)
        }
        remainingDistance = max(0, geometry.length - along)

        if let route, route.durationSeconds > 0, geometry.length > 0 {
            remainingTime = route.durationSeconds * (remainingDistance / geometry.length)
        }

        if let step, let next = nextStep {
            announceApproach(step: step, next: next)
        }

        let onLastStep = stepIndex >= (route?.steps.count ?? 1) - 1
        if remainingDistance < 25 || (onLastStep && distanceToManeuver < 40) {
            failure = nil
            status = .arrived
            guide.announce("You have arrived.", id: "arrived")
            Diagnostics.shared.log("Arrived: \(Format.distance(remainingDistance)) from the destination")
        }

        Diagnostics.shared.logFix(fix, step: stepIndex, remaining: remainingDistance, offRoute: offRoute)
    }

    // MARK: Steps

    private func advanceStepIfNeeded(forShapeIndex index: Int, force: Bool = false) {
        guard let route, !route.steps.isEmpty else { return }

        var target = stepIndex
        for (offset, candidate) in route.steps.enumerated() where candidate.beginShapeIndex <= index {
            target = offset
        }
        guard force || target != stepIndex else { return }

        stepIndex = min(target, route.steps.count - 1)
        step = route.steps[stepIndex]
        nextStep = stepIndex + 1 < route.steps.count ? route.steps[stepIndex + 1] : nil
        Diagnostics.shared.log("Step \(stepIndex + 1)/\(route.steps.count): \(step?.instruction ?? "")")
    }

    /// Two warnings per maneuver: one at a distance a driver can act on, one at the
    /// corner. The second is suppressed when the first was too recent to matter.
    private func announceApproach(step: Route.Step, next: Route.Step) {
        let id = "\(step.id)-\(stepIndex)"
        if distanceToManeuver < 400, distanceToManeuver > 150 {
            guide.announce("In \(Int(distanceToManeuver / 50) * 50) metres, \(next.spoken)", id: "\(id)-far")
        } else if distanceToManeuver < 120, distanceToManeuver > 30 {
            guide.announce(next.spoken, id: "\(id)-near")
        }
    }

    // MARK: Reroute

    /// Tries the reroute again on the driver's word. Offered only when retrying can
    /// actually work, so the button never sits there unable to do anything.
    func retry() {
        guard failure?.canRetry == true, let coordinate = lastFix else { return }
        failure = nil
        reroute(from: coordinate)
    }

    /// What the card says, in words a driver can use.
    ///
    /// The engine's own message goes to the diagnostics log; this sentence is the one
    /// read aloud at 60 km/h, so it names what happened and what Michi is doing about
    /// it, never a framework error string.
    private static func driverMessage(for error: Error) -> String {
        guard let routeError = error as? RouteError else {
            return "Michi could not work out a way back. It keeps trying while you drive."
        }
        switch routeError {
        case .noRoute:
            return "There is no way back to the route from here. Michi keeps trying while you drive."
        case .engineFailed:
            return "The routing engine stopped responding. Michi keeps trying while you drive."
        case .tileMissing:
            return "The pack's routing tiles are missing. Re-import the pack when you have stopped."
        case .noActivePack:
            return "No region pack is active, so Michi cannot replan."
        }
    }

    private func reroute(from coordinate: CLLocationCoordinate2D) {
        lastReroute = Date()
        offRouteFixes = 0

        guard let router, let destination else {
            failure = Failure(
                reason: "Michi lost its routing engine. End the trip and plan it again.",
                canRetry: false
            )
            return
        }
        status = .rerouting
        rerouteGeneration += 1
        let generation = rerouteGeneration
        Diagnostics.shared.log("Off route — rerouting from the current position")

        router.route(from: coordinate, to: destination) { [weak self] result in
            guard let self, generation == self.rerouteGeneration else { return }
            switch result {
            case .success(let route):
                self.offRouteFixes = 0
                self.offRoute = false
                self.start(route: route)
            case .failure(let error):
                // Still on the old route line, so guidance keeps advancing while the
                // failure is on screen; the next off-route run tries again.
                self.status = .running
                self.failure = Failure(reason: Self.driverMessage(for: error), canRetry: true)
                Diagnostics.shared.log("Reroute failed: \(error.localizedDescription)")
            }
        }
    }
}
