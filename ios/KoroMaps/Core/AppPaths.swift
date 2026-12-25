import Foundation

/// Where Koro Maps keeps everything it owns.
///
/// Nothing user-generated lives in the app bundle: a bundle is replaced wholesale on
/// every install, the container is not. Region packs and settings in Application
/// Support survive a weekly re-sign and an update install; only deleting the app
/// removes them, which is why Packs can be exported to Files.
enum AppPaths {

    /// Application Support/Michi — backed up by iCloud/iTunes by default. Packs are
    /// re-downloadable, so they are excluded from backup to keep the backup small.
    static var root: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        // Kept as "Michi": it is where the app already keeps packs and places on phones
        // that installed the app before the rename, and nobody sees this folder.
        return base.appendingPathComponent("Michi", isDirectory: true)
    }

    static var packs: URL { root.appendingPathComponent("packs", isDirectory: true) }
    static var settings: URL { root.appendingPathComponent("settings.json") }
    /// Places the driver has planned trips to, for Lucky Dip. Local only; never synced.
    static var visits: URL { root.appendingPathComponent("visits.json") }
    static var diagnostics: URL { root.appendingPathComponent("diagnostics.log") }
    /// Reports taken on this phone and not yet sent. Same reasoning as settings: it has to
    /// survive a re-sign, and there is no server to hold it instead.
    static var reports: URL { root.appendingPathComponent("reports.json") }
    /// Valhalla writes the config it is handed here; kept out of the packs tree so a
    /// pack delete can never take the engine's config with it.
    static var engine: URL { root.appendingPathComponent("engine", isDirectory: true) }

    /// Recorded GPS tracks: the recording in progress (`active.json`) and one GPX file
    /// per finished track. Kept with settings and packs so a re-sign keeps the
    /// recordings; they are user data, so unlike packs they stay in the backup.
    static var tracks: URL { root.appendingPathComponent("tracks", isDirectory: true) }

    /// Files-app visible export folder (inside the app's Documents).
    static var exports: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Koro Maps Export", isDirectory: true)
    }

    static func ensure() throws {
        for url in [root, packs, engine, exports, tracks] {
            try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        }
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var packsURL = packs
        try? packsURL.setResourceValues(values)
    }
}
