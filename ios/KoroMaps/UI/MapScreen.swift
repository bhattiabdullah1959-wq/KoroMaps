import CoreLocation
import SwiftUI
import UIKit

/// The screen the app opens on: the map, and nothing that is not needed to leave.
///
/// Search, a long-press on the map and Home/Work all end in the same route preview.
/// Search reads the pack's own place index, so the list is exactly what this phone can
/// route to offline; a pack without one says so rather than offering a field that
/// cannot answer.
struct MapScreen: View {

    @EnvironmentObject private var packs: PackStore
    @EnvironmentObject private var settings: SettingsStore
    @EnvironmentObject private var location: LocationService
    @EnvironmentObject private var navigation: NavigationSession

    @State private var destination: Destination?
    @State private var showSettings = false
    @State private var showPacks = false
    @State private var routeError: String?
    @State private var centre: MapView.CentreRequest?
    @State private var showSearch = false
    @State private var showReport = false

    struct Destination: Identifiable {
        let id = UUID()
        let coordinate: CLLocationCoordinate2D
        /// Set when search chose it, so the preview names the place, not the pin.
        var name: String?
    }

    private var activePack: InstalledPack? {
        settings.activePack(in: packs.packs)
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            MapView(
                styleURL: activePack.flatMap { PackStyle.styleURL(for: $0) } ?? PackStyle.fallbackStyleURL(),
                route: navigation.route,
                isNavigating: false,
                centre: centre,
                onLongPress: { coordinate in
                    destination = Destination(coordinate: coordinate)
                }
            )
            .ignoresSafeArea()

            VStack(spacing: 0) {
                topBar
                Spacer(minLength: 0)
                notices
                bottomBar
            }
            .padding(.horizontal, Theme.s4)
            .padding(.top, Theme.s2)
            .padding(.bottom, Theme.s3)
        }
        .background(Theme.bg)
        .sheet(item: $destination) { destination in
            RoutePreviewSheet(
                destination: destination.coordinate,
                title: destination.name ?? savedName(for: destination.coordinate)
            )
            .presentationDetents([.medium, .large])
            .presentationBackground(Theme.surface)
        }
        .sheet(isPresented: $showSettings) {
            SettingsScreen()
                .presentationBackground(Theme.bg)
        }
        .sheet(isPresented: $showPacks) {
            PacksScreen()
                .presentationBackground(Theme.bg)
        }
        .sheet(isPresented: $showSearch) {
            SearchScreen { place in
                destination = Destination(coordinate: place.coordinate, name: place.name)
            }
            .presentationDetents([.large])
            .presentationBackground(Theme.bg)
        }
        .sheet(isPresented: $showReport) {
            ReportSheet()
                .presentationDetents([.medium, .large])
                .presentationBackground(Theme.bg)
        }
        .task { location.requestPermission() }
        // A "No location yet" notice is true only until the first fix arrives.
        .onChange(of: location.location?.timestamp) { _ in
            if location.location != nil { routeError = nil }
        }
    }

    // MARK: Top

    private var topBar: some View {
        HStack(spacing: Theme.s2) {
            HStack(spacing: Theme.s2) {
                Image(systemName: "map")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Theme.textMuted)
                Text(activePack?.manifest.name ?? "No region pack")
                    .font(Typography.label)
                    .foregroundStyle(activePack == nil ? Theme.textFaint : Theme.text)
                    .lineLimit(1)
            }
            .padding(.horizontal, Theme.s3)
            .frame(minHeight: Theme.target)
            .background(Theme.surface)
            .overlay(Capsule().strokeBorder(Theme.border, lineWidth: 1))
            .clipShape(Capsule())
            .onTapGesture { showPacks = true }
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel("Region pack, \(activePack?.manifest.name ?? "none")")

            Spacer(minLength: 0)

            Button {
                showSearch = true
            } label: {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 17, weight: .medium))
                    .foregroundStyle(Theme.text)
                    .frame(width: Theme.target, height: Theme.target)
                    .background(Theme.surface)
                    .overlay(Circle().strokeBorder(Theme.border, lineWidth: 1))
                    .clipShape(Circle())
            }
            .accessibilityLabel("Search")

            Button {
                showSettings = true
            } label: {
                Image(systemName: "gearshape")
                    .font(.system(size: 17, weight: .medium))
                    .foregroundStyle(Theme.text)
                    .frame(width: Theme.target, height: Theme.target)
                    .background(Theme.surface)
                    .overlay(Circle().strokeBorder(Theme.border, lineWidth: 1))
                    .clipShape(Circle())
            }
            .accessibilityLabel("Settings")
        }
    }

    // MARK: Notices

    @ViewBuilder
    private var notices: some View {
        VStack(spacing: Theme.s2) {
            if location.isDenied {
                Notice(
                    level: .danger,
                    title: "Location is off",
                    message: "Koro Maps cannot guide you without location. Turn it on for Koro Maps in iOS Settings, then come back.",
                    actionTitle: "Open settings",
                    action: { openSystemSettings() }
                )
            } else if !location.hasPermission {
                Notice(
                    level: .warning,
                    title: "Allow location",
                    message: "Koro Maps needs your location while a trip is active, including with the screen locked.",
                    actionTitle: "Allow",
                    action: { location.requestPermission() }
                )
            }

            if packs.packs.isEmpty {
                Notice(
                    level: .warning,
                    title: "No region pack",
                    message: "Routing and the basemap come from a pack on this phone. Import one to start planning trips offline.",
                    actionTitle: "Import",
                    action: { showPacks = true }
                )
            }

            if let routeError {
                // Everything that sets this needed a fix and did not have one: saving
                // Home or Work, and centring the map.
                Notice(level: .warning, title: "No location yet", message: routeError)
            }
        }
        .padding(.bottom, Theme.s3)
    }

    // MARK: Bottom

    private var bottomBar: some View {
        VStack(spacing: Theme.s2) {
            // The report action has its own row: the shortcut chips already fill theirs at
            // 390 pt, and "Set Home"/"Set Work" are the longest labels in the app.
            HStack {
                Spacer(minLength: 0)
                Button {
                    showReport = true
                } label: {
                    HStack(spacing: Theme.s2) {
                        Image(systemName: "exclamationmark.bubble.fill")
                            .font(.system(size: 15, weight: .semibold))
                            .accessibilityHidden(true)
                        Text("Report").font(Typography.label)
                    }
                    .foregroundStyle(Theme.onAccent)
                    .padding(.horizontal, Theme.s4)
                    .frame(minHeight: Theme.target)
                    .background(Theme.accent)
                    .clipShape(Capsule())
                }
                .accessibilityLabel("Report an incident")
            }

            HStack(spacing: Theme.s2) {
                savedChip(title: "Home", place: settings.settings.home, symbol: "house")
                savedChip(title: "Work", place: settings.settings.work, symbol: "briefcase")
                Spacer(minLength: 0)
                Button {
                    centreOnMe()
                } label: {
                    Image(systemName: "location.fill")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .frame(width: Theme.target, height: Theme.target)
                        .background(Theme.accent)
                        .clipShape(Circle())
                }
                .accessibilityLabel("Centre on me")
            }

            if settings.settings.home == nil || settings.settings.work == nil {
                Text("Search or long-press the map to choose a destination, and save one as Home or Work.")
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(Theme.s3)
                    .background(Theme.surface.opacity(0.92))
                    .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
            }
        }
    }

    @ViewBuilder
    private func savedChip(title: String, place: SavedPlace?, symbol: String) -> some View {
        if let place {
            Chip(title: place.name, systemImage: symbol) {
                destination = Destination(coordinate: place.coordinate)
            }
        } else {
            Chip(title: "Set \(title)", systemImage: "plus") {
                if let here = location.location?.coordinate {
                    let saved = SavedPlace(
                        id: title.lowercased(),
                        name: title,
                        latitude: here.latitude,
                        longitude: here.longitude
                    )
                    if title == "Home" { settings.settings.home = saved } else { settings.settings.work = saved }
                    routeError = nil
                } else {
                    routeError = "Koro Maps does not have a fix yet, so it cannot save \(title) here. Move somewhere with a view of the sky and try again."
                }
            }
        }
    }

    /// The button beside the map. It moves the camera, and says so when there is no fix
    /// to move it to: a button that silently does nothing is worse than one that
    /// explains itself.
    private func centreOnMe() {
        location.startUpdates()
        guard let fix = location.location?.coordinate else {
            routeError = "Koro Maps does not have a fix yet, so there is nowhere to centre on. Move somewhere with a view of the sky and try again."
            return
        }
        routeError = nil
        centre = MapView.CentreRequest(id: (centre?.id ?? 0) + 1, coordinate: fix)
    }

    private func savedName(for coordinate: CLLocationCoordinate2D) -> String? {
        let candidates = [settings.settings.home, settings.settings.work].compactMap { $0 }
        return candidates.first {
            CLLocation(latitude: $0.latitude, longitude: $0.longitude)
                .distance(from: CLLocation(latitude: coordinate.latitude, longitude: coordinate.longitude)) < 40
        }?.name
    }

    private func openSystemSettings() {
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }
}
