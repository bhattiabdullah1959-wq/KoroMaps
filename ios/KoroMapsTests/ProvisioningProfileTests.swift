import XCTest
@testable import KoroMaps

/// Reading the expiry out of a sideloaded build's `embedded.mobileprovision`, and turning
/// it into whole days. A free Apple ID profile lasts 7 days, so saying "expired" while
/// hours are left, or "7 days" with one day left, is the difference between a calm re-sign
/// and a dead app on a drive.
final class ProvisioningProfileTests: XCTestCase {

    private func plist(expiration: String?) -> String {
        let expiry = expiration.map { "<key>ExpirationDate</key><date>\($0)</date>" } ?? ""
        return """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
        <plist version="1.0">
        <dict>
        <key>Name</key><string>Koro Maps Test</string>
        \(expiry)
        <key>UUID</key><string>00000000-0000-0000-0000-000000000000</string>
        </dict>
        </plist>
        """
    }

    /// The file on the phone is a CMS envelope with the plist inside it, so the parser
    /// has to find the plist between binary junk on both sides.
    private func wrapped(_ plist: String) -> Data {
        var data = Data([0x30, 0x82, 0x12, 0x34, 0x06, 0x09, 0x2A, 0x86])
        data.append(Data(plist.utf8))
        data.append(Data([0x00, 0xFF, 0xAA, 0x55]))
        return data
    }

    func testTheExpiryIsReadFromInsideTheEnvelope() throws {
        let data = wrapped(plist(expiration: "2026-12-30T12:00:00Z"))
        let date = try XCTUnwrap(ProvisioningProfile.expirationDate(in: data))

        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let parts = calendar.dateComponents([.year, .month, .day, .hour], from: date)
        XCTAssertEqual(parts.year, 2026)
        XCTAssertEqual(parts.month, 12)
        XCTAssertEqual(parts.day, 30)
        XCTAssertEqual(parts.hour, 12)
    }

    func testBytesWithoutAPlistGiveNoExpiry() {
        XCTAssertNil(ProvisioningProfile.expirationDate(in: Data("not a profile".utf8)))
    }

    func testAPlistWithoutAnExpiryDateGivesNoExpiry() {
        XCTAssertNil(ProvisioningProfile.expirationDate(in: wrapped(plist(expiration: nil))))
    }

    func testAFullDayLeftIsThatManyWholeDays() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let later = now.addingTimeInterval(6 * 86_400 + 3600)
        XCTAssertEqual(ProvisioningProfile.daysRemaining(until: later, now: now), 6)
    }

    func testHoursLeftIsZeroDaysAndNotExpired() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let later = now.addingTimeInterval(11 * 3600)
        let days = ProvisioningProfile.daysRemaining(until: later, now: now)
        XCTAssertEqual(days, 0, "11 hours left is less than a day, not a negative number")
        XCTAssertFalse(days < 0, "a profile with hours left must not read as expired")
    }

    func testAProfileThatHasRunOutIsNegative() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let earlier = now.addingTimeInterval(-3600)
        let days = ProvisioningProfile.daysRemaining(until: earlier, now: now)
        XCTAssertEqual(days, -1, "one hour past expiry is below zero, so the screen says expired")
    }
}
