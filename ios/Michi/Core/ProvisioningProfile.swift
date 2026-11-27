import Foundation

/// When this build stops working.
///
/// A free Apple ID signs the app with a profile that expires 168 hours after issue.
/// Sideloaded apps carry that profile as `embedded.mobileprovision`, a CMS blob with a
/// plist inside. Reading its `ExpirationDate` lets the app say "expires in 2 days"
/// instead of dying silently in the middle of a drive — the failure this whole
/// sideloading arrangement is most likely to produce.
enum ProvisioningProfile {

    static func expirationDate() -> Date? {
        let url = Bundle.main.bundleURL.appendingPathComponent("embedded.mobileprovision")
        guard let data = try? Data(contentsOf: url) else { return nil }

        // Pull the XML plist out of the CMS envelope rather than parsing the signature.
        guard
            let start = data.range(of: Data("<?xml".utf8)),
            let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex)
        else { return nil }

        let plist = data.subdata(in: start.lowerBound..<end.upperBound)
        guard
            let object = try? PropertyListSerialization.propertyList(from: plist, format: nil),
            let dictionary = object as? [String: Any]
        else { return nil }

        return dictionary["ExpirationDate"] as? Date
    }

    /// Whole days left, floored. Nil when the app was built with a development profile
    /// that carries no embedded provision (a local Xcode build).
    static func daysRemaining(now: Date = Date()) -> Int? {
        guard let expiration = expirationDate() else { return nil }
        return Int(expiration.timeIntervalSince(now) / 86_400)
    }

    static func expirationText() -> String {
        guard let expiration = expirationDate() else {
            return "No embedded profile (a local Xcode build)"
        }
        let formatter = DateFormatter()
        formatter.dateStyle = .medium
        formatter.timeStyle = .short
        return formatter.string(from: expiration)
    }
}
