import SwiftUI
import UniformTypeIdentifiers

/// Region packs: what is installed, which one routes, and how to remove one without
/// losing it by accident.
///
/// Deleting a pack is the only action in this app that destroys downloaded data, so it
/// is the only action with a confirmation that names the pack, its size, and the fact
/// that it can be re-imported.
/// `@MainActor` for the whole view: the import and delete tasks below are `@Sendable`
/// closures, and a global-actor-isolated type is implicitly Sendable, so they can capture
/// this view — and it keeps their `@State` writes on the main actor.
@MainActor
struct PacksScreen: View {

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var packs: PackStore
    @EnvironmentObject private var settings: SettingsStore
    @EnvironmentObject private var routers: RouterStore

    @State private var isImporting = false
    @State private var pendingDelete: InstalledPack?
    @State private var message: (text: String, level: Notice.Level)?
    /// The pack whose copy to Files is running. The copy is hundreds of megabytes, so
    /// it runs off the main thread and the Export button says "Exporting…" until it ends.
    @State private var exporting: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.s4) {
                    if packs.packs.isEmpty {
                        emptyState
                    } else {
                        ForEach(packs.packs) { pack in
                            row(pack)
                        }
                    }

                    if let message {
                        Notice(level: message.level, title: message.level == .danger ? "Not done" : "Done", message: message.text)
                    }

                    Button("Import a pack folder") { isImporting = true }
                        .buttonStyle(KoroMapsButtonStyle(role: .secondary))

                    Text("Packs live in app storage, not in the app itself, so re-signing or updating Koro Maps keeps them. Export one to Files before deleting the app: that is the only thing that removes them.")
                        .font(Typography.caption)
                        .foregroundStyle(Theme.textFaint)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(Theme.s4)
            }
            .background(Theme.bg)
            .scrollContentBackground(.hidden)
            .navigationTitle("Region packs")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }.foregroundStyle(Theme.accent)
                }
            }
            .fileImporter(isPresented: $isImporting, allowedContentTypes: [.folder]) { result in
                switch result {
                case .success(let url):
                    // The import awaits its cache invalidation, so it cannot be a straight
                    // call from this closure.
                    Task { await importPack(url) }
                case .failure(let error):
                    // Files could not hand over the folder at all, which is not a pack
                    // problem: nothing was read, so there is nothing to verify.
                    Diagnostics.shared.log("Pack: picker failed — \(error.localizedDescription)")
                    message = ("Files did not hand Koro Maps that folder. Try picking it again.", .danger)
                }
            }
            .confirmationDialog(
                "Delete \(pendingDelete?.manifest.name ?? "pack")?",
                isPresented: Binding(
                    get: { pendingDelete != nil },
                    set: { if !$0 { pendingDelete = nil } }
                ),
                titleVisibility: .visible
            ) {
                Button("Delete \(pendingDelete?.sizeText ?? "")", role: .destructive) {
                    if let pack = pendingDelete { Task { await delete(pack) } }
                    pendingDelete = nil
                }
                Button("Keep it", role: .cancel) { pendingDelete = nil }
            } message: {
                Text("This removes the tiles and basemap from this phone. You can import the pack again later; nothing is deleted from your computer.")
            }
        }
        .preferredColorScheme(.dark)
    }

    private var emptyState: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            Text("No packs yet")
                .font(Typography.title)
                .foregroundStyle(Theme.text)
            Text("A pack is a folder with pack.json, the Valhalla tiles, and optionally a basemap and a place index. Import one from Files, or from the folder the build script writes.")
                .font(Typography.caption)
                .foregroundStyle(Theme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(Theme.s4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.surface)
        .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
    }

    private func row(_ pack: InstalledPack) -> some View {
        let isActive = settings.activePack(in: packs.packs)?.id == pack.id
        return VStack(alignment: .leading, spacing: Theme.s3) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(pack.manifest.name)
                        .font(Typography.body)
                        .foregroundStyle(Theme.text)
                    Text("\(pack.sizeText) · built \(pack.manifest.builtAt.prefix(10))")
                        .font(Typography.caption)
                        .foregroundStyle(Theme.textMuted)
                }
                Spacer()
                if isActive {
                    Text("ACTIVE")
                        .font(Typography.micro)
                        .foregroundStyle(Theme.onAccent)
                        .padding(.horizontal, Theme.s2)
                        .padding(.vertical, 3)
                        .background(Theme.accent)
                        .clipShape(Capsule())
                }
            }
            // One description: the name, its size and build date, and whether this is
            // the pack in use. "ACTIVE" on its own is a stop that says nothing about
            // what it belongs to.
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(spokenDescription(for: pack, isActive: isActive))

            if !pack.verified {
                Text("Files are missing. Re-import this pack.")
                    .font(Typography.caption)
                    .foregroundStyle(Theme.danger)
            }

            HStack(spacing: Theme.s2) {
                if !isActive {
                    Button("Use for routing") {
                        settings.settings.activePackID = pack.id
                    }
                    .buttonStyle(KoroMapsButtonStyle(role: .secondary))
                    // With more than one pack, every row offers the same three buttons:
                    // the pack's name is the only thing that tells them apart.
                    .accessibilityLabel("Use \(pack.manifest.name) for routing")
                }
                Button(isExporting(pack) ? "Exporting…" : "Export") { export(pack) }
                    .buttonStyle(KoroMapsButtonStyle(role: .secondary))
                    .disabled(exporting != nil)
                    .accessibilityLabel(isExporting(pack) ? "Exporting \(pack.manifest.name)" : "Export \(pack.manifest.name)")
                Button("Delete") { pendingDelete = pack }
                    .buttonStyle(KoroMapsButtonStyle(role: .ghost))
                    .disabled(exporting != nil)
                    .accessibilityLabel("Delete \(pack.manifest.name)")
            }
        }
        .padding(Theme.s4)
        .background(Theme.surface)
        .overlay(
            RoundedRectangle(cornerRadius: Theme.rMD)
                .strokeBorder(isActive ? Theme.borderInput : Theme.border, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
        // Pack by pack: each row is a container, so its description and its buttons
        // stay together instead of running on into the next pack.
        .accessibilityElement(children: .contain)
    }

    /// What the row says when it is read out, as one sentence.
    private func spokenDescription(for pack: InstalledPack, isActive: Bool) -> String {
        var parts = [
            pack.manifest.name,
            pack.sizeText,
            "built \(spokenBuildDate(pack.manifest.builtAt))",
        ]
        if isActive { parts.append("active") }
        return parts.joined(separator: ", ")
    }

    /// `builtAt` is an ISO timestamp, which reads aloud as digits and dashes. Spoken,
    /// it should sound like the date it is; if it cannot be parsed, the raw day is
    /// better than nothing.
    private func spokenBuildDate(_ builtAt: String) -> String {
        let day = String(builtAt.prefix(10))
        guard let date = Self.buildDateParser.date(from: day) else { return day }
        return Self.buildDateSpoken.string(from: date)
    }

    /// Fixed format, fixed locale: the manifest always writes `yyyy-MM-dd`, and a
    /// device calendar or locale must not change how that is read.
    private static let buildDateParser: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    /// The reader's own locale decides the order and the month name.
    private static let buildDateSpoken: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateStyle = .long
        formatter.timeStyle = .none
        return formatter
    }()

    /// Imports, then points the app at the new pack. Awaited end to end: the pack is not
    /// reported as installed until the index cache has forgotten the copy it replaced.
    private func importPack(_ url: URL) async {
        do {
            let pack = try await packs.importPack(from: url)
            // A replacement pack can reuse an id: drop any engine still holding the
            // previous copy's tiles before it is used.
            routers.forget(pack.id)
            PackStyle.forget(pack.id)
            settings.settings.activePackID = pack.id
            message = ("“\(pack.manifest.name)” is installed (\(pack.sizeText)) and is now the active pack.", .success)
        } catch {
            Diagnostics.shared.log("Pack: import failed — \(error.localizedDescription)")
            message = (PackError.message(for: error, action: .importing), .danger)
        }
    }

    private func delete(_ pack: InstalledPack) async {
        do {
            routers.forget(pack.id)
            PackStyle.forget(pack.id)
            try await packs.delete(pack)
            if settings.settings.activePackID == pack.id {
                settings.settings.activePackID = packs.packs.first?.id
            }
            message = ("“\(pack.manifest.name)” was deleted from this phone.", .info)
        } catch {
            Diagnostics.shared.log("Pack: delete failed — \(error.localizedDescription)")
            message = (PackError.message(for: error, action: .deleting), .danger)
        }
    }

    private func isExporting(_ pack: InstalledPack) -> Bool {
        exporting == pack.id
    }

    /// The copy runs off the main thread: a synchronous copy of a pack froze the screen
    /// and the Export button for its whole duration, and a second tap started a second
    /// copy. Delete waits for the same reason: it must not remove the folder being copied.
    private func export(_ pack: InstalledPack) {
        guard exporting == nil else { return }
        exporting = pack.id
        Task {
            defer { exporting = nil }
            do {
                let url = try await packs.exportAsync(pack)
                message = ("Exported to Files → On My iPhone → Koro Maps → Koro Maps Export → \(url.lastPathComponent).", .success)
            } catch {
                Diagnostics.shared.log("Pack: export failed — \(error.localizedDescription)")
                message = (PackError.message(for: error, action: .exporting), .danger)
            }
        }
    }
}
