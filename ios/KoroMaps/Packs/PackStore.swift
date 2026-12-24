import Combine
import CoreLocation
import Foundation

/// A region pack as the server builds it.
///
/// The pack is a directory holding Valhalla's tile tarball, an optional PMTiles
/// basemap with the style that points at it, and an optional place index. Nothing in
/// it is iOS-specific: the same directory is what a phone, a laptop or the server
/// consumes.
struct RegionPackManifest: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let builtAt: String
    /// [west, south, east, north]
    let bounds: [Double]
    let tiles: String
    let basemap: String?
    let style: String?
    let places: String?
    /// Hex SHA-256 per file name. Optional so a hand-made pack still imports, but
    /// the importer says plainly when it could not verify.
    let sha256: [String: String]?

    var boundsRegion: CLLocationCoordinate2D? {
        guard bounds.count == 4 else { return nil }
        return CLLocationCoordinate2D(
            latitude: (bounds[1] + bounds[3]) / 2,
            longitude: (bounds[0] + bounds[2]) / 2
        )
    }

    func contains(_ coordinate: CLLocationCoordinate2D) -> Bool {
        guard bounds.count == 4 else { return true }
        return coordinate.longitude >= bounds[0] && coordinate.longitude <= bounds[2]
            && coordinate.latitude >= bounds[1] && coordinate.latitude <= bounds[3]
    }
}

/// A pack on disk, ready to route.
struct InstalledPack: Identifiable, Hashable {
    let manifest: RegionPackManifest
    let directory: URL
    let bytes: Int64
    /// False when a required file is missing or a checksum failed.
    let verified: Bool

    var id: String { manifest.id }
    var tilesURL: URL { directory.appendingPathComponent(manifest.tiles) }
    var basemapURL: URL? { manifest.basemap.map { directory.appendingPathComponent($0) } }
    var styleURL: URL? { manifest.style.map { directory.appendingPathComponent($0) } }
    /// The place index search reads. Optional: a pack without one still routes.
    var placesURL: URL? { manifest.places.map { directory.appendingPathComponent($0) } }
}

enum PackError: LocalizedError {
    case noManifest
    case invalidID(String)
    case missingFile(String)
    case checksumFailed(String)
    case copyFailed(String)

    var errorDescription: String? {
        switch self {
        case .noManifest:
            return "That folder has no pack.json, so Koro Maps does not know what is in it."
        case .invalidID(let id):
            return "The pack id “\(id)” cannot be a folder name."
        case .missingFile(let name):
            return "The pack is missing \(name)."
        case .checksumFailed(let name):
            return "\(name) does not match the checksum in pack.json. The pack was not installed."
        case .copyFailed(let reason):
            return "The pack could not be copied into app storage: \(reason)"
        }
    }
}

extension PackError {

    /// Where the failure happened, which decides what the person can do next.
    enum Action {
        case importing
        case exporting
        case deleting
    }

    /// The sentence the packs screen shows. Whatever the file system said stays in the
    /// diagnostics log, where it is useful and nobody has to hear it read aloud.
    var message: String {
        switch self {
        case .noManifest:
            return "That folder has no pack.json, so Koro Maps cannot tell what is in it. Import the pack folder exactly as it was built."
        case .invalidID(let id):
            return "The pack’s id (“\(id)”) is not a name Koro Maps can use as a folder. Rebuild the pack with an id of lower-case letters, digits and hyphens, like au-vic."
        case .missingFile(let name):
            return "The pack is missing \(name). Import the folder exactly as it was built."
        case .checksumFailed(let name):
            return "\(name) does not match the checksum in pack.json, so Koro Maps did not install it. Build or copy the pack again."
        case .copyFailed:
            return "Koro Maps could not copy the pack into its own storage. Check that this phone has free space, then try again."
        }
    }

    /// Entry point for anything the screen catches, including errors that are not ours.
    static func message(for error: Error, action: Action) -> String {
        if let packError = error as? PackError { return packError.message }
        switch action {
        case .importing:
            return "Koro Maps could not import that folder. Check it is an unpacked pack folder with a pack.json in it, and that this phone has free space."
        case .exporting:
            return "Koro Maps could not export the pack to Files. Check that this phone has free space, then try again."
        case .deleting:
            return "Koro Maps could not delete the pack. Try again, and restart Koro Maps if it keeps failing."
        }
    }
}

