import SwiftUI

/// Two states, no tabs: planning on the map, or driving. A navigation app that keeps
/// its map inside a tab bar is a map app with a trip feature.
struct RootView: View {

    @EnvironmentObject private var navigation: NavigationSession
    @EnvironmentObject private var location: LocationService
    @EnvironmentObject private var settings: SettingsStore

    var body: some View {
        Group {
            if navigation.route != nil {
                NavigationScreen()
            } else {
                MapScreen()
            }
        }
        .background(Theme.bg)
        .onAppear {
            // Every fix goes to the session; the session decides whether a trip is
            // running. One wiring point, so there is no chance of two handlers
            // disagreeing about where the car is.
            location.onFix = { fix in
                navigation.handle(fix: fix)
            }
            navigation.voiceEnabled = settings.settings.voiceEnabled
            if location.hasPermission { location.startUpdates() }
        }
        .onChange(of: settings.settings.voiceEnabled) { enabled in
            navigation.voiceEnabled = enabled
        }
    }
}
