import SwiftUI

@main
struct MichiApp: App {

    @StateObject private var packs = PackStore()
    @StateObject private var settings = SettingsStore()
    @StateObject private var location = LocationService()
    @StateObject private var navigation = NavigationSession()

    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(packs)
                .environmentObject(settings)
                .environmentObject(location)
                .environmentObject(navigation)
                .preferredColorScheme(.dark)
        }
        .onChange(of: scenePhase) { phase in
            // The diagnostics log is how the locked-screen test is proven: it records
            // the moment the app went to the background and what still arrived after.
            switch phase {
            case .background:
                Diagnostics.shared.enteredBackground()
            case .active:
                Diagnostics.shared.enteredForeground()
            default:
                break
            }
        }
    }
}
