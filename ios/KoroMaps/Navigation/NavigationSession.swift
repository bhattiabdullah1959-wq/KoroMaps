import AVFoundation
import Combine
import CoreLocation
import Foundation

/// Spoken guidance.
///
/// The audio session is `.playback` with `.duckOthers`: when Koro Maps speaks, music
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
        _ = synthesizer.stopSpeaking(at: .immediate)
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
    /// The instruction ahead of the driver; nil once only the destination is left.
    private var stepIndex: Int?
    private var offRouteFixes = 0
    private var lastReroute = Date.distantPast
    private var lastFix: CLLocationCoordinate2D?
    private var destination: CLLocationCoordinate2D?
    /// Asks for a route from the driver's position to the destination. Production
    /// passes the Valhalla router's `route(from:to:completion:)`; tests pass a closure
    /// so they can answer a pending reroute at the moment they choose.
    private var requestReroute: (
        CLLocationCoordinate2D, CLLocationCoordinate2D, @escaping (Result<Route, Error>) -> Void
    ) -> Void = { _, _, completion in
        completion(.failure(RouteError.engineFailed("no router")))
    }
    private var hasRouter = false
    private var rerouteGeneration = 0

    var voiceEnabled: Bool {
        get { guide.enabled }
        set { guide.enabled = newValue }
    }

    func configure(router: ValhallaRouter?, voiceEnabled: Bool) {
        guide.enabled = voiceEnabled
        if let router {
            requestReroute = { from, to, completion in
                router.route(from: from, to: to, completion: completion)
            }
            hasRouter = true
        } else {
            hasRouter = false
        }
    }

    /// Test seam: a reroute request the test answers itself, the way the router would.
    func configure(
        reroute: @escaping (
            CLLocationCoordinate2D, CLLocationCoordinate2D, @escaping (Result<Route, Error>) -> Void
        ) -> Void,
        voiceEnabled: Bool
    ) {
        requestReroute = reroute
        hasRouter = true
        guide.enabled = voiceEnabled
    }

    func start(route: Route) {
        self.route = route
        geometry = RouteGeometry(shape: route.shape)
        stepIndex = nil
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
        updateDistanceToManeuver(along: 0)
        // The first instruction, said as the trip starts: the driver should hear what
        // to do at once, not wait for the first approach band.
        if let first = route.steps.first, first.kind != .arrive {
            guide.announce(first.spoken, id: "start")
        }
        Diagnostics.shared.log(
            "Trip started: \(Format.distance(route.distanceMeters)), \(route.steps.count) steps, "
            + "\(route.shape.count) shape points"
        )
    }

    func stop(reason: String = "ended by user") {
        // Any reroute still in flight belongs to the trip that is ending. Bumping the
        // generation makes its answer arrive too late to start anything.
        rerouteGeneration += 1
        guide.deactivate()
        guide.reset()
        status = .idle
        route = nil
        geometry = nil
        stepIndex = nil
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

        remainingDistance = max(0, geometry.length - along)
        updateDistanceToManeuver(along: along)

        if let route, route.durationSeconds > 0, geometry.length > 0 {
            remainingTime = route.durationSeconds * (remainingDistance / geometry.length)
        }

        if let step {
            announceApproach(step: step)
        }

        // Arrival: at the end of the line, or just short of it when there is no
        // instruction left to read (the last stretch has no maneuver of its own).
        if remainingDistance < 25 || (step == nil && distanceToManeuver < 40) {
            failure = nil
            status = .arrived
            guide.announce("You have arrived.", id: "arrived")
            Diagnostics.shared.log("Arrived: \(Format.distance(remainingDistance)) from the destination")
        }

        // The final stretch (no step ahead) is logged under the arrival maneuver's number.
        let loggedStep = stepIndex ?? max(0, (route?.steps.count ?? 1) - 1)
        Diagnostics.shared.logFix(fix, step: loggedStep, remaining: remainingDistance, offRoute: offRoute)
    }

    // MARK: Steps

    /// Picks the instruction ahead of the driver. Valhalla's instruction for a maneuver
    /// is the action taken at its `beginShapeIndex`, so the one to show is the first
    /// maneuver whose segment starts after this point on the line. The last maneuver of
    /// a trip is the arrival itself ("You have arrived…"), not a turn to count down to:
    /// once it is the only one left there is no step, and the card says to continue to
    /// the destination.
    private func advanceStepIfNeeded(forShapeIndex index: Int, force: Bool = false) {
        guard let route, !route.steps.isEmpty else { return }

        let instructions = route.steps.last?.kind == .arrive ? route.steps.count - 1 : route.steps.count
        var target: Int?
        for offset in 0..<instructions where route.steps[offset].beginShapeIndex > index {
            target = offset
            break
        }
        guard force || target != stepIndex else { return }

        stepIndex = target
        step = target.map { route.steps[$0] }
        nextStep = target.flatMap { offset in
            offset + 1 < instructions ? route.steps[offset + 1] : nil
        }
        if let step {
            Diagnostics.shared.log("Step \((target ?? 0) + 1)/\(route.steps.count): \(step.instruction)")
        } else {
            Diagnostics.shared.log("Final stretch: no more instructions")
        }
    }

    /// Distance to the maneuver being approached, or to the destination when there is
    /// none left. Measured along the route from the driver's projected position.
    private func updateDistanceToManeuver(along: Double) {
        guard let geometry else { return }
        if let step {
            let index = max(0, min(step.beginShapeIndex, geometry.cumulative.count - 1))
            distanceToManeuver = max(0, geometry.cumulative[index] - along)
        } else {
            distanceToManeuver = max(0, geometry.length - along)
        }
    }

    /// Two warnings per maneuver: one at a distance a driver can act on, one at the
    /// corner. The second is suppressed when the first was too recent to matter.
    private func announceApproach(step: Route.Step) {
        guard let stepIndex else { return }
        let id = "\(step.id)-\(stepIndex)"
        if distanceToManeuver < 400, distanceToManeuver > 150 {
            guide.announce("In \(Int(distanceToManeuver / 50) * 50) metres, \(step.spoken)", id: "\(id)-far")
        } else if distanceToManeuver < 120, distanceToManeuver > 30 {
            guide.announce(step.spoken, id: "\(id)-near")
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

    private func reroute(from coordinate: CLLocationCoordinate2D) {
        lastReroute = Date()
        offRouteFixes = 0

        guard hasRouter, let destination else {
            failure = Failure(
                reason: "Koro Maps lost its routing engine. End the trip and plan it again.",
                canRetry: false
            )
            return
        }
        status = .rerouting
        rerouteGeneration += 1
        let generation = rerouteGeneration
        Diagnostics.shared.log("Off route — rerouting from the current position")

        requestReroute(coordinate, destination) { [weak self] result in
            guard let self, generation == self.rerouteGeneration else { return }
            // The answer only means something while this reroute is still what the
            // driver is waiting for. If the trip was ended, or the driver arrived
            // while the engine was thinking, the answer is dropped: a late success
            // must not restart guidance after "You have arrived" or a tap on End.
            guard self.status == .rerouting else { return }
            switch result {
            case .success(let route):
                self.offRouteFixes = 0
                self.offRoute = false
                self.start(route: route)
            case .failure(let error):
                // Still on the old route line, so guidance keeps advancing while the
                // failure is on screen; the next off-route run tries again.
                self.status = .running
                self.failure = Failure(
                    reason: RouteError.driverMessage(for: error, context: .rerouting),
                    canRetry: true
                )
                Diagnostics.shared.log("Reroute failed: \(error.localizedDescription)")
            }
        }
    }
}
