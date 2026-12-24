import XCTest
@testable import KoroMaps

/// The report menu: which types are offered, and that each one carries a usable list of
/// subtypes with the first preselected. The confirm step reads `defaultSubtype` as soon as
/// a type is tapped, so an empty subtype list would crash the sheet.
final class ReportKindTests: XCTestCase {

    func testPoliceIsTheOnlyTypeTheSwitchHides() {
        let withPolice = ReportKind.available(policeReports: true)
        XCTAssertEqual(withPolice, ReportKind.allCases)
        XCTAssertTrue(withPolice.contains(.police))

        let withoutPolice = ReportKind.available(policeReports: false)
        XCTAssertFalse(withoutPolice.contains(.police))
        XCTAssertEqual(withoutPolice.count, ReportKind.allCases.count - 1)
        for kind in ReportKind.allCases where kind != .police {
            XCTAssertTrue(withoutPolice.contains(kind), "\(kind.rawValue) must stay available")
        }
    }

    func testEveryTypeHasASubtypeListAndTheFirstOneIsTheDefault() {
        for kind in ReportKind.allCases {
            XCTAssertFalse(kind.subtypes.isEmpty, "\(kind.rawValue) needs at least one subtype")
            XCTAssertEqual(kind.defaultSubtype, kind.subtypes[0])
            XCTAssertFalse(kind.defaultSubtype.isEmpty)
            XCTAssertEqual(Set(kind.subtypes).count, kind.subtypes.count, "\(kind.rawValue) subtypes must be unique")
        }
    }

    func testEveryTypeHasATitleDetailAndSymbol() {
        for kind in ReportKind.allCases {
            XCTAssertFalse(kind.title.isEmpty)
            XCTAssertFalse(kind.detail.isEmpty)
            XCTAssertFalse(kind.symbol.isEmpty)
            XCTAssertEqual(kind.id, kind.rawValue)
        }
    }

    func testEveryTypeSurvivesAJSONRoundTrip() throws {
        for kind in ReportKind.allCases {
            let data = try JSONEncoder().encode(kind)
            let decoded = try JSONDecoder().decode(ReportKind.self, from: data)
            XCTAssertEqual(decoded, kind, "saved reports name their kind by raw value")
        }
    }
}
