import CoreLocation
import Foundation

/// The route's polyline, pre-measured so navigation can ask cheap questions on every
/// GPS fix: where am I on the line, how far to the next turn, how much is left.
///
/// Distances are measured with a local equirectangular projection around the route's
/// centre. Over a city that error is well under a metre, and it keeps the per-fix
/// cost to simple arithmetic instead of a geodesic call per segment.
struct RouteGeometry {

    let shape: [CLLocationCoordinate2D]
    /// Metres from the start of the route to each vertex.
    let cumulative: [Double]

    private let origin: CLLocationCoordinate2D
    private let metresPerDegreeLat: Double
    private let metresPerDegreeLon: Double

    init(shape: [CLLocationCoordinate2D]) {
        self.shape = shape
        origin = shape.first ?? CLLocationCoordinate2D(latitude: 0, longitude: 0)
        metresPerDegreeLat = 111_132.0
        metresPerDegreeLon = 111_320.0 * cos(origin.latitude * .pi / 180)

        var running: [Double] = [0]
        running.reserveCapacity(shape.count)
        for index in 1..<max(shape.count, 1) {
            let a = Self.project(shape[index - 1], origin: origin, mPerLat: metresPerDegreeLat, mPerLon: metresPerDegreeLon)
            let b = Self.project(shape[index], origin: origin, mPerLat: metresPerDegreeLat, mPerLon: metresPerDegreeLon)
            running.append(running[index - 1] + hypot(b.x - a.x, b.y - a.y))
        }
        cumulative = running
    }

    var length: Double { cumulative.last ?? 0 }

    /// Nearest point on the polyline: the vertex index it falls after, the distance
    /// from the point to the line, and how far along the route it is.
    func nearest(to coordinate: CLLocationCoordinate2D) -> (index: Int, offRoute: Double, along: Double) {
        guard shape.count > 1 else { return (0, .greatestFiniteMagnitude, 0) }
        let p = Self.project(coordinate, origin: origin, mPerLat: metresPerDegreeLat, mPerLon: metresPerDegreeLon)

        var bestIndex = 0
        var bestDistance = Double.greatestFiniteMagnitude
        var bestAlong = 0.0

        for index in 1..<shape.count {
            let a = Self.project(shape[index - 1], origin: origin, mPerLat: metresPerDegreeLat, mPerLon: metresPerDegreeLon)
            let b = Self.project(shape[index], origin: origin, mPerLat: metresPerDegreeLat, mPerLon: metresPerDegreeLon)

            let dx = b.x - a.x
            let dy = b.y - a.y
            let lengthSquared = dx * dx + dy * dy
            let t = lengthSquared > 0 ? max(0, min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared)) : 0

            let projection = (x: a.x + t * dx, y: a.y + t * dy)
            let distance = hypot(p.x - projection.x, p.y - projection.y)

            if distance < bestDistance {
                bestDistance = distance
                bestIndex = index - 1
                let segment = cumulative[index] - cumulative[index - 1]
                bestAlong = cumulative[index - 1] + segment * t
            }
        }

        return (bestIndex, bestDistance, bestAlong)
    }

    /// Metres of route remaining from a point along the line.
    func remaining(from along: Double, to shapeIndex: Int? = nil) -> Double {
        if let shapeIndex, shapeIndex < cumulative.count {
            return max(0, cumulative[shapeIndex] - along)
        }
        return max(0, length - along)
    }

    /// A coordinate a little ahead of the given point, for the camera's look-ahead.
    func coordinate(aheadOf along: Double, by metres: Double) -> CLLocationCoordinate2D {
        let target = min(length, along + metres)
        guard let index = cumulative.firstIndex(where: { $0 >= target }), index > 0 else {
            return shape.last ?? origin
        }
        let previous = cumulative[index - 1]
        let segment = cumulative[index] - previous
        let t = segment > 0 ? (target - previous) / segment : 0
        let a = shape[index - 1]
        let b = shape[index]
        return CLLocationCoordinate2D(
            latitude: a.latitude + (b.latitude - a.latitude) * t,
            longitude: a.longitude + (b.longitude - a.longitude) * t
        )
    }

    private static func project(
        _ coordinate: CLLocationCoordinate2D,
        origin: CLLocationCoordinate2D,
        mPerLat: Double,
        mPerLon: Double
    ) -> (x: Double, y: Double) {
        (
            x: (coordinate.longitude - origin.longitude) * mPerLon,
            y: (coordinate.latitude - origin.latitude) * mPerLat
        )
    }
}
