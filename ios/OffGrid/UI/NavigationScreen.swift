import SwiftUI

/// Driving mode. Everything here is sized to be read in a glance and hit with a thumb:
/// one instruction at a time, the next turn underneath it, the speed on a sign.
///
/// No animation runs while the vehicle is moving. State changes are instant.
struct NavigationScreen: View {

    @EnvironmentObject private var navigation: NavigationSession
    @EnvironmentObject private var location: LocationService
    @EnvironmentObject private var settings: SettingsStore
    @EnvironmentObject private var packs: PackStore

    @State private var showReport = false

    private var activePack: InstalledPack? { settings.activePack(in: packs.packs) }

    var body: some View {
        ZStack(alignment: .top) {
            MapView(
                // The pack's own basemap, the same one the map screen shows. Resolved
                // once per pack by `PackStyle`, so this is a lookup, not disk work.
                styleURL: activePack.flatMap { PackStyle.styleURL(for: $0) } ?? PackStyle.fallbackStyleURL(),
                route: navigation.route,
                isNavigating: true,
                centre: nil,
                onLongPress: { _ in }
            )
            .ignoresSafeArea()

            VStack(spacing: Theme.s3) {
                guidanceCard
                Spacer(minLength: 0)
                // The report button sits above the bottom bar rather than inside it: at
                // 390 pt the speed sign, the arrival card and End already fill that row,
                // and a fourth control would shrink all three.
                HStack {
                    Spacer(minLength: 0)
                    Button {
                        showReport = true
                    } label: {
                        VStack(spacing: 2) {
                            Image(systemName: "exclamationmark.bubble.fill")
                                .font(.system(size: 18, weight: .semibold))
                                .accessibilityHidden(true)
                            Text("Report")
                                .font(Typography.sans(11, weight: .semibold))
                        }
                        .foregroundStyle(Theme.onAccent)
                        .frame(width: Theme.s14, height: Theme.s14)
                        .background(Theme.accent)
                        .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
                    }
                    .accessibilityLabel("Report an incident")
                }
                bottomBar
            }
            .padding(.horizontal, Theme.s4)
            .padding(.top, Theme.s2)
            .padding(.bottom, Theme.s4)
        }
        .background(Theme.bg)
        .preferredColorScheme(.dark)
        .statusBarHidden(false)
        .sheet(isPresented: $showReport) {
            ReportSheet()
                .presentationDetents([.medium, .large])
                .presentationBackground(Theme.bg)
        }
    }

    // MARK: Card

    /// The turn card, or the reason there is no longer a turn to show. One or the
    /// other, never both: a failed reroute and the instruction it replaced cannot both
    /// be true, and the driver gets one thing to read.
    @ViewBuilder
    private var guidanceCard: some View {
        if let failure = navigation.failure {
            failureCard(failure)
        } else {
            instructionCard
        }
    }

