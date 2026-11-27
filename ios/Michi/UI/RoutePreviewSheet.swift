import CoreLocation
import SwiftUI

/// Plan before you move: distance, time, arrival, the first few turns, and one button.
///
/// The route is computed on-device from the active pack. When there is no pack, no
/// permission or no engine, the sheet says which of those it is and offers the one
/// action that fixes it — it never shows a spinner that will not resolve.
struct RoutePreviewSheet: View {

    let destination: CLLocationCoordinate2D
    var title: String?

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var packs: PackStore
    @EnvironmentObject private var settings: SettingsStore
    @EnvironmentObject private var location: LocationService
    @EnvironmentObject private var navigation: NavigationSession

    @State private var route: Route?
    @State private var isLoading = true
    @State private var error: String?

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
                .buttonStyle(MichiButtonStyle(large: true))
            } else {
                Notice(
                    level: .info,
                    title: "Nothing to route",
                    message: "Michi could not build a route to this point."
                )
            }
        }
        .padding(Theme.s4)
        .task { await plan() }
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
        HStack(alignment: .firstTextBaseline, spacing: Theme.s4) {
            VStack(alignment: .leading, spacing: 2) {
                Text(Format.duration(route.durationSeconds))
                    .font(Typography.display(34))
                    .foregroundStyle(Theme.text)
                Text(Format.distance(route.distanceMeters))
                    .font(Typography.label)
                    .foregroundStyle(Theme.textMuted)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Text("Arrive")
                    .font(Typography.micro)
                    .foregroundStyle(Theme.textFaint)
                Text(Format.arrival(Date().addingTimeInterval(route.durationSeconds)))
                    .font(Typography.display(34))
                    .foregroundStyle(Theme.accent)
            }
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
        let origin = location.location?.coordinate ?? route.shape.first
        guard origin != nil, let pack = activePack else { return }
        guard let router = try? ValhallaRouter(tilesTar: pack.tilesURL) else {
            error = "The pack's tiles could not be opened. Re-import it in Settings → Region packs."
            return
        }
        navigation.configure(router: router, voiceEnabled: settings.settings.voiceEnabled)
        navigation.start(route: route)
        location.beginNavigation()
        dismiss()
    }

    private func plan() async {
        guard let pack = activePack else {
            isLoading = false
            error = "No region pack is active. Import one in Settings → Region packs."
            return
        }
        guard let origin = location.location?.coordinate else {
            isLoading = false
            error = location.isDenied
                ? "Location is off, so there is no starting point. Turn it on for Michi in iOS Settings."
                : "Michi does not have a location fix yet. Wait for the map to find you."
            return
        }
        guard pack.verified else {
            isLoading = false
            error = "The pack “\(pack.manifest.name)” is missing files. Re-import it."
            return
        }

        // Building the engine maps the tile extract, which takes a moment on first use.
        do {
            let router = try ValhallaRouter(tilesTar: pack.tilesURL)
            router.route(from: origin, to: destination) { result in
                isLoading = false
                switch result {
                case .success(let route):
                    self.route = route
                case .failure(let failure):
                    self.error = failure.localizedDescription
                }
            }
        } catch {
            isLoading = false
            self.error = error.localizedDescription
        }
    }
}
