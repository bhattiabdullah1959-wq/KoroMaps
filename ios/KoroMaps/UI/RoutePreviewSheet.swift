import CoreLocation
import SwiftUI

/// Plan before you move: distance, time, arrival, the first few turns, and one button.
///
/// The route is computed on-device from the active pack. When there is no pack, no
/// permission or no engine, the sheet says which of those it is and offers the one
/// action that fixes it — it never shows a spinner that will not resolve.
///
/// The engine comes from `RouterStore`, so planning and driving share one instance per
/// pack instead of mapping the tiles twice.
struct RoutePreviewSheet: View {

    let destination: CLLocationCoordinate2D
    var title: String?

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var packs: PackStore
    @EnvironmentObject private var settings: SettingsStore
    @EnvironmentObject private var location: LocationService
    @EnvironmentObject private var navigation: NavigationSession
    @EnvironmentObject private var routers: RouterStore

    @State private var route: Route?
    @State private var isLoading = true
    @State private var error: String?
    /// True while the sheet is only waiting for a first fix; a fix that arrives then
    /// starts the plan again instead of leaving the driver to close and reopen the sheet.
    @State private var waitingForFix = false

    private var activePack: InstalledPack? { settings.activePack(in: packs.packs) }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.s4) {
            header

            if isLoading {
                HStack(spacing: Theme.s3) {
                    ProgressView().tint(Theme.accent)
                    Text("Routing on this phone…")
                        .font(Typography.body)
                        .foregroundStyle(Theme.textMuted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else if let error {
                Notice(
                    level: .danger,
                    title: "No route",
                    message: error
                )
            } else if let route {
                summary(route)
                steps(route)
                Spacer(minLength: 0)
                Button("Start") {
                    start(route)
                }
                .buttonStyle(KoroMapsButtonStyle(large: true))
            } else {
                Notice(
                    level: .info,
                    title: "Nothing to route",
                    message: "Koro Maps could not build a route to this point."
                )
            }
        }
        .padding(Theme.s4)
        .task { plan() }
        .onChange(of: location.location?.timestamp) { _ in
            guard waitingForFix, location.location != nil else { return }
            waitingForFix = false
            isLoading = true
            error = nil
            plan()
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.s1) {
            FieldLabel(text: "Destination")
            Text(title ?? "Dropped pin")
                .font(Typography.title)
                .foregroundStyle(Theme.text)
            Text(String(format: "%.5f, %.5f", destination.latitude, destination.longitude))
                .font(Typography.caption)
                .foregroundStyle(Theme.textFaint)
        }
    }

    private func summary(_ route: Route) -> some View {
        let arrival = Date().addingTimeInterval(route.durationSeconds)
        return HStack(alignment: .firstTextBaseline, spacing: Theme.s4) {
            VStack(alignment: .leading, spacing: 2) {
                Text(Format.duration(route.durationSeconds))
                    .font(Typography.display(34))
                    .foregroundStyle(Theme.text)
                Text(Format.distance(route.distanceMeters))
                    .font(Typography.label)
                    .foregroundStyle(Theme.textMuted)
            }
            // Time and distance are one fact about the trip, not two stops.
            .accessibilityElement(children: .combine)
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Text("Arrive")
                    .font(Typography.micro)
                    .foregroundStyle(Theme.textFaint)
                Text(Format.arrival(arrival))
                    .font(Typography.display(34))
                    .foregroundStyle(Theme.accent)
            }
            // Spoken as a time, not the "14:32" the display shows.
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Arrive at \(Format.spokenArrival(arrival))")
        }
        .padding(Theme.s4)
        .background(Theme.surface2)
        .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
    }

    private func steps(_ route: Route) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(route.steps.prefix(3).enumerated()), id: \.element.id) { index, step in
                HStack(spacing: Theme.s3) {
                    Image(systemName: step.kind.symbol)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.textMuted)
                        .frame(width: 24)
                        .accessibilityHidden(true)
                    Text(step.instruction)
                        .font(Typography.caption)
                        .foregroundStyle(Theme.text)
                        .lineLimit(2)
                    Spacer(minLength: Theme.s2)
                    Text(step.distanceText)
                        .font(Typography.caption)
                        .foregroundStyle(Theme.textFaint)
                }
                .padding(.vertical, Theme.s2)
                // One stop per step: the turn and how far to it belong together, the
                // same way they do on the driving card.
                .accessibilityElement(children: .combine)
                if index < min(2, route.steps.count - 1) {
                    Divider().overlay(Theme.border)
                }
            }
            if route.steps.count > 3 {
                Text("+ \(route.steps.count - 3) more steps")
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textFaint)
                    .padding(.top, Theme.s1)
            }
        }
    }

    private func start(_ route: Route) {
        guard let pack = activePack else { return }
        // `plan` already built this engine, so the lookup returns at once. It is still
        // a lookup rather than a held reference: a pack deleted between planning and
        // tapping Start fails with a message instead of starting a trip with no engine.
        routers.router(for: pack) { result in
            switch result {
            case .success(let router):
                navigation.configure(router: router, voiceEnabled: settings.settings.voiceEnabled)
                navigation.start(route: route)
                location.beginNavigation()
                dismiss()
            case .failure(let failure):
                error = "The pack's tiles could not be opened. Re-import it in Settings → Region packs."
                Diagnostics.shared.log("Trip: engine unavailable at Start — \(failure.localizedDescription)")
            }
        }
    }

    /// Checks everything that can stop a route before asking the engine, so the sheet
    /// shows a specific reason rather than an empty failure.
    private func plan() {
        waitingForFix = false
        guard let pack = activePack else {
            isLoading = false
            error = "No region pack is active. Import one in Settings → Region packs."
            return
        }
        guard let origin = location.location?.coordinate else {
            isLoading = false
            waitingForFix = true
            error = location.isDenied
                ? "Location is off, so there is no starting point. Turn it on for Koro Maps in iOS Settings."
                : "Koro Maps does not have a location fix yet. Wait for the map to find you."
            return
        }
        guard pack.verified else {
            isLoading = false
            error = "The pack “\(pack.manifest.name)” is missing files. Re-import it."
            return
        }

        // The first build maps the pack's tile extract and takes a moment, so it runs
        // off the main thread; the sheet keeps its spinner until the route arrives.
        routers.router(for: pack) { result in
            switch result {
            case .success(let router):
                router.route(from: origin, to: destination) { outcome in
                    isLoading = false
                    switch outcome {
                    case .success(let route):
                        self.route = route
                    case .failure(let failure):
                        // Read aloud in this sheet: a sentence, not the engine's text.
                        self.error = RouteError.driverMessage(for: failure, context: .planning)
                    }
                }
            case .failure(let failure):
                isLoading = false
                Diagnostics.shared.log("Preview: engine failed — \(failure.localizedDescription)")
                error = RouteError.driverMessage(for: failure, context: .planning)
            }
        }
    }
}
