import CoreLocation
import SwiftUI

/// The report loop, S05 and S06 as one sheet: pick a type, keep or change the preselected
/// subtype, and it is queued. Two taps, both sized for a thumb in a car.
///
/// The sheet never says a report was sent. There is no server in this build, so it says
/// where the report actually is — this phone — and how to take it back. Settings shows how
/// many are waiting, which is the only honest progress indicator available.
@MainActor
struct ReportSheet: View {

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var settings: SettingsStore
    @EnvironmentObject private var location: LocationService

    private let outbox: ReportOutbox

    /// `.shared` by default, so the two screens that present this need no plumbing and a
    /// test can hand it an outbox of its own instead of reaching into the app's.
    init(outbox: ReportOutbox = .shared) {
        self.outbox = outbox
    }

    @State private var kind: ReportKind?
    @State private var subtype = ""
    @State private var message: Message?
    @State private var added: QueuedReport?

    /// One slot for every refusal and failure. The sheet can only be reading one thing, and
    /// two states that each render a notice are two chances to show a stale one.
    private struct Message {
        let level: Notice.Level
        let title: String
        let message: String
    }

    private var policeReports: Bool { settings.settings.policeReports ?? true }

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.s4) {
                    if let message {
                        Notice(level: message.level, title: message.title, message: message.message)
                    }
                    if let added {
                        addedCard(added)
                    } else if let kind {
                        compose(kind)
                    } else {
                        menu
                    }
                }
                .padding(Theme.s4)
            }
            footer
        }
        .background(Theme.bg)
        // The queue is read as the sheet opens, so a file that cannot be read is named
        // before the person picks a type instead of costing them a tap to find out.
        .task { await readQueue() }
        // The undo window: a saved report clears itself after three seconds unless the
        // person says otherwise. Nothing has been sent, so "undo" removes it from disk.
        .task(id: added?.id) {
            guard let report = added else { return }
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            guard added?.id == report.id else { return }
            dismiss()
        }
    }

    // MARK: Menu — S05

    private var menu: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            Text("What is happening?")
                .font(Typography.title)
                .foregroundStyle(Theme.text)
                .accessibilityAddTraits(.isHeader)

            LazyVGrid(
                columns: [
                    GridItem(.flexible(), spacing: Theme.s2),
                    GridItem(.flexible(), spacing: Theme.s2),
                ],
                spacing: Theme.s2
            ) {
                ForEach(ReportKind.available(policeReports: policeReports)) { option in
                    typeButton(option)
                }
            }

            if !policeReports {
                Text("Police reports are hidden. You can show them again under Settings → Reports.")
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textFaint)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func typeButton(_ option: ReportKind) -> some View {
        Button {
            subtype = option.defaultSubtype
            message = nil
            kind = option
        } label: {
            VStack(alignment: .leading, spacing: Theme.s2) {
                Image(systemName: option.symbol)
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(Theme.accent)
                    // The title underneath is the same fact in words.
                    .accessibilityHidden(true)
                Text(option.title)
                    .font(Typography.sans(17, weight: .semibold))
                    .foregroundStyle(Theme.text)
                Text(option.detail)
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    .lineLimit(2)
            }
            .frame(maxWidth: .infinity, minHeight: Theme.targetReport, alignment: .leading)
            .padding(Theme.s3)
            .background(Theme.surface)
            .overlay(
                RoundedRectangle(cornerRadius: Theme.rMD).strokeBorder(Theme.border, lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
        }
        .buttonStyle(.plain)
        // One stop per type, named and explained: "Traffic" alone is ambiguous on a map.
        .accessibilityLabel("\(option.title). \(option.detail)")
    }

    // MARK: Compose — S06

    private func compose(_ option: ReportKind) -> some View {
        VStack(alignment: .leading, spacing: Theme.s4) {
            HStack(spacing: Theme.s3) {
                Image(systemName: option.symbol)
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(Theme.accent)
                    .accessibilityHidden(true)
                Text(option.title)
                    .font(Typography.title)
                    .foregroundStyle(Theme.text)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                Button("Change") {
                    kind = nil
                    message = nil
                }
                .font(Typography.label)
                .foregroundStyle(Theme.accent)
                .frame(minHeight: Theme.target)
            }

            VStack(alignment: .leading, spacing: Theme.s2) {
                FieldLabel(text: "Which one")
                LazyVGrid(
                    columns: [GridItem(.adaptive(minimum: 132), spacing: Theme.s2)],
                    spacing: Theme.s2
                ) {
                    ForEach(option.subtypes, id: \.self) { choice in
                        subtypeChip(choice, in: option)
                    }
                }
            }

            Button {
                add(option)
            } label: {
                Text("Add report")
            }
            .buttonStyle(KoroMapsButtonStyle(role: .primary, large: true))
        }
    }

    private func subtypeChip(_ choice: String, in option: ReportKind) -> some View {
        let selected = subtype == choice
        return Button {
            subtype = choice
        } label: {
            Text(choice)
                .font(Typography.label)
                .foregroundStyle(selected ? Theme.onAccent : Theme.text)
                .padding(.horizontal, Theme.s3)
                .frame(maxWidth: .infinity, minHeight: Theme.target)
                .background(selected ? Theme.accent : Theme.surface2)
                .overlay(
                    RoundedRectangle(cornerRadius: Theme.rSM)
                        .strokeBorder(selected ? Color.clear : Theme.border, lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(option.title): \(choice)")
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }

    // MARK: Added — the undo window

    private func addedCard(_ report: QueuedReport) -> some View {
        VStack(alignment: .leading, spacing: Theme.s3) {
            HStack(spacing: Theme.s2) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(Theme.success)
                    .accessibilityHidden(true)
                Text("\(report.kind.title) saved")
                    .font(Typography.title)
                    .foregroundStyle(Theme.text)
                    .accessibilityAddTraits(.isHeader)
            }
            Text("On this phone, \(report.subtype.lowercased()). Nothing is sent: Koro Maps has no server yet, so the report waits here.")
                .font(Typography.caption)
                .foregroundStyle(Theme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
            Button("Undo") { undo(report) }
                .buttonStyle(KoroMapsButtonStyle(role: .secondary))
                .accessibilityHint("Removes the report from this phone.")
        }
        .padding(Theme.s4)
        .background(Theme.surface)
        .overlay(
            RoundedRectangle(cornerRadius: Theme.rMD).strokeBorder(Theme.border, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
    }

    // MARK: Chrome

    private var header: some View {
        HStack {
            Text("Report")
                .font(Typography.sans(17, weight: .semibold))
                .foregroundStyle(Theme.text)
            Spacer()
            Button("Close") { dismiss() }
                .font(Typography.label)
                .foregroundStyle(Theme.accent)
                .frame(minHeight: Theme.target)
        }
        .padding(.horizontal, Theme.s4)
        .padding(.top, Theme.s3)
    }

    private var footer: some View {
        Text("Koro Maps rounds the location to about 100 m. Reports stay on this phone until a server is set up.")
            .font(Typography.caption)
            .foregroundStyle(Theme.textFaint)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, Theme.s4)
            .padding(.vertical, Theme.s3)
            .background(Theme.surface)
    }

    // MARK: Actions

    private func readQueue() async {
        do {
            _ = try await outbox.count()
        } catch let damaged as ReportOutbox.Unreadable {
            message = Self.keptAside(damaged)
        } catch {
            // The file is still where it was and nothing was written; the write path reports
            // its own failure if the person tries anyway.
        }
    }

    /// One sentence for both ways the unreadable queue is found, because it is one fact: set
    /// aside on this read, or set aside by the write that trips over it.
    private static func keptAside(_ damaged: ReportOutbox.Unreadable) -> Message {
        Message(
            level: .warning,
            title: "Queue kept, nothing overwritten",
            message: "Koro Maps could not read the reports saved on this phone, so it kept the file as \(damaged.keptAt.lastPathComponent) rather than write over it. The next report you add starts a new queue."
        )
    }

    /// No submitting flag: the outbox's own duplicate rule refuses a second report of the
    /// same kind at the same spot, so a double tap cannot add two.
    private func add(_ option: ReportKind) {
        guard let fix = location.location?.coordinate else {
            message = Message(
                level: .danger,
                title: "No fix yet",
                message: "Koro Maps does not have a fix, so it cannot say where the report is. Move somewhere with a view of the sky and try again."
            )
            return
        }
        message = nil
        Task {
            do {
                let report = try await outbox.add(kind: option, subtype: subtype, at: fix)
                Diagnostics.shared.log("Report saved: \(option.rawValue)/\(subtype)")
                added = report
            } catch let refusal as ReportRefusal {
                message = Message(level: .warning, title: "Not added", message: refusal.message)
                Diagnostics.shared.log("Report refused: \(option.rawValue) \(refusal)")
            } catch let damaged as ReportOutbox.Unreadable {
                message = Self.keptAside(damaged)
            } catch {
                message = Message(
                    level: .danger,
                    title: "Not saved",
                    message: "Koro Maps could not save the report on this phone. Check that there is free space, then try again."
                )
            }
        }
    }

    private func undo(_ report: QueuedReport) {
        Task {
            do {
                try await outbox.remove(id: report.id)
                Diagnostics.shared.log("Report removed: \(report.kind.rawValue)")
                // Back to the menu, not to the compose step: the person who just took a
                // report back is starting again, not retrying the same tap.
                added = nil
                kind = nil
            } catch {
                message = Message(
                    level: .danger,
                    title: "Not removed",
                    message: "Koro Maps could not remove the report. Check the diagnostics log, and try again."
                )
            }
        }
    }
}
