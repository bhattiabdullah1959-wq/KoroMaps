import SwiftUI

/// Settings: packs, voice, saved places, and the two facts a sideloaded app owes its
/// user — when the build expires, and what the log says happened.
struct SettingsScreen: View {

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var packs: PackStore
    @EnvironmentObject private var settings: SettingsStore
    @EnvironmentObject private var location: LocationService

    @State private var showDiagnostics = false
    @State private var showPacks = false
    @State private var queue: QueueState = .reading
    @State private var placeError: String?

    /// What the Reports section knows about the queue. Three states rather than a count and
    /// a flag: a queue this phone cannot read is not the same fact as an empty one.
    private enum QueueState {
        case reading
        case count(Int)
        case unreadable
    }

    private let outbox: ReportOutbox

    /// `.shared` by default, so every call site stays `SettingsScreen()` and a test can give
    /// it its own outbox.
    init(outbox: ReportOutbox = .shared) {
        self.outbox = outbox
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.s6) {
                    packsSection
                    buildSection
                    guidanceSection
                    reportSection
                    savedPlacesSection
                    aboutSection
                }
                .padding(Theme.s4)
            }
            .background(Theme.bg)
            .scrollContentBackground(.hidden)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .foregroundStyle(Theme.accent)
                }
            }
            .toolbarBackground(Theme.surface, for: .navigationBar)
            .sheet(isPresented: $showPacks) {
                PacksScreen().presentationBackground(Theme.bg)
            }
            .sheet(isPresented: $showDiagnostics) {
                DiagnosticsScreen().presentationBackground(Theme.bg)
            }
            .task {
                do {
                    queue = .count(try await outbox.count())
                } catch {
                    queue = .unreadable
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private var packsSection: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            FieldLabel(text: "Region packs")
            let active = settings.activePack(in: packs.packs)
            Button {
                showPacks = true
            } label: {
                HStack(spacing: Theme.s3) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(active?.manifest.name ?? "No pack imported")
                            .font(Typography.body)
                            .foregroundStyle(active == nil ? Theme.textFaint : Theme.text)
                        Text(active.map { "\($0.sizeText) on this phone" } ?? "Routing needs a pack")
                            .font(Typography.caption)
                            .foregroundStyle(Theme.textMuted)
                    }
                    Spacer()
                    // The row is already a button; a chevron read as "chevron right" is
                    // a second stop that says nothing.
                    Image(systemName: "chevron.right")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Theme.textFaint)
                        .accessibilityHidden(true)
                }
                .padding(Theme.s4)
                .frame(minHeight: Theme.s14)
                .background(Theme.surface)
                .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
            }
            .buttonStyle(.plain)
        }
    }

    private var buildSection: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            FieldLabel(text: "This build")
            VStack(alignment: .leading, spacing: Theme.s2) {
                HStack {
                    Text("Expires")
                        .font(Typography.body)
                        .foregroundStyle(Theme.text)
                    Spacer()
                    Text(ProvisioningProfile.expirationText())
                        .font(Typography.caption)
                        .foregroundStyle(Theme.textMuted)
                }
                // "Expires" on its own is a label with no value attached.
                .accessibilityElement(children: .combine)
                if let days = ProvisioningProfile.daysRemaining() {
                    // 0 is a profile with hours left, not an expired one: the text must not
                    // say the build has expired while it still opens.
                    Text(
                        days < 0
                            ? "This build has expired. Re-sign it from your computer or SideStore to open it again."
                            : days == 0
                                ? "This build expires in less than a day. Re-sign it from your computer or SideStore to keep your packs and settings."
                                : "A free Apple ID signs this app for 7 days. Re-signing keeps your packs and settings."
                    )
                    .font(Typography.caption)
                    .foregroundStyle(days <= 1 ? Theme.warning : Theme.textFaint)
                    .fixedSize(horizontal: false, vertical: true)
                }
                Divider().overlay(Theme.border)
                Button {
                    showDiagnostics = true
                } label: {
                    HStack {
                        Text("Diagnostics log")
                            .font(Typography.body)
                            .foregroundStyle(Theme.text)
                        Spacer()
                        Text("\(Diagnostics.shared.fixes) fixes")
                            .font(Typography.caption)
                            .foregroundStyle(Theme.textMuted)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(Theme.textFaint)
                            .accessibilityHidden(true)
                    }
                    .frame(minHeight: Theme.target)
                }
                .buttonStyle(.plain)
            }
            .padding(Theme.s4)
            .background(Theme.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
        }
    }

    private var guidanceSection: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            FieldLabel(text: "Guidance")
            Toggle(isOn: Binding(
                get: { settings.settings.voiceEnabled },
                set: { settings.settings.voiceEnabled = $0 }
            )) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Spoken directions")
                        .font(Typography.body)
                        .foregroundStyle(Theme.text)
                    Text("Ducks music while it speaks")
                        .font(Typography.caption)
                        .foregroundStyle(Theme.textMuted)
                }
            }
            .tint(Theme.accent)
            .padding(Theme.s4)
            .frame(minHeight: Theme.s14)
            .background(Theme.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
        }
    }

    /// One sentence per state: an empty queue and a queue that cannot be read are different
    /// things, and only one of them means there is nothing waiting.
    private var queueSummary: String {
        switch queue {
        case .reading:
            return "Checking the queue on this phone."
        case .count(0):
            return "Nothing reported on this phone."
        case .count(let count):
            return "\(count) saved here. Koro Maps has no server yet, so none has been sent."
        case .unreadable:
            return "Koro Maps cannot read the queue on this phone. It kept the file rather than overwrite it; the next report starts a new queue."
        }
    }

    /// The two facts a report loop owes the person using it: which types are offered, and
    /// how many reports are sitting on this phone because there is nowhere to send them.
    private var reportSection: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            FieldLabel(text: "Reports")
            VStack(alignment: .leading, spacing: Theme.s3) {
                Toggle(isOn: Binding(
                    get: { settings.settings.policeReports ?? true },
                    set: { settings.settings.policeReports = $0 }
                )) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Police reports")
                            .font(Typography.body)
                            .foregroundStyle(Theme.text)
                        Text("Shows the Police button in the report menu. Turn it off where reporting police is not allowed.")
                            .font(Typography.caption)
                            .foregroundStyle(Theme.textMuted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .tint(Theme.accent)

                Divider().overlay(Theme.border)

                VStack(alignment: .leading, spacing: 2) {
                    Text("Waiting to send")
                        .font(Typography.body)
                        .foregroundStyle(Theme.text)
                    Text(queueSummary)
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    .fixedSize(horizontal: false, vertical: true)
                }
                // The count and what it means are one fact, read as one stop.
                .accessibilityElement(children: .combine)
            }
            .padding(Theme.s4)
            .background(Theme.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
        }
    }

    private var savedPlacesSection: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            FieldLabel(text: "Saved places")
            VStack(spacing: 0) {
                savedRow(title: "Home", place: settings.settings.home) {
                    settings.settings.home = nil
                }
                Divider().overlay(Theme.border)
                savedRow(title: "Work", place: settings.settings.work) {
                    settings.settings.work = nil
                }
            }
            .background(Theme.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
            if let placeError {
                Notice(level: .warning, title: "No location yet", message: placeError)
            }
        }
    }

    private func savedRow(title: String, place: SavedPlace?, clear: @escaping () -> Void) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(Typography.body)
                    .foregroundStyle(Theme.text)
                Text(place.map { String(format: "%.5f, %.5f", $0.latitude, $0.longitude) } ?? "Not set")
                    .font(Typography.caption)
                    .foregroundStyle(place == nil ? Theme.textFaint : Theme.textMuted)
            }
            // The place and where it is, read as one.
            .accessibilityElement(children: .combine)
            Spacer()
            if place != nil {
                Button("Remove", action: clear)
                    .font(Typography.caption)
                    .foregroundStyle(Theme.danger)
                    .frame(minHeight: Theme.target)
                    // Two rows both offer "Remove"; the name is what tells them apart.
                    .accessibilityLabel("Remove \(title)")
            } else {
                Button("Set here") {
                    guard let here = location.location?.coordinate else {
                        placeError = "Koro Maps does not have a fix yet, so it cannot save \(title) here. Move somewhere with a view of the sky and try again."
                        return
                    }
                    placeError = nil
                    let saved = SavedPlace(
                        id: title.lowercased(),
                        name: title,
                        latitude: here.latitude,
                        longitude: here.longitude
                    )
                    if title == "Home" { settings.settings.home = saved } else { settings.settings.work = saved }
                }
                .font(Typography.caption)
                .foregroundStyle(Theme.accent)
                .frame(minHeight: Theme.target)
                .accessibilityLabel("Set \(title) here")
            }
        }
        .padding(.horizontal, Theme.s4)
        .padding(.vertical, Theme.s2)
    }

    private var appVersion: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
    }

    private var aboutSection: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            FieldLabel(text: "About")
            VStack(alignment: .leading, spacing: Theme.s2) {
                Text("Koro Maps \(appVersion)")
                    .font(Typography.body)
                    .foregroundStyle(Theme.text)
                Text("Map data © OpenStreetMap contributors, available under the Open Database Licence. Routing by Valhalla (MIT). Map rendering by MapLibre (MIT).")
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    .fixedSize(horizontal: false, vertical: true)
                if let copyright = URL(string: "https://www.openstreetmap.org/copyright") {
                    Link("openstreetmap.org/copyright", destination: copyright)
                        .font(Typography.caption)
                        .foregroundStyle(Theme.accent)
                }
            }
            .padding(Theme.s4)
            .background(Theme.surface)
            .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
        }
    }
}
