import CoreLocation
import XCTest
@testable import KoroMaps

/// The route line: Valhalla's polyline decoding and the per-fix geometry questions the
/// session asks (nearest point on the line, distance off it, distance along it).
///
/// The encoded strings were produced by an independent encoder: the five-digit one is the
/// well-known reference sample, and the six-digit one is the same encoder at Valhalla's
/// precision (1e6) for three Melbourne coordinates.
final class RouteGeometryTests: XCTestCase {

    // MARK: Polyline

    func testFiveDigitReferencePolylineDecodes() {
        // Google's documented sample: (38.5,-120.2), (40.7,-120.95), (43.252,-126.453).
        let shape = Polyline.decode("_p~iF~ps|U_ulLnnqC_mqNvxq`@", precision: 1e5)
        XCTAssertEqual(shape.count, 3)
        let expected = [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)]
        for (point, pair) in zip(shape, expected) {
            XCTAssertEqual(point.latitude, pair.0, accuracy: 0.00001)
            XCTAssertEqual(point.longitude, pair.1, accuracy: 0.00001)
        }
    }

    func testSixDigitValhallaPolylineDecodes() {
        // (-37.8165,144.9690), (-37.8100,144.9690), (-37.8050,144.9800) at 1e6.
        let shape = Polyline.decode("fjccgAoqeosGguK?owHonT")
        XCTAssertEqual(shape.count, 3)
        XCTAssertEqual(shape[0].latitude, -37.8165, accuracy: 0.000001)
        XCTAssertEqual(shape[0].longitude, 144.9690, accuracy: 0.000001)
        XCTAssertEqual(shape[1].latitude, -37.8100, accuracy: 0.000001)
        XCTAssertEqual(shape[1].longitude, 144.9690, accuracy: 0.000001)
        XCTAssertEqual(shape[2].latitude, -37.8050, accuracy: 0.000001)
        XCTAssertEqual(shape[2].longitude, 144.9800, accuracy: 0.001)
    }

    func testAnEmptyPolylineDecodesToNothing() {
        XCTAssertTrue(Polyline.decode("").isEmpty)
    }

    // MARK: Geometry

    private let start = -37.8
    /// 0.0009 degrees of latitude is about 100.0 m.
    private let hundredMetres = 0.0009

    /// Three points due north, about 100 m apart: a 200 m line.
    private func northLine() -> RouteGeometry {
        RouteGeometry(shape: [
            CLLocationCoordinate2D(latitude: start, longitude: 144.96),
            CLLocationCoordinate2D(latitude: start + hundredMetres, longitude: 144.96),
            CLLocationCoordinate2D(latitude: start + 2 * hundredMetres, longitude: 144.96),
        ])
    }

    func testTheLineIsMeasuredInMetres() {
        let geometry = northLine()
        XCTAssertEqual(geometry.length, 200.08, accuracy: 0.2)
        XCTAssertEqual(geometry.cumulative.count, 3)
    }

    func testAPointBesideTheLineReportsHowFarAlongAndHowFarOffItIs() {
        let geometry = northLine()
        // Halfway to the first vertex (about 50 m along) and 4.4 m east of the line.
        let point = CLLocationCoordinate2D(latitude: start + hundredMetres / 2, longitude: 144.96005)
        let nearest = geometry.nearest(to: point)
        XCTAssertEqual(nearest.index, 0, "the segment from vertex 0 to vertex 1")
        XCTAssertEqual(nearest.along, 50.01, accuracy: 0.5)
        XCTAssertEqual(nearest.offRoute, 4.4, accuracy: 0.4)
    }

    func testTheNearestIndexMovesOnAtAVertex() {
        let geometry = northLine()
        // Just past the first vertex: the segment now starts at vertex 1.
        let point = CLLocationCoordinate2D(latitude: start + hundredMetres * 1.1, longitude: 144.96)
        let nearest = geometry.nearest(to: point)
        XCTAssertEqual(nearest.index, 1)
        XCTAssertEqual(nearest.along, 110.04, accuracy: 0.5)
        XCTAssertEqual(nearest.offRoute, 0, accuracy: 0.05)
    }

    func testAPointBeyondTheDestinationProjectsToTheEnd() {
        let geometry = northLine()
        let point = CLLocationCoordinate2D(latitude: start + 3 * hundredMetres, longitude: 144.96)
        let nearest = geometry.nearest(to: point)
        XCTAssertEqual(nearest.index, 1, "the last segment")
        XCTAssertEqual(nearest.along, geometry.length, accuracy: 0.01, "never further along than the line")
        XCTAssertEqual(nearest.offRoute, 100.04, accuracy: 1.0)
    }

    func testAPointAheadOnTheLineIsInterpolated() {
        let geometry = northLine()
        // 50 m ahead of a point 25 m along is 75 m along: three quarters of the way to
        // the first vertex.
        let ahead = geometry.coordinate(aheadOf: 25, by: 50)
        XCTAssertEqual(ahead.latitude, start + hundredMetres * 0.75, accuracy: 0.00002)
        XCTAssertEqual(ahead.longitude, 144.96, accuracy: 0.00001)
    }

    func testASinglePointLineCannotBeSearched() {
        let geometry = RouteGeometry(shape: [CLLocationCoordinate2D(latitude: start, longitude: 144.96)])
        XCTAssertEqual(geometry.length, 0)
        let nearest = geometry.nearest(to: CLLocationCoordinate2D(latitude: start + 0.001, longitude: 144.96))
        XCTAssertEqual(nearest.index, 0)
        XCTAssertEqual(nearest.offRoute, .greatestFiniteMagnitude)
        XCTAssertEqual(nearest.along, 0)
    }
}
