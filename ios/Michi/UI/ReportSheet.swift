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

    private var outbox: ReportOutbox { .shared }

    @State private var kind: ReportKind?
    @State private var subtype = ""
    @State private var refusal: ReportRefusal?
    @State private var problem: String?
    @State private var added: QueuedReport?
    @State private var working = false

    private var policeReports: Bool { settings.settings.policeReports ?? true }

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.s4) {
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
            refusal = nil
            problem = nil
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
                    refusal = nil
                    problem = nil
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

            if let refusal {
                Notice(level: .warning, title: "Not added", message: refusal.message)
            }

            if let problem {
                Notice(level: .danger, title: "Not saved", message: problem)
            }

            Button {
                add(option)
            } label: {
                Text(working ? "Saving…" : "Add report")
            }
            .buttonStyle(MichiButtonStyle(role: .primary, large: true))
            .disabled(working)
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
            Text("On this phone, \(report.subtype.lowercased()). Nothing is sent: Michi has no server yet, so the report waits here.")
                .font(Typography.caption)
                .foregroundStyle(Theme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
            Button("Undo") { undo(report) }
                .buttonStyle(MichiButtonStyle(role: .secondary))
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
        Text("Michi rounds the location to about 100 m. Reports stay on this phone until a server is set up.")
            .font(Typography.caption)
            .foregroundStyle(Theme.textFaint)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, Theme.s4)
            .padding(.vertical, Theme.s3)
            .background(Theme.surface)
    }

    // MARK: Actions

    private func add(_ option: ReportKind) {
        guard let fix = location.location?.coordinate else {
            problem = "Michi does not have a fix, so it cannot say where the report is. Move somewhere with a view of the sky and try again."
            return
        }
        working = true
        refusal = nil
        problem = nil
        Task {
            do {
                let report = try await outbox.add(kind: option, subtype: subtype, at: fix)
                Diagnostics.shared.log("Report saved: \(option.rawValue)/\(subtype)")
                added = report
            } catch let refusal as ReportRefusal {
                self.refusal = refusal
                Diagnostics.shared.log("Report refused: \(option.rawValue) \(refusal)")
            } catch {
                problem = "Michi could not save the report on this phone. Check that there is free space, then try again."
            }
            working = false
        }
    }

    private func undo(_ report: QueuedReport) {
        Task {
            do {
                try await outbox.remove(id: report.id)
                Diagnostics.shared.log("Report removed: \(report.kind.rawValue)")
                added = nil
            } catch {
                problem = "Michi could not remove the report. Check the diagnostics log, and remove it again."
            }
        }
    }
}
