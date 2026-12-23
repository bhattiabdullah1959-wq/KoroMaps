import CoreLocation
import Foundation

/// One leg of a Valhalla trip, decoded from the engine's own JSON.
///
/// The wrapper can also decode into generated models, but this app uses
/// `route(rawRequest:)` and decodes here for one reason: the server sends the same
/// payload, so the shapes the client depends on are the shapes we already test.
struct ValhallaResponse: Decodable {

    struct Trip: Decodable {
        let summary: Summary
        let legs: [Leg]
        let status: Int?
        let statusMessage: String?
    }

    struct Summary: Decodable {
        /// Metres.
        let length: Double
        /// Seconds.
        let time: Double
    }

    struct Leg: Decodable {
        /// Polyline with six digits of precision (1e6), not the usual five.
        let shape: String
        let maneuvers: [Maneuver]
        let summary: Summary
    }

    struct Maneuver: Decodable {
        let type: Int
        let instruction: String
        let length: Double
        let time: Double
        let beginShapeIndex: Int
        let endShapeIndex: Int
        let streetNames: [String]?
        /// What the voice says as the driver approaches the maneuver ("Turn left onto…").
        /// The engine's `verbal_post_transition_instruction` describes the road after it
        /// ("Continue on…"), which is the wrong cue before the turn.
        let verbalPreTransitionInstruction: String?
    }

    let trip: Trip
}

/// What the UI and the navigator work with.
struct Route {
    enum Kind {
        case depart, arrive, left, right, slightLeft, slightRight, sharpLeft, sharpRight
        case straight, uturn, roundabout, merge, ramp, ferry

        /// A glyph from SF Symbols, not an emoji and not a hand-drawn set: at 30 pt
        /// in sunlight, Apple's own arrow shapes are the most legible thing available.
        var symbol: String {
            switch self {
            case .depart: return "location.north.fill"
            case .arrive: return "flag.checkered"
            case .left: return "arrow.turn.up.left"
            case .right: return "arrow.turn.up.right"
            case .slightLeft: return "arrow.up.left"
            case .slightRight: return "arrow.up.right"
            case .sharpLeft: return "arrow.uturn.left"
            case .sharpRight: return "arrow.uturn.right"
            case .straight: return "arrow.up"
            case .uturn: return "arrow.uturn.down"
            case .roundabout: return "arrow.triangle.turn.up.right.circle"
            case .merge: return "arrow.merge"
            case .ramp: return "arrow.up.forward"
            case .ferry: return "ferry"
            }
        }
    }

    struct Step: Identifiable {
        let id = UUID()
        let kind: Kind
        let instruction: String
        let spoken: String
        let beginShapeIndex: Int
        let endShapeIndex: Int
        let distanceMeters: Double
        let durationSeconds: Double

        var distanceText: String { Format.distance(distanceMeters) }
    }

    /// Identity for the map: a reroute produces a new route and must redraw.
    let id = UUID()
    let shape: [CLLocationCoordinate2D]
    let steps: [Step]
    let distanceMeters: Double
    let durationSeconds: Double

    var destination: CLLocationCoordinate2D? { shape.last }
}

extension ValhallaResponse {

    /// Flattens legs into one shape and one step list. Multi-leg trips arrive when
    /// waypoints are used; the engine concatenates them here so navigation only ever
    /// walks a single array of shape indices.
    func toRoute() -> Route {
        var shape: [CLLocationCoordinate2D] = []
        var steps: [Route.Step] = []

        for leg in trip.legs {
            let offset = shape.count
            let legShape = Polyline.decode(leg.shape)
            shape.append(contentsOf: legShape)

            for maneuver in leg.maneuvers {
                steps.append(
                    Route.Step(
                        kind: Self.kind(for: maneuver.type),
                        instruction: maneuver.instruction,
                        spoken: maneuver.verbalPreTransitionInstruction ?? maneuver.instruction,
                        beginShapeIndex: maneuver.beginShapeIndex + offset,
                        endShapeIndex: maneuver.endShapeIndex + offset,
                        distanceMeters: maneuver.length,
                        durationSeconds: maneuver.time
                    )
                )
            }
        }

        return Route(
            shape: shape,
            steps: steps,
            distanceMeters: trip.summary.length,
            durationSeconds: trip.summary.time
        )
    }

