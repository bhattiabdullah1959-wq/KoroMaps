import CoreLocation
import XCTest
@testable import Michi

/// Guidance state driven by synthetic fixes along a straight line of known length, with
/// maneuvers placed at the shape indices Valhalla uses: the instruction for a maneuver is
/// the action taken at its `beginShapeIndex`.
///
/// The route is 30 steps of about 10 m north (about 300 m):
///
///     maneuver 0  depart   begin 0   "Drive north on Road A."
///     maneuver 1  right    begin 10  "Turn right onto Road B."   (about 100 m in)
///     maneuver 2  left     begin 20  "Turn left onto Road C."    (about 200 m in)
///     maneuver 3  arrive   begin 30  "You have arrived at your destination."
///
/// Before the fix the card counted from the start of the stretch the car was already on,
/// so the distance stayed 0 for the whole trip, the card named the road behind the driver
/// and no approach announcement ever fired. These tests pin the behaviour that replaces it.
final class NavigationSessionTests: XCTestCase {

    private let startLatitude = -37.8
    /// 0.00009 degrees of latitude is about 10.0 m.
    private let stepLatitude = 0.00009
    private let points = 30

    private func coordinate(at index: Int) -> CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: startLatitude + Double(index) * stepLatitude, longitude: 144.96)
    }

    private func route() -> Route {
        let shape = (0...points).map { coordinate(at: $0) }
        func step(_ kind: Route.Kind, _ text: String, _ begin: Int, _ end: Int) -> Route.Step {
            Route.Step(
                kind: kind,
                instruction: text,
                spoken: text,
                beginShapeIndex: begin,
                endShapeIndex: end,
                distanceMeters: 0,
                durationSeconds: 0
            )
        }
        return Route(
            shape: shape,
            steps: [
                step(.depart, "Drive north on Road A.", 0, 10),
                step(.right, "Turn right onto Road B.", 10, 20),
                step(.left, "Turn left onto Road C.", 20, 30),
                step(.arrive, "You have arrived at your destination.", 30, 30),
            ],
            distanceMeters: 300,
            durationSeconds: 30
        )
    }

    private func startedSession() -> NavigationSession {
        let session = NavigationSession()
        session.configure(router: nil, voiceEnabled: false)
        session.start(route: route())
        return session
    }

    private func fix(at index: Int) -> CLLocation {
        let point = coordinate(at: index)
        return CLLocation(latitude: point.latitude, longitude: point.longitude)
    }

    // MARK: The instruction ahead

    func testTheCardStartsOnTheFirstTurnAndCountsDownToIt() {
        let session = startedSession()
        XCTAssertEqual(session.step?.instruction, "Turn right onto Road B.", "the first turn is what to do first")
        XCTAssertEqual(session.nextStep?.instruction, "Turn left onto Road C.", "the arrival step is not a \"Then\"")
        XCTAssertEqual(session.distanceToManeuver, 100, accuracy: 1, "about 100 m to the first turn before moving")

        session.handle(fix: fix(at: 5))
        XCTAssertEqual(session.step?.instruction, "Turn right onto Road B.")
        XCTAssertEqual(session.distanceToManeuver, 50, accuracy: 1, "halfway to the turn at index 10")
        XCTAssertEqual(session.remainingDistance, 250, accuracy: 1)

        // A fix in the first half of the stretch must not move the step.
        session.handle(fix: fix(at: 9))
        XCTAssertEqual(session.step?.instruction, "Turn right onto Road B.")
        XCTAssertEqual(session.distanceToManeuver, 10, accuracy: 1, "the countdown reaches the corner")
    }

    func testAfterTheTurnTheCardShowsTheNextTurnAndItsDistance() {
        let session = startedSession()
        session.handle(fix: fix(at: 5))
        session.handle(fix: fix(at: 12))

        XCTAssertEqual(session.step?.instruction, "Turn left onto Road C.", "the right turn is behind the car now")
        XCTAssertNil(session.nextStep, "the only maneuver after the last turn is the arrival itself")
        XCTAssertEqual(session.distanceToManeuver, 80, accuracy: 1, "about 80 m to the turn at index 20")
        XCTAssertEqual(session.remainingDistance, 180, accuracy: 1)
        XCTAssertEqual(session.status, .running)
    }

    // MARK: The final stretch

    func testTheFinalStretchContinuesToTheDestinationAndThenArrives() {
        let session = startedSession()
        session.handle(fix: fix(at: 25))

        XCTAssertNil(session.step, "no turn is left, only the destination")
        XCTAssertNil(session.nextStep)
        XCTAssertEqual(session.distanceToManeuver, 50, accuracy: 1, "with no step the distance is to the destination")
        XCTAssertEqual(session.remainingDistance, session.distanceToManeuver, accuracy: 0.001)
        XCTAssertEqual(session.status, .running)

        // Inside the 40 m arrival radius on the final stretch, with no turn left to
        // read: about 20 m short is arrival.
        session.handle(fix: fix(at: 28))
        XCTAssertEqual(session.status, .arrived)
        XCTAssertEqual(session.distanceToManeuver, 20, accuracy: 1)

        session.handle(fix: fix(at: 30))
        XCTAssertEqual(session.status, .arrived, "arrival sticks until the trip is ended")
    }

    // MARK: Valhalla decoding

    /// Valhalla sends both a pre-transition phrase ("Turn right onto…") and a
    /// post-transition one ("Continue on… for 200 metres"). The voice guide has to use
    /// the first for an approaching turn; the second describes the road after it.
    func testTheSpokenInstructionIsThePreTransitionPhrase() throws {
        let json = """
        {
          "trip": {
            "summary": {"length": 0.3, "time": 30},
            "legs": [{
              "shape": "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
              "summary": {"length": 0.3, "time": 30},
              "maneuvers": [
                {"type": 1, "instruction": "Drive north on Road A.", "length": 0.1, "time": 10,
                 "begin_shape_index": 0, "end_shape_index": 1,
                 "verbal_pre_transition_instruction": "Drive north on Road A.",
                 "verbal_post_transition_instruction": "Continue on Road A for 100 metres."},
                {"type": 10, "instruction": "Turn right onto Road B.", "length": 0.2, "time": 20,
                 "begin_shape_index": 1, "end_shape_index": 2,
                 "verbal_pre_transition_instruction": "Turn right onto Road B.",
                 "verbal_post_transition_instruction": "Continue on Road B for 200 metres."}
              ]
            }]
          }
        }
        """
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        let response = try decoder.decode(ValhallaResponse.self, from: Data(json.utf8))
        let decoded = response.toRoute()

        XCTAssertEqual(decoded.steps.count, 2)
        XCTAssertEqual(decoded.steps[1].instruction, "Turn right onto Road B.")
        XCTAssertEqual(
            decoded.steps[1].spoken,
            "Turn right onto Road B.",
            "the approaching turn is announced from the pre-transition phrase, not \"Continue on…\""
        )
        XCTAssertEqual(decoded.steps[1].beginShapeIndex, 1)
    }
}
