import XCTest
@testable import KoroMaps

/// How a distance, a duration and a clock time are written on screen and spoken.
///
/// The boundaries are the point: 994 m is not 1 km but 995 m rounds up to "1.0 km" (not
/// "1000 m"), 9.949 km is "9.9 km" and 9.95 km is "10 km", and two hours is "2 h", not
/// "2 h 0 min".
final class FormatTests: XCTestCase {

    // MARK: Distance

    func testDistancesUnderOneKilometreAreShownToTheNearestTenMetres() {
        XCTAssertEqual(Format.distance(0), "0 m")
        XCTAssertEqual(Format.distance(4), "0 m")
        XCTAssertEqual(Format.distance(5), "10 m")
        XCTAssertEqual(Format.distance(99), "100 m")
        XCTAssertEqual(Format.distance(320), "320 m")
        XCTAssertEqual(Format.distance(994), "990 m")
    }

    func testAValueThatRoundsUpToOneKilometreSwitchesUnit() {
        XCTAssertEqual(Format.distance(995), "1.0 km", "the nearest 10 m is 1000 m, shown as km")
        XCTAssertEqual(Format.distance(999), "1.0 km")
        XCTAssertEqual(Format.distance(1000), "1.0 km")
        XCTAssertEqual(Format.spokenDistance(995), "1.0 kilometres")
    }

    func testKilometresOneDecimalBelowTenThenWholeNumbers() {
        XCTAssertEqual(Format.distance(1000), "1.0 km")
        XCTAssertEqual(Format.distance(9949), "9.9 km")
        XCTAssertEqual(Format.distance(9950), "10 km")
        XCTAssertEqual(Format.distance(10000), "10 km")
        XCTAssertEqual(Format.distance(15400), "15 km")
    }

    func testSpokenDistanceUsesMetresAndKilometres() {
        XCTAssertEqual(Format.spokenDistance(0), "0 metres")
        XCTAssertEqual(Format.spokenDistance(5), "10 metres")
        XCTAssertEqual(Format.spokenDistance(320), "320 metres")
        XCTAssertEqual(Format.spokenDistance(1234), "1.2 kilometres")
        XCTAssertEqual(Format.spokenDistance(15400), "15 kilometres")
    }

    // MARK: Duration

    func testDurationsUnderAnHourAreMinutes() {
        XCTAssertEqual(Format.duration(0), "0 min")
        XCTAssertEqual(Format.duration(29), "0 min")
        XCTAssertEqual(Format.duration(30), "1 min")
        XCTAssertEqual(Format.duration(3540), "59 min")
    }

    func testWholeHoursReadAsHoursOnly() {
        XCTAssertEqual(Format.duration(3599), "1 h", "60 rounded minutes is one hour, not \"1 h 0 min\"")
        XCTAssertEqual(Format.duration(3600), "1 h")
        XCTAssertEqual(Format.duration(7200), "2 h")
    }

    func testHoursAndMinutesReadTogether() {
        XCTAssertEqual(Format.duration(3660), "1 h 1 min")
        XCTAssertEqual(Format.duration(5400), "1 h 30 min")
        XCTAssertEqual(Format.duration(9000), "2 h 30 min")
    }

    // MARK: Clock time

    func testArrivalIsATwentyFourHourClockTime() {
        var components = DateComponents()
        components.year = 2026
        components.month = 12
        components.day = 23
        components.hour = 14
        components.minute = 5
        let date = Calendar.current.date(from: components)!
        XCTAssertEqual(Format.arrival(date), "14:05")
    }
}