/// Region packs on disk: install, verify, list, delete, export.
///
/// Everything lives in `Application Support/Michi/packs/<id>/`, outside the app
/// bundle, so a weekly re-sign or an update install keeps it. Deleting is a
/// deliberate, confirmed action — see `PacksScreen`.
///
/// The pack directory is a parameter with the app's storage as its default, so a test can
/// import into a temporary folder. Only the default gets `AppPaths.ensure()`, which creates
/// the real tree and marks it excluded from backup.
final class PackStore: ObservableObject {

    @Published private(set) var packs: [InstalledPack] = []
    @Published private(set) var lastError: String?

    private let fileManager = FileManager.default
    /// Holds one folder per pack. Injected so a test can import into a throwaway directory
    /// instead of the app's storage; every production path takes the default.
    private let directory: URL
    /// The decoded-index cache an import or delete invalidates. Injected so a test observes
    /// its own instance rather than reaching into the app's singleton.
    private let indexCache: PlaceIndexCache

    init(directory: URL = AppPaths.packs, indexCache: PlaceIndexCache = .shared) {
        self.directory = directory
        self.indexCache = indexCache
        if directory == AppPaths.packs {
            try? AppPaths.ensure()
        } else {
            try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        }
        reload()
    }

    func reload() {
        var found: [InstalledPack] = []
        let dirs = (try? fileManager.contentsOfDirectory(
            at: directory,
            includingPropertiesForKeys: [.isDirectoryKey],
            options: [.skipsHiddenFiles]
        )) ?? []

        for dir in dirs where (try? dir.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true {
            guard
                let data = try? Data(contentsOf: dir.appendingPathComponent("pack.json")),
                let manifest = try? JSONDecoder().decode(RegionPackManifest.self, from: data),
                Self.isSafeID(manifest.id)
            else { continue }

            let required = [manifest.tiles] + [manifest.basemap, manifest.style].compactMap { $0 }
            let present = required.allSatisfy {
                fileManager.fileExists(atPath: dir.appendingPathComponent($0).path)
            }
            found.append(
                InstalledPack(
                    manifest: manifest,
                    directory: dir,
                    bytes: Self.size(of: dir),
                    verified: present
                )
            )
        }
        packs = found.sorted { $0.manifest.name < $1.manifest.name }
    }

    /// Imports a pack folder picked in Files. The folder is copied, never moved:
    /// the user keeps their original as a backup.
    ///
    /// Async so the invalidation is awaited. A fire-and-forget forget could land after a
    /// search had already read the cache, which would answer that search from the index of
    /// the pack this import replaced.
    func importPack(from source: URL) async throws -> InstalledPack {
        let scoped = source.startAccessingSecurityScopedResource()
        defer { if scoped { source.stopAccessingSecurityScopedResource() } }

        let manifestURL = source.appendingPathComponent("pack.json")
        guard let data = try? Data(contentsOf: manifestURL),
              let manifest = try? JSONDecoder().decode(RegionPackManifest.self, from: data)
        else { throw PackError.noManifest }

        // The id becomes a folder name under the packs directory, so it is held to what
        // the builder writes: a slash or a leading dot could place files outside it.
        guard Self.isSafeID(manifest.id) else { throw PackError.invalidID(manifest.id) }

        let required = [manifest.tiles] + [manifest.basemap, manifest.style].compactMap { $0 }
        for name in required where !fileManager.fileExists(atPath: source.appendingPathComponent(name).path) {
            throw PackError.missingFile(name)
        }

        if let checksums = manifest.sha256 {
            for (name, expected) in checksums {
                let url = source.appendingPathComponent(name)
                guard fileManager.fileExists(atPath: url.path) else { throw PackError.missingFile(name) }
                guard try Digest.sha256Hex(of: url) == expected.lowercased() else {
                    throw PackError.checksumFailed(name)
                }
            }
        }

        // Copy beside the installed pack, then swap it in. Removing the old pack before
        // the copy meant a copy that failed half way (a full phone, a folder pulled from
        // Files) left nothing on disk: the pack that worked was gone. The staging and
        // backup folders start with a dot, so `reload()` never lists them as packs.
        let destination = directory.appendingPathComponent(manifest.id, isDirectory: true)
        let token = UUID().uuidString
        let staging = directory.appendingPathComponent(".import-\(manifest.id)-\(token)", isDirectory: true)
        do {
            try fileManager.copyItem(at: source, to: staging)
        } catch {
            try? fileManager.removeItem(at: staging)
            throw PackError.copyFailed(error.localizedDescription)
        }

        let backup = directory.appendingPathComponent(".replace-\(manifest.id)-\(token)", isDirectory: true)
        let hadOld = fileManager.fileExists(atPath: destination.path)
        do {
            if hadOld {
                try fileManager.moveItem(at: destination, to: backup)
            }
            try fileManager.moveItem(at: staging, to: destination)
        } catch {
            // A failed replace is not a delete: put the working pack back.
            if hadOld, !fileManager.fileExists(atPath: destination.path),
               fileManager.fileExists(atPath: backup.path) {
                try? fileManager.moveItem(at: backup, to: destination)
            }
            try? fileManager.removeItem(at: staging)
            throw PackError.copyFailed(error.localizedDescription)
        }
        try? fileManager.removeItem(at: backup)

        reload()
        guard let installed = packs.first(where: { $0.id == manifest.id }) else {
            throw PackError.copyFailed("the copy did not appear on disk")
        }
        // Awaited, not spawned: the import is not finished until what we knew about the old
        // contents is gone. The key is size and date, which cannot tell a same-second
        // same-size re-import apart, and a decode already running is discarded too.
        await indexCache.forget(packID: installed.id)
        return installed
    }

    /// Copies the active pack to the Files-visible export folder, so it survives a
    /// full app delete. The only path that can lose packs.
    func export(_ pack: InstalledPack) throws -> URL {
        try Self.copyForExport(from: pack.directory, id: pack.manifest.id)
    }

    /// The same copy on a background task. A pack is hundreds of megabytes, and
    /// copying it on the main actor freezes the packs screen, Export button included,
    /// until the copy ends. `export` itself stays synchronous for callers already off
    /// the main actor and for tests.
    func exportAsync(_ pack: InstalledPack) async throws -> URL {
        let source = pack.directory
        let id = pack.manifest.id
        return try await Task.detached(priority: .userInitiated) {
            try Self.copyForExport(from: source, id: id)
        }.value
    }

    /// The file copy behind both export paths. Static so the background task carries
    /// only the folder to copy, not the store.
    private static func copyForExport(from source: URL, id: String) throws -> URL {
        let fileManager = FileManager.default
        try AppPaths.ensure()
        let destination = AppPaths.exports.appendingPathComponent(id, isDirectory: true)
        if fileManager.fileExists(atPath: destination.path) {
            try fileManager.removeItem(at: destination)
        }
        try fileManager.copyItem(at: source, to: destination)
        return destination
    }

    /// Async for the same reason as `importPack`: nothing may answer a search from a pack
    /// that has just been removed, and the decoded index is tens of megabytes that nothing
    /// else releases.
    func delete(_ pack: InstalledPack) async throws {
        try fileManager.removeItem(at: pack.directory)
        reload()
        await indexCache.forget(packID: pack.id)
    }

    /// Re-hashes every file the manifest lists. Slow on a few hundred MB, so it is a
    /// button, not a launch check.
    func verify(_ pack: InstalledPack) -> Bool {
        guard let checksums = pack.manifest.sha256, !checksums.isEmpty else {
            return pack.verified
        }
        for (name, expected) in checksums {
            let url = pack.directory.appendingPathComponent(name)
            guard let actual = try? Digest.sha256Hex(of: url), actual == expected.lowercased() else {
                return false
            }
        }
        return true
    }

    /// A pack id must be a plain folder name: lower-case letters, digits and hyphens, as
    /// `deploy/pack/build_pack.py` writes it, starting with a letter or digit and with no
    /// slash or leading dot. Such an id can never name anything outside the packs folder.
    static func isSafeID(_ id: String) -> Bool {
        guard let first = id.first, first.isASCII, first.isLetter || first.isNumber else { return false }
        return id.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" || $0 == ".") }
    }

    private static func size(of directory: URL) -> Int64 {
        let keys: [URLResourceKey] = [.isRegularFileKey, .fileSizeKey]
        guard let enumerator = FileManager.default.enumerator(
            at: directory,
            includingPropertiesForKeys: keys,
            options: [.skipsHiddenFiles]
        ) else { return 0 }

        var total: Int64 = 0
        for case let url as URL in enumerator {
            let values = try? url.resourceValues(forKeys: Set(keys))
            if values?.isRegularFile == true {
                total += Int64(values?.fileSize ?? 0)
            }
        }
        return total
    }
}

extension InstalledPack {
    var sizeText: String {
        ByteCountFormatter.string(fromByteCount: bytes, countStyle: .file)
    }
}
