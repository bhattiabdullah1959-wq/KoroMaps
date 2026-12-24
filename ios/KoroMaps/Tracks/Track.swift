import CoreLocation
import Foundation

/// One recorded GPS fix.
///
/// Positions are kept as plain numbers so the track file is simple JSON, and the
/// altitude is optional because a fix can arrive without a usable altitude.
struct TrackPoint: Codable, Equatable, Sendable {
    let latitude: Double
    let longitude: Double
    /// Metres above sea level, when the fix carried an altitude. Nil when it did not.
    let elevation: Double?
    let at: Date
    /// Horizontal accuracy radius in metres, as reported by Core Location.
    let horizontalAccuracy: Double

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }
}

/// A recorded track: one continuous recording, finished or still in progress.
///
/// A running track has `endedAt == nil`; finishing sets the end time. Everything the
/// screens show is computed from the points, so there is no second copy of the numbers
/// that could drift from the geometry.
struct Track: Codable, Identifiable, Equatable, Sendable {
    var id: UUID = UUID()
    var name: String
    var startedAt: Date
    var endedAt: Date? = nil
    var points: [TrackPoint] = []

    var isFinished: Bool { endedAt != nil }

    /// Distance along the recorded points, in metres.
    var distanceM: Double { TrackMath.distance(points) }

    /// Elapsed time from the start to the finish, or to the last fix while still running.
    var elapsed: TimeInterval {
        let end = endedAt ?? points.last?.at ?? startedAt
        return max(0, end.timeIntervalSince(startedAt))
    }

    /// Height gained, with the GPS noise gate from `TrackMath`.
    var ascentM: Double { TrackMath.elevationGain(points) }

    /// Height lost, with the same gate.
    var descentM: Double { TrackMath.elevationLoss(points) }
}

/// Pure maths on a list of points, so the numbers can be tested without a location
/// manager: distance from the haversine formula, height gain and loss with a noise gate.
enum TrackMath {

    /// Points closer than this to the last kept point are treated as a stationary phone
    /// jittering, not as movement.
    static let minPointGapM: Double = 3

    /// Mean Earth radius in metres (IUGG).
    private static let earthRadiusM = 6_371_000.0

    static func metres(from a: TrackPoint, to b: TrackPoint) -> Double {
        metres(from: a.coordinate, to: b.coordinate)
    }

    /// Great-circle distance in metres between two coordinates.
    static func metres(from a: CLLocationCoordinate2D, to b: CLLocationCoordinate2D) -> Double {
        let lat1 = a.latitude * .pi / 180
        let lat2 = b.latitude * .pi / 180
        let dLat = lat2 - lat1
        let dLon = (b.longitude - a.longitude) * .pi / 180
        let h = sin(dLat / 2) * sin(dLat / 2)
            + cos(lat1) * cos(lat2) * sin(dLon / 2) * sin(dLon / 2)
        return 2 * earthRadiusM * asin(min(1, sqrt(h)))
    }

    /// Total length of the track through its points, in metres.
    static func distance(_ points: [TrackPoint]) -> Double {
        guard points.count > 1 else { return 0 }
        var total = 0.0
        for index in 1..<points.count {
            total += metres(from: points[index - 1], to: points[index])
        }
        return total
    }

    /// Height gained, with a noise gate: a change smaller than `gate` metres is treated as
    /// GPS altitude noise and ignored. Only a climb that reaches the gate adds to the
    /// total, so a phone resting on a table does not add up to a hill.
    static func elevationGain(_ points: [TrackPoint], gate: Double = 1.0) -> Double {
        var gained = 0.0
        var reference: Double?
        for point in points {
            guard let elevation = point.elevation else { continue }
            guard let last = reference else {
                reference = elevation
                continue
            }
            let change = elevation - last
            if change >= gate {
                gained += change
                reference = elevation
            } else if change <= -gate {
                // The climb is over (or a drop has begun): measure the next climb from here.
                reference = elevation
            }
        }
        return gained
    }

    /// Height lost, with the same noise gate as `elevationGain`.
    static func elevationLoss(_ points: [TrackPoint], gate: Double = 1.0) -> Double {
        var lost = 0.0
        var reference: Double?
        for point in points {
            guard let elevation = point.elevation else { continue }
            guard let last = reference else {
                reference = elevation
                continue
            }
            let change = elevation - last
            if change <= -gate {
                lost += -change
                reference = elevation
            } else if change >= gate {
                reference = elevation
            }
        }
        return lost
    }
}
