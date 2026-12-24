import Foundation

/// The things a person can report, and the subtypes the confirm step offers.
///
/// This is the list the recon map found in the original, minus two: school zones need a
/// dataset of zone polygons this build does not have, and a photo needs a photo permission
/// this app deliberately does not ask for. Both are recorded in the build log rather than
/// shown as a button that cannot work.
enum ReportKind: String, CaseIterable, Identifiable, Codable, Sendable {

    case traffic
    case crash
    case hazard
    case closure
    case camera
    case police

    var id: String { rawValue }

    /// The button's one line. A verb would be wrong here: the person is naming a thing,
    /// and the confirm step is where it becomes an action.
    var title: String {
        switch self {
        case .traffic: return "Traffic"
        case .crash: return "Crash"
        case .hazard: return "Hazard"
        case .closure: return "Closed road"
        case .camera: return "Camera"
        case .police: return "Police"
        }
    }

    /// What has to be true to tap it. It is what stops "Traffic" being read as the traffic
    /// layer rather than as a report.
    var detail: String {
        switch self {
        case .traffic: return "Slow or stopped"
        case .crash: return "Vehicles in a collision"
        case .hazard: return "Something on the road"
        case .closure: return "Lanes shut"
        case .camera: return "A speed camera"
        case .police: return "Stopped ahead"
        }
    }

    /// Only symbols that exist on iOS 16.4 and still read as the thing at 22 pt.
    var symbol: String {
        switch self {
        case .traffic: return "car.fill"
        case .crash: return "exclamationmark.octagon.fill"
        case .hazard: return "exclamationmark.triangle.fill"
        case .closure: return "nosign"
        case .camera: return "camera.fill"
        case .police: return "shield.fill"
        }
    }

    /// The subtypes the confirm step offers, first one preselected: short enough for a
    /// chip, specific enough that the report says something.
    var subtypes: [String] {
        switch self {
        case .traffic: return ["Stopped", "Slow", "Heavy"]
        case .crash: return ["Blocking a lane", "On the shoulder"]
        case .hazard: return ["On the road", "On the shoulder", "Weather"]
        case .closure: return ["All lanes", "One lane"]
        case .camera: return ["Fixed", "Mobile"]
        case .police: return ["Visible", "Hidden"]
        }
    }

    var defaultSubtype: String { subtypes[0] }

    /// Police reports are the one type a region can switch off: reporting police is not
    /// welcome everywhere, and a self-hosted build should not decide that for its user.
    /// There is no region table in this build, so the switch is the whole gate.
    static func available(policeReports: Bool) -> [ReportKind] {
        allCases.filter { $0 != .police || policeReports }
    }
}
