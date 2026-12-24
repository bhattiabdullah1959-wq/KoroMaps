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

    init() {}

    /// Written by hand: the synthesised decoder throws on any missing key, so a file
    /// from an older build or a hand-edited one would reset Home, Work and the active
    /// pack. Every key falls back to its default instead.
    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        activePackID = try container.decodeIfPresent(String.self, forKey: .activePackID)
        home = try container.decodeIfPresent(SavedPlace.self, forKey: .home)
        work = try container.decodeIfPresent(SavedPlace.self, forKey: .work)
        voiceEnabled = try container.decodeIfPresent(Bool.self, forKey: .voiceEnabled) ?? true
        avoidHighways = try container.decodeIfPresent(Bool.self, forKey: .avoidHighways) ?? false
        policeReports = try container.decodeIfPresent(Bool.self, forKey: .policeReports)
    }
}

/// Settings live in `Application Support/OffGrid/settings.json`, next to the packs, so
/// they survive a re-sign for the same reason the packs do.
final class SettingsStore: ObservableObject {

    @Published var settings: AppSettings {
        didSet { save() }
    }

    /// The file this store reads and writes. Injected so a test never touches the
    /// phone's real settings; every production path takes the default.
    private let fileURL: URL

    init(fileURL: URL = AppPaths.settings) {
        self.fileURL = fileURL
        if let data = try? Data(contentsOf: fileURL),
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
        if fileURL == AppPaths.settings {
            try? AppPaths.ensure()
        } else {
            try? FileManager.default.createDirectory(
                at: fileURL.deletingLastPathComponent(),
                withIntermediateDirectories: true
            )
        }
        try? data.write(to: fileURL, options: .atomic)
    }
}
