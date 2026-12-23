import Combine
import CoreLocation
import Foundation

/// A saved place. Coordinates are stored plainly — there is no server, no account
/// and nothing leaves the phone, so there is nothing to encrypt them against.
struct SavedPlace: Codable, Identifiable, Hashable {
    let id: String
    var name: String
    var latitude: Double
    var longitude: Double

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }
}

/// Everything the app remembers between launches.
struct AppSettings: Codable {
    var activePackID: String?
    var home: SavedPlace?
    var work: SavedPlace?
    var voiceEnabled: Bool = true
    var avoidHighways: Bool = false
    /// Optional so a settings file written before the switch existed still decodes: the
    /// synthesised decoder would otherwise throw on the missing key and silently reset
    /// Home and Work. Read it through `?? true`.
    var policeReports: Bool? = nil
}

/// Settings live in `Application Support/Michi/settings.json`, next to the packs, so
/// they survive a re-sign for the same reason the packs do.
final class SettingsStore: ObservableObject {

    @Published var settings: AppSettings {
        didSet { save() }
    }

    init() {
        if let data = try? Data(contentsOf: AppPaths.settings),
           let decoded = try? JSONDecoder().decode(AppSettings.self, from: data) {
            settings = decoded
        } else {
            settings = AppSettings()
        }
    }

    /// The pack the engine routes with. Falls back to the only pack on disk when the
    /// stored choice has been deleted, so deleting a pack cannot leave the app
    /// pointing at nothing.
    func activePack(in packs: [InstalledPack]) -> InstalledPack? {
        if let id = settings.activePackID, let match = packs.first(where: { $0.id == id }) {
            return match
        }
        return packs.first
    }

    func save() {
        guard let data = try? JSONEncoder().encode(settings) else { return }
        try? AppPaths.ensure()
        try? data.write(to: AppPaths.settings, options: .atomic)
    }
}
