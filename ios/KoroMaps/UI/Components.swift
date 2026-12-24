import SwiftUI

/// The one button. Three roles, one shape, 48 pt minimum.
struct KoroMapsButtonStyle: ButtonStyle {
    enum Role { case primary, secondary, danger, ghost }

    var role: Role = .primary
    var large = false
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Typography.sans(large ? 16 : 14, weight: .semibold))
            .foregroundStyle(foreground)
            .frame(maxWidth: .infinity, minHeight: large ? Theme.s14 : Theme.target)
            .background(background(pressed: configuration.isPressed))
            .overlay(
                RoundedRectangle(cornerRadius: Theme.rSM)
                    .strokeBorder(role == .secondary ? Theme.border : .clear, lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
            .opacity(isEnabled ? 1 : 0.5)
    }

    private var foreground: Color {
        switch role {
        case .primary: return Theme.onAccent
        case .secondary, .ghost: return Theme.text
        case .danger: return Theme.dangerInk
        }
    }

    private func background(pressed: Bool) -> Color {
        switch role {
        case .primary: return pressed ? Color(hex: 0xE6BC3F) : Theme.accent
        case .secondary: return pressed ? Theme.surface3 : Theme.surface2
        case .danger: return pressed ? Color(hex: 0xE0503F) : Theme.danger
        case .ghost: return .clear
        }
    }
}

/// A message that explains a real condition: no permission, no pack, no route.
///
/// One accent bar, a title that states the situation, a sentence that says what to
/// do. Never a dismiss-only banner with no consequence.
struct Notice: View {
    enum Level {
        case info, warning, danger, success

        var colour: Color {
            switch self {
            case .info: return Theme.textFaint
            case .warning: return Theme.warning
            case .danger: return Theme.danger
            case .success: return Theme.success
            }
        }
    }

    let level: Level
    let title: String
    let message: String
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        HStack(alignment: .top, spacing: Theme.s3) {
            Rectangle()
                .fill(level.colour)
                .frame(width: 3)
                .clipShape(Capsule())

            VStack(alignment: .leading, spacing: Theme.s1) {
                Text(title)
                    .font(Typography.sans(15, weight: .semibold))
                    .foregroundStyle(Theme.text)
                Text(message)
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Spacer(minLength: Theme.s2)

            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(KoroMapsButtonStyle(role: .secondary))
                    .fixedSize()
            }
        }
        .padding(Theme.s3)
        .background(Theme.surface)
        .overlay(
            RoundedRectangle(cornerRadius: Theme.rMD).strokeBorder(Theme.border, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
    }
}

/// A saved place or a shortcut. 48 pt tall, one line, no decorative icon.
struct Chip: View {
    let title: String
    var systemImage: String?
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: Theme.s2) {
                if let systemImage {
                    // Decoration: the title already names the action, and a symbol
                    // announced on its own turns one button into two stops.
                    Image(systemName: systemImage)
                        .font(.system(size: 14, weight: .semibold))
                        .accessibilityHidden(true)
                }
                Text(title).font(Typography.label)
            }
            .foregroundStyle(Theme.text)
            .padding(.horizontal, Theme.s4)
            .frame(minHeight: Theme.target)
            .background(Theme.surface)
            .overlay(Capsule().strokeBorder(Theme.border, lineWidth: 1))
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }
}

/// The speed reading, drawn as a road sign rather than a gauge: white face, red ring,
/// and red face when over the limit. Recognisable from a glance because it is the
/// object every Australian driver already reads.
struct SpeedDisc: View {
    let kph: Int
    var limit: Int?

    private var over: Bool {
        guard let limit, limit > 0 else { return false }
        return kph > limit
    }

    var body: some View {
        ZStack {
            Circle()
                .fill(over ? Theme.signRed : Theme.signWhite)
                .overlay(Circle().strokeBorder(Theme.signRed, lineWidth: over ? 0 : 5))
            VStack(spacing: -4) {
                Text("\(kph)")
                    .font(Typography.display(30))
                    .foregroundStyle(over ? Theme.signWhite : Theme.bg)
                Text("km/h")
                    .font(Typography.sans(10, weight: .semibold))
                    .foregroundStyle(over ? Theme.signWhite : Theme.bg)
            }
        }
        .frame(width: 76, height: 76)
        .accessibilityLabel("Speed \(kph) kilometres per hour")
    }
}

/// A section heading. It is a heading to VoiceOver as well as to the eye, so the
/// rotor can jump between the sections of a settings screen.
struct FieldLabel: View {
    let text: String

    var body: some View {
        Text(text.uppercased())
            .font(Typography.micro)
            .tracking(0.6)
            .foregroundStyle(Theme.textFaint)
            .accessibilityAddTraits(.isHeader)
    }
}
