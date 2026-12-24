import Foundation

/// Tracks on disk: the recording in progress and every finished track.
///
/// Lives in `Application Support/Michi/tracks/`, next to settings and packs, so a re-sign
/// keeps the recordings. A finished track is written twice: in `tracks.json` (the index the
/// list reads) and as a GPX file beside it (the copy that goes to Files on export). The
/// recording in progress is `active.json`, rewritten while it records so a crash or a flat
/// battery loses only the last few seconds.
struct TrackStore {

    let directory: URL
    let exportsDirectory: URL

    /// Defaults are the app's real folders; a test passes its own temporary ones.
    init(directory: URL = AppPaths.tracks, exportsDirectory: URL = AppPaths.exports) {
        self.directory = directory
        self.exportsDirectory = exportsDirectory
    }

    var activeURL: URL { directory.appendingPathComponent("active.json") }
    var indexURL: URL { directory.appendingPathComponent("tracks.json") }

    func gpxURL(for id: UUID) -> URL {
        directory.appendingPathComponent("\(id.uuidString).gpx")
    }

    // MARK: Active recording

    /// The recording in progress, if a previous run left one on disk.
    func loadActive() -> Track? {
        guard let data = try? Data(contentsOf: activeURL) else { return nil }
        return try? JSONDecoder().decode(Track.self, from: data)
    }

    /// Writes the recording in progress; nil removes it (finished, discarded or refused).
    func saveActive(_ track: Track?) throws {
        guard let track else {
            if FileManager.default.fileExists(atPath: activeURL.path) {
                try FileManager.default.removeItem(at: activeURL)
            }
            return
        }
        try ensureDirectory()
        try JSONEncoder().encode(track).write(to: activeURL, options: .atomic)
    }

    // MARK: Finished tracks

    /// Finished tracks, newest first.
    ///
    /// A missing index is a fresh install and an empty list. A file that exists but cannot
    /// be read is moved aside first, the same rule as the report outbox: an unreadable
    /// index must not become the empty list the next save writes over.
    func loadTracks() -> [Track] {
        guard FileManager.default.fileExists(atPath: indexURL.path) else { return [] }
        do {
            let data = try Data(contentsOf: indexURL)
            let decoded = try JSONDecoder().decode([Track].self, from: data)
            return Self.sorted(decoded)
        } catch {
            let keptAt = directory.appendingPathComponent(
                "tracks.unreadable-\(Int(Date().timeIntervalSince1970)).json"
            )
            try? FileManager.default.moveItem(at: indexURL, to: keptAt)
            return []
        }
    }

    /// Saves (or replaces) a finished track: the index entry and its GPX file.
    func save(_ track: Track) throws {
        guard !track.points.isEmpty else { throw TrackStoreError.empty }
        try ensureDirectory()
        var all = loadTracks()
        all.removeAll { $0.id == track.id }
        all.append(track)
        try JSONEncoder().encode(Self.sorted(all)).write(to: indexURL, options: .atomic)
        try writeGpx(track)
    }

    /// Renames a saved track and rewrites its GPX so the file carries the new name too.
    func rename(id: UUID, to name: String) throws {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        var all = loadTracks()
        guard let index = all.firstIndex(where: { $0.id == id }) else { return }
        all[index].name = trimmed
        try ensureDirectory()
        try JSONEncoder().encode(all).write(to: indexURL, options: .atomic)
        try writeGpx(all[index])
    }

    /// Removes a track from the index and deletes its GPX file.
    func delete(id: UUID) throws {
        var all = loadTracks()
        all.removeAll { $0.id == id }
        try ensureDirectory()
        try JSONEncoder().encode(all).write(to: indexURL, options: .atomic)
        let gpx = gpxURL(for: id)
        if FileManager.default.fileExists(atPath: gpx.path) {
            try FileManager.default.removeItem(at: gpx)
        }
    }

    /// Copies the track into the Files-facing export folder as `<name>.gpx` and returns
    /// the new file. Exporting the same name again replaces that file.
    @discardableResult
    func export(_ track: Track) throws -> URL {
        guard !track.points.isEmpty else { throw TrackStoreError.empty }
        try FileManager.default.createDirectory(at: exportsDirectory, withIntermediateDirectories: true)
        let stem = GpxWriter.fileStem(for: track.name)
        let url = exportsDirectory.appendingPathComponent("\(stem).gpx")
        try Data(GpxWriter.document(for: track).utf8).write(to: url, options: .atomic)
        return url
    }

    private func writeGpx(_ track: Track) throws {
        try Data(GpxWriter.document(for: track).utf8).write(to: gpxURL(for: track.id), options: .atomic)
    }

    private func ensureDirectory() throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    private static func sorted(_ tracks: [Track]) -> [Track] {
        tracks.sorted { left, right in
            if left.startedAt != right.startedAt { return left.startedAt > right.startedAt }
            return left.id.uuidString > right.id.uuidString
        }
    }
}

/// Why a track could not be saved or exported.
enum TrackStoreError: LocalizedError, Equatable {
    case empty

    var errorDescription: String? {
        switch self {
        case .empty:
            return "The track has no GPS points, so there is nothing to save."
        }
    }
}