    /// Valhalla maneuver types, mapped to the shapes we draw. Anything unmapped
    /// falls back to "straight", which is the safe reading of an unknown arrow.
    private static func kind(for type: Int) -> Route.Kind {
        switch type {
        case 1, 2, 3: return .depart
        case 4, 5, 6: return .arrive
        case 9: return .slightRight
        case 10: return .right
        case 11: return .sharpRight
        case 12: return .uturn
        case 13: return .uturn
        case 14: return .sharpLeft
        case 15: return .left
        case 16: return .slightLeft
        case 17: return .ramp
        case 18: return .ramp
        case 19: return .ramp
        case 20: return .right
        case 21: return .left
        case 22: return .straight
        case 23: return .slightRight
        case 24: return .slightLeft
        case 25: return .merge
        case 26, 27: return .roundabout
        case 28, 29: return .ferry
        default: return .straight
        }
    }
}

/// Google/Valhalla encoded polyline. Valhalla uses six digits of precision; pass
/// `precision: 1e5` for a five-digit polyline from anywhere else.
enum Polyline {

    static func decode(_ encoded: String, precision: Double = 1e6) -> [CLLocationCoordinate2D] {
        var coordinates: [CLLocationCoordinate2D] = []
        var index = encoded.startIndex
        var latitude = 0
        var longitude = 0

        while index < encoded.endIndex {
            var shift = 0
            var result = 0
            var byte = 0
            repeat {
                guard let scalar = encoded[index].asciiValue else { return coordinates }
                byte = Int(scalar) - 63
                index = encoded.index(after: index)
                result |= (byte & 0x1F) << shift
                shift += 5
            } while byte >= 0x20 && index < encoded.endIndex

            latitude += (result & 1) != 0 ? ~(result >> 1) : (result >> 1)

            shift = 0
            result = 0
            repeat {
                guard index < encoded.endIndex, let scalar = encoded[index].asciiValue else { return coordinates }
                byte = Int(scalar) - 63
                index = encoded.index(after: index)
                result |= (byte & 0x1F) << shift
                shift += 5
            } while byte >= 0x20 && index < encoded.endIndex

            longitude += (result & 1) != 0 ? ~(result >> 1) : (result >> 1)

            coordinates.append(
                CLLocationCoordinate2D(
                    latitude: Double(latitude) / precision,
                    longitude: Double(longitude) / precision
                )
            )
        }

        return coordinates
    }
}

/// Distance and duration, formatted once so every surface agrees.
enum Format {

    static func distance(_ metres: Double) -> String {
        // Metres are shown to the nearest 10, but a value that rounds up to 1000 is
        // shown in kilometres ("1.0 km", not "1000 m").
        let rounded = Int((metres / 10).rounded()) * 10
        if rounded < 1000 {
            return "\(rounded) m"
        }
        let km = metres / 1000
        return km < 9.95 ? String(format: "%.1f km", km) : "\(Int(km.rounded())) km"
    }

    /// The same distance written to be spoken: "320 metres", "1.2 kilometres".
    static func spokenDistance(_ metres: Double) -> String {
        let rounded = Int((metres / 10).rounded()) * 10
        if rounded < 1000 {
            return "\(rounded) metres"
        }
        let km = metres / 1000
        let value = km < 9.95 ? String(format: "%.1f", km) : "\(Int(km.rounded()))"
        return "\(value) kilometres"
    }

    static func duration(_ seconds: Double) -> String {
        let minutes = Int((seconds / 60).rounded())
        if minutes < 60 { return "\(minutes) min" }
        let hours = minutes / 60
        let rest = minutes % 60
        // On the hour it reads "1 h", not "1 h 0 min".
        return rest == 0 ? "\(hours) h" : "\(hours) h \(rest) min"
    }

    static func arrival(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm"
        return formatter.string(from: date)
    }

    /// The same moment as it should be spoken: "2:32 pm", not "14:32".
    static func spokenArrival(_ date: Date) -> String {
        spokenTime.string(from: date)
    }

    private static let spokenTime: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateStyle = .none
        formatter.timeStyle = .short
        return formatter
    }()
}
