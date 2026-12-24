import CoreLocation
import XCTest
@testable import KoroMaps

/// Search over a pack's place index: what is folded, what is ranked where, how many
/// results come back, and what the second line of a row says.
///
/// The rules are the ones `ios/README.md` and `SearchScreen` promise: two letters minimum,
/// case/punctuation/accents folded, a match at the start of a name above one in the middle,
/// nearer first among matches that start in the same place, at most eight rows.
final class PlaceIndexTests: XCTestCase {

    private let origin = CLLocationCoordinate2D(latitude: -37.81, longitude: 144.96)

    private func place(
        _ id: String,
        _ name: String,
        lat: Double = -37.8101,
        lon: Double = 144.96,
        kind: String? = "residential",
        address: String? = nil
    ) -> IndexedPlace {
        IndexedPlace(id: id, name: name, address: address, kind: kind, latitude: lat, longitude: lon)
    }

    private func index(_ places: [IndexedPlace]) -> PlaceIndex {
        PlaceIndex(entries: places.map { PlaceIndex.Entry(place: $0, foldedName: PlaceIndex.folded($0.name)) })
    }

    // MARK: Minimum query

    func testOneLetterAndBlankQueriesReturnNothing() {
        let idx = index([place("1", "St Kilda Road"), place("2", "Smith Avenue")])
        XCTAssertTrue(idx.search("s", near: origin).isEmpty, "one letter must not dump half the pack")
        XCTAssertTrue(idx.search("", near: origin).isEmpty)
        XCTAssertTrue(idx.search("   ", near: origin).isEmpty)
        XCTAssertTrue(idx.search("..", near: origin).isEmpty, "punctuation only folds to nothing")
        XCTAssertEqual(idx.search("st", near: origin).map(\.id), ["1"])
    }

    // MARK: Folding

    func testCasePunctuationAndAccentsFoldToTheSameResult() {
        let idx = index([
            place("1", "St Kilda Road", lat: -37.83, lon: 144.97),
            place("2", "St. Kilda Rd", lat: -37.82, lon: 144.97),
            place("3", "Rue de l'Église"),
        ])
        XCTAssertEqual(idx.search("st kilda", near: origin).map(\.id), ["2", "1"])
        XCTAssertEqual(idx.search("ST KILDA", near: origin).map(\.id), ["2", "1"])
        XCTAssertEqual(idx.search("st. kilda", near: origin).map(\.id), ["2", "1"])
        XCTAssertEqual(idx.search("eglise", near: origin).map(\.id), ["3"], "an accent is never typed by hand")
    }

    // MARK: Ranking

    func testAMatchAtTheStartOfANameBeatsANearerMatchInTheMiddle() {
        let idx = index([
            place("1", "Kilda Street", lat: -37.8101),          // 11 m away, match at offset 6
            place("2", "St Kilda Road", lat: -37.83, lon: 144.97), // about 2.3 km away, match at offset 0
        ])
        XCTAssertEqual(
            idx.search("st", near: origin).map(\.id),
            ["2", "1"],
            "where the match starts is the first rule, distance only breaks ties"
        )
    }

    func testTheNearerStreetWinsWhenTheMatchStartsInTheSamePlace() {
        let idx = index([
            place("far", "Swanston Street", lat: -37.83, lon: 144.97),
            place("near", "Swanston Lane", lat: -37.8102),
            place("mid", "Swanston Walk", lat: -37.82),
        ])
        XCTAssertEqual(idx.search("swanston", near: origin).map(\.id), ["near", "mid", "far"])
    }

    func testWithoutAFixTheAlphabeticalOrderBreaksTies() {
        let idx = index([
            place("b", "Beacon Street", lat: -37.9),
            place("a", "Albert Street", lat: -37.80),
        ])
        XCTAssertEqual(idx.search("street", near: nil).map(\.id), ["a", "b"])
    }

    func testAtMostEightResultsComeBack() {
        let places = (1...12).map { place("\($0)", "Alpha Road \($0)") }
        XCTAssertEqual(index(places).search("alpha", near: origin).count, PlaceIndex.resultLimit)
        XCTAssertEqual(PlaceIndex.resultLimit, 8)
    }

    // MARK: The second line of a row

    func testTheSubtitleIsTheAddressOrTheStreetKind() {
        XCTAssertEqual(place("1", "Swanston Street", kind: "primary", address: "Melbourne").subtitle, "Melbourne")
        XCTAssertEqual(place("2", "Smith Street", kind: "living_street").subtitle, "Living Street")
        XCTAssertEqual(place("3", "Smith Street", kind: nil, address: nil).subtitle, "Street")
        XCTAssertEqual(place("4", "Smith Street", kind: "", address: "").subtitle, "Street")
    }
}
