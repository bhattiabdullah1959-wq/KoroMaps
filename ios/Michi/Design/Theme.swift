import SwiftUI

/// Design tokens, ported one for one from `client/src/styles/tokens.css`.
///
/// Components never use a raw hex value: they ask for a role here. The palette is
/// dark-only on purpose — this app is read at a glance, at night, from a windscreen.
enum Theme {

    // MARK: Colour

    static let bg = Color(hex: 0x0B0E0F)
    static let surface = Color(hex: 0x121719)
    static let surface2 = Color(hex: 0x1A2124)
    static let surface3 = Color(hex: 0x232C30)
    static let border = Color(hex: 0x2A3438)
    static let borderInput = Color(hex: 0x5E7076)
    static let text = Color(hex: 0xEDF3F2)
    static let textMuted = Color(hex: 0xA3B2B0)
    static let textFaint = Color(hex: 0x7A8B89)
    static let accent = Color(hex: 0xFFD24A)
    static let onAccent = Color(hex: 0x0B0E0F)
    static let route = Color(hex: 0x6FD3FF)
    static let danger = Color(hex: 0xFF6152)
    static let dangerInk = Color(hex: 0x1A0705)
    static let warning = Color(hex: 0xFFB020)
    static let success = Color(hex: 0x5FD08A)
    static let signRed = Color(hex: 0xD42A1E)
    static let signWhite = Color(hex: 0xFFFFFF)

    // Map terrain, same asphalt family as `--bg` so the map and the chrome read as
    // one material. Not UI tokens.
    static let mapGround = Color(hex: 0x0B0E0F)
    static let mapRoad = Color(hex: 0x2B373C)
    static let mapRoadMajor = Color(hex: 0x414F56)

    // MARK: Spacing — 4 pt base

    static let s1: CGFloat = 4
    static let s2: CGFloat = 8
    static let s3: CGFloat = 12
    static let s4: CGFloat = 16
    static let s5: CGFloat = 20
    static let s6: CGFloat = 24
    static let s8: CGFloat = 32
    static let s10: CGFloat = 40
    static let s14: CGFloat = 56

    // MARK: Radius

    static let rXS: CGFloat = 2
    static let rSM: CGFloat = 6
    static let rMD: CGFloat = 10
    static let rSheet: CGFloat = 16
    static let rPill: CGFloat = 999

    // MARK: Targets

    /// Nothing tappable is smaller than this. A thumb in a moving car is worse
    /// than a thumb on a sofa.
    static let target: CGFloat = 48
    static let targetReport: CGFloat = 88

    // MARK: Motion

    /// No motion while the vehicle is moving. Guidance states change instantly;
    /// only non-driving surfaces animate.
    static let fast = 0.09
    static let base = 0.14
}

extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255.0,
            green: Double((hex >> 8) & 0xFF) / 255.0,
            blue: Double(hex & 0xFF) / 255.0,
            opacity: 1
        )
    }
}

/// Type scale. Barlow Semi Condensed carries anything read at speed; IBM Plex Sans
/// carries everything else. Both are bundled (OFL) — see `Fonts/`.
enum Typography {

    static func display(_ size: CGFloat, weight: Font.Weight = .semibold) -> Font {
        // Only Medium and SemiBold are bundled: a condensed bold is too heavy for
        // the turn line at 30 pt and we do not ship a weight we do not use.
        let name = weight == .medium ? "BarlowSemiCondensed-Medium" : "BarlowSemiCondensed-SemiBold"
        return .custom(name, fixedSize: size)
    }

    static func sans(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        let name: String
        switch weight {
        case .medium: name = "IBMPlexSans-Medium"
        case .semibold, .bold: name = "IBMPlexSans-SemiBold"
        default: name = "IBMPlexSans-Regular"
        }
        return .custom(name, fixedSize: size)
    }

    /// 56/56 — the speed reading and the distance-to-turn. Never shrinks.
    static let display = Typography.display(56, weight: .semibold)
    /// 30/32 — the turn instruction.
    static let turn = Typography.display(30)
    static let title = Typography.sans(22, weight: .semibold)
    static let body = Typography.sans(16)
    static let label = Typography.sans(14, weight: .medium)
    static let caption = Typography.sans(13)
    /// 11 pt uppercase, tracked. Used only for field labels, never for anything a
    /// driver has to read while moving.
    static let micro = Typography.sans(11, weight: .semibold)
}