    private func failureCard(_ failure: NavigationSession.Failure) -> some View {
        HStack(alignment: .top, spacing: Theme.s3) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: 26, weight: .semibold))
                .foregroundStyle(Theme.dangerInk)
                .frame(width: 56, height: 56)
                .background(Theme.danger)
                .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
                // The title says the same thing in words; a symbol name read aloud is
                // noise in the middle of a warning.
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: Theme.s2) {
                Text(failure.canRetry ? "Rerouting failed" : "No engine to reroute")
                    .font(Typography.turn)
                    .foregroundStyle(Theme.text)
                    .accessibilityAddTraits(.isHeader)
                Text(failure.reason)
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    .fixedSize(horizontal: false, vertical: true)
                if failure.canRetry {
                    Chip(title: "Try again", systemImage: "arrow.clockwise") {
                        navigation.retry()
                    }
                    .accessibilityHint("Tries the reroute again from your current position.")
                }
            }
            Spacer(minLength: 0)
        }
        .padding(Theme.s3)
        .background(Theme.surface)
        .overlay(
            RoundedRectangle(cornerRadius: Theme.rMD).strokeBorder(Theme.danger, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
        // A container, not one merged element: combining children would fold the chip
        // into the card's label and leave the driver with no focusable control.
        .accessibilityElement(children: .contain)
    }

    private var instructionCard: some View {
        HStack(alignment: .top, spacing: Theme.s3) {
            Image(systemName: currentSymbol)
                .font(.system(size: 30, weight: .semibold))
                .foregroundStyle(Theme.onAccent)
                .frame(width: 56, height: 56)
                .background(Theme.accent)
                .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
                // The instruction underneath already names the turn; the symbol is
                // the same thing drawn, not a separate thing to hear.
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 0) {
                if case .arrived = navigation.status {
                    Text("Arrived")
                        .font(Typography.turn)
                        .foregroundStyle(Theme.text)
                    Text("You are at the destination.")
                        .font(Typography.caption)
                        .foregroundStyle(Theme.textMuted)
                } else {
                    Text(distanceText)
                        .font(Typography.display(34))
                        .foregroundStyle(Theme.text)
                    Text(navigation.step?.instruction ?? "Continue to your destination")
                        .font(Typography.turn)
                        .foregroundStyle(Theme.text)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                    if let next = navigation.nextStep {
                        Text("Then \(Self.thenClause(next.instruction))")
                            .font(Typography.caption)
                            .foregroundStyle(Theme.textMuted)
                            .lineLimit(1)
                    }
                }
            }
            // One stop for one turn: "320 metres" on its own is a number with nothing
            // to act on, and the instruction is the other half of the same fact.
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(spokenTurn)
            // Deliberately not `.updatesFrequently`: this label changes on every fix,
            // and the trait makes VoiceOver re-read a focused element as it changes —
            // a full sentence restarting every second. Approach announcements come
            // from the voice guide at 400 m and 120 m instead.
            Spacer(minLength: 0)
        }
        .padding(Theme.s3)
        .background(Theme.surface)
        .overlay(
            RoundedRectangle(cornerRadius: Theme.rMD).strokeBorder(Theme.border, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
    }

    private var currentSymbol: String {
        if case .arrived = navigation.status { return "flag.checkered" }
        return navigation.step?.kind.symbol ?? "arrow.up"
    }

    private var distanceText: String {
        if case .rerouting = navigation.status { return "Rerouting" }
        let metres = navigation.distanceToManeuver
        if metres < 30 { return "Now" }
        return Format.distance(metres)
    }

    /// What the turn card says when it is read out: distance and instruction in one
    /// sentence, then the turn after it.
    private var spokenTurn: String {
        if case .arrived = navigation.status {
            return "Arrived. You are at the destination."
        }
        let instruction = Self.sentence(navigation.step?.instruction ?? "Continue to your destination")
        if case .rerouting = navigation.status {
            return "Rerouting. \(instruction)"
        }

        let metres = navigation.distanceToManeuver
        let lead = metres < 30 ? "Now" : Format.spokenDistance(metres)
        var text = "\(lead), \(instruction)"
        if let next = navigation.nextStep {
            text += " Then \(Self.thenClause(next.instruction))"
        }
        return text
    }

    /// One full stop, not two: the engine's instructions already end in one.
    private static func sentence(_ text: String) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.hasSuffix(".") ? trimmed : trimmed + "."
    }

    /// The next instruction after "Then": only its first letter is lowered, so the
    /// street names inside it keep their capitals ("Then turn right onto Collins Street.").
    private static func thenClause(_ text: String) -> String {
        let full = sentence(text)
        guard let first = full.first else { return full }
        return first.lowercased() + String(full.dropFirst())
    }

    // MARK: Bottom

    private var bottomBar: some View {
        HStack(alignment: .bottom, spacing: Theme.s3) {
            SpeedDisc(kph: navigation.speedKPH)

            VStack(alignment: .leading, spacing: 2) {
                let arrival = Date().addingTimeInterval(navigation.remainingTime)
                Text("\(Format.distance(navigation.remainingDistance)) · \(Format.duration(navigation.remainingTime))")
                    .font(Typography.label)
                    .foregroundStyle(Theme.text)
                Text("Arrive \(Format.arrival(arrival))")
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    // The sheet's arrival, spoken the same way: a time, not digits.
                    .accessibilityLabel("Arrive at \(Format.spokenArrival(arrival))")
                if navigation.offRoute, navigation.failure == nil {
                    Text("Off route — finding a way back")
                        .font(Typography.caption)
                        .foregroundStyle(Theme.warning)
                }
            }
            .padding(Theme.s3)
            .background(Theme.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))

            Spacer(minLength: 0)

            Button {
                location.endNavigation()
                navigation.stop()
            } label: {
                Text("End")
                    .font(Typography.sans(15, weight: .semibold))
                    .foregroundStyle(Theme.dangerInk)
                    .frame(minWidth: 72, minHeight: Theme.s14)
                    .background(Theme.danger)
                    .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
            }
            .accessibilityLabel("End trip")
        }
    }
}
