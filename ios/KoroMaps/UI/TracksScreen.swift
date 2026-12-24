import SwiftUI
import UIKit

/// Track recording and the saved GPX tracks: the answer to a browser tab that dies when
/// the phone sleeps. `TrackRecorder` records through Core Location, which keeps running
/// with the screen locked while the app is in the background, and every finished track
/// stays on the phone until it is exported to Files as GPX 1.1.
@MainActor
struct TracksScreen: View {

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var recorder = TrackRecorder.shared

    @State private var message: Message?
    @State private var renameTarget: Track?
    @State private var renameText = ""
    @State private var confirmDiscard = false

    /// One slot for every notice, like the report sheet: the screen can only be reading one
    /// thing, and two states that each render a notice are two chances to show a stale one.
    private struct Message {
        let level: Notice.Level
        let title: String
        let message: String
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.s4) {
                    if let message {
                        Notice(level: message.level, title: message.title, message: message.message)
                    }
                    if recorder.isDenied {
                        Notice(
                            level: .danger,
                            title: "Location is off",
                            message: "Koro Maps cannot record a track without location. Turn it on for Koro Maps in iOS Settings, then come back.",
                            actionTitle: "Open settings",
                            action: { openSystemSettings() }
                        )
                    } else if !recorder.hasPermission {
                        Notice(
                            level: .warning,
                            title: "Allow location",
                            message: "Koro Maps needs your location to record a track, including with the screen locked.",
                            actionTitle: "Allow",
                            action: { recorder.requestPermission() }
                        )
                    }
                    recorderCard
                    savedSection
                    footerNote
                }
                .padding(Theme.s4)
            }
        }
        .background(Theme.bg)
        .task {
            recorder.refresh()
            if recorder.authorization == .notDetermined { recorder.requestPermission() }
        }
        .alert("Rename track", isPresented: renamePresented) {
            TextField("Track name", text: $renameText)
            Button("Save") {
                if let target = renameTarget {
                    recorder.rename(target, to: renameText)
                }
                renameTarget = nil
            }
            Button("Cancel", role: .cancel) {
                renameTarget = nil
            }
        } message: {
            Text("The name is used for the GPX file when you export it.")
        }
        .confirmationDialog("Discard this recording?", isPresented: $confirmDiscard, titleVisibility: .visible) {
            Button("Discard", role: .destructive) {
                recorder.discard()
                message = nil
            }
            Button("Keep recording", role: .cancel) {}
        } message: {
            Text("The points recorded so far are deleted. This cannot be undone.")
        }
    }

    // MARK: Recorder

    private var recorderCard: some View {
        VStack(alignment: .leading, spacing: Theme.s3) {
            HStack(spacing: Theme.s2) {
                Circle()
                    .fill(statusColour)
                    .frame(width: 10, height: 10)
                    .accessibilityHidden(true)
                Text(statusTitle)
                    .font(Typography.title)
                    .foregroundStyle(Theme.text)
                    .accessibilityAddTraits(.isHeader)
            }

            LazyVGrid(
                columns: [
                    GridItem(.flexible(), spacing: Theme.s2),
                    GridItem(.flexible(), spacing: Theme.s2),
                ],
                spacing: Theme.s2
            ) {
                stat(title: "Time", value: clock(recorder.elapsed))
                stat(title: "Distance", value: Format.distance(recorder.active?.distanceM ?? 0))
                stat(title: "Ascent", value: "\(Int((recorder.active?.ascentM ?? 0).rounded())) m")
                stat(title: "Elevation", value: elevationText)
                stat(title: "GPS accuracy", value: accuracyText)
                stat(title: "Points", value: "\(recorder.active?.points.count ?? 0)")
            }

            if recorder.state == .idle {
                Button("Start recording") {
                    start()
                }
                .buttonStyle(KoroMapsButtonStyle(role: .primary, large: true))
            } else {
                HStack(spacing: Theme.s2) {
                    if recorder.state == .recording {
                        Button("Pause") {
                            recorder.pause()
                        }
                        .buttonStyle(KoroMapsButtonStyle(role: .secondary))
                    } else {
                        Button("Resume") {
                            recorder.resume()
                        }
                        .buttonStyle(KoroMapsButtonStyle(role: .primary))
                    }
                    Button("Finish") {
                        finish()
                    }
                    .buttonStyle(KoroMapsButtonStyle(role: .secondary))
                }
                Button("Discard recording") {
                    confirmDiscard = true
                }
                .buttonStyle(KoroMapsButtonStyle(role: .ghost))
            }
        }
        .padding(Theme.s4)
        .background(Theme.surface)
        .overlay(
            RoundedRectangle(cornerRadius: Theme.rMD).strokeBorder(Theme.border, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
    }

    private var statusTitle: String {
        switch recorder.state {
        case .idle: return "Not recording"
        case .recording: return "Recording"
        case .paused: return "Paused"
        }
    }

    private var statusColour: Color {
        switch recorder.state {
        case .idle: return Theme.textFaint
        case .recording: return Theme.danger
        case .paused: return Theme.warning
        }
    }

    private var elevationText: String {
        guard let elevation = recorder.active?.points.last(where: { $0.elevation != nil })?.elevation else {
            return "—"
        }
        return "\(Int(elevation.rounded())) m"
    }

    private var accuracyText: String {
        guard let fix = recorder.lastFix else { return "—" }
        return "± \(Int(fix.horizontalAccuracy.rounded())) m"
    }

    private func stat(title: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(Typography.micro)
                .foregroundStyle(Theme.textFaint)
            Text(value)
                .font(Typography.sans(18, weight: .semibold))
                .foregroundStyle(Theme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Theme.s3)
        .background(Theme.surface2)
        .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
        // Title and value are one fact; reading them as two stops says "Time" then "12:04".
        .accessibilityElement(children: .combine)
    }

    // MARK: Saved tracks

    private var savedSection: some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            FieldLabel(text: "Saved tracks")
            if recorder.tracks.isEmpty {
                Text("No saved tracks yet. A finished recording stays on this phone as a GPX track, ready to export.")
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(Theme.s4)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Theme.surface)
                    .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(recorder.tracks.enumerated()), id: \.element.id) { index, track in
                        if index > 0 {
                            Divider().overlay(Theme.border)
                        }
                        trackRow(track)
                    }
                }
                .background(Theme.surface)
                .clipShape(RoundedRectangle(cornerRadius: Theme.rMD))
            }
        }
    }

    private func trackRow(_ track: Track) -> some View {
        VStack(alignment: .leading, spacing: Theme.s2) {
            VStack(alignment: .leading, spacing: 2) {
                Text(track.name)
                    .font(Typography.body)
                    .foregroundStyle(Theme.text)
                Text(summary(track))
                    .font(Typography.caption)
                    .foregroundStyle(Theme.textMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // The name and its stats are one track; three stops for one row is noise.
            .accessibilityElement(children: .combine)
            HStack(spacing: Theme.s2) {
                Button("Export GPX") {
                    export(track)
                }
                .font(Typography.caption)
                .foregroundStyle(Theme.accent)
                .frame(minHeight: Theme.target)
                .accessibilityLabel("Export \(track.name) as GPX")
                Button("Rename") {
                    renameText = track.name
                    renameTarget = track
                }
                .font(Typography.caption)
                .foregroundStyle(Theme.text)
                .frame(minHeight: Theme.target)
                .accessibilityLabel("Rename \(track.name)")
                Spacer(minLength: 0)
                Button("Delete") {
                    recorder.delete(track)
                    message = nil
                }
                .font(Typography.caption)
                .foregroundStyle(Theme.danger)
                .frame(minHeight: Theme.target)
                .accessibilityLabel("Delete \(track.name)")
            }
        }
        .padding(.horizontal, Theme.s4)
        .padding(.vertical, Theme.s2)
    }

    private func summary(_ track: Track) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_AU")
        formatter.dateStyle = .medium
        formatter.timeStyle = .short
        let parts = [
            formatter.string(from: track.startedAt),
            Format.distance(track.distanceM),
            clock(track.elapsed),
            "↑ \(Int(track.ascentM.rounded())) m",
            "\(track.points.count) points",
        ]
        return parts.joined(separator: " · ")
    }

    // MARK: Chrome

    private var header: some View {
        HStack {
            Text("Tracks")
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

    private var footerNote: some View {
        VStack(alignment: .leading, spacing: Theme.s1) {
            Text("Koro Maps keeps recording with the screen locked or the app in the background, and the blue status-bar indicator shows while it runs. Tap Finish to stop.")
                .font(Typography.caption)
                .foregroundStyle(Theme.textMuted)
            Text("Export writes the track to Files → On My iPhone → Koro Maps → Koro Maps Export, as GPX 1.1.")
                .font(Typography.caption)
                .foregroundStyle(Theme.textFaint)
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private var renamePresented: Binding<Bool> {
        Binding(
            get: { renameTarget != nil },
            set: { if !$0 { renameTarget = nil } }
        )
    }

    // MARK: Actions

    private func start() {
        message = nil
        recorder.start()
        if let error = recorder.lastError {
            message = Message(level: .warning, title: "Not recording yet", message: error)
        }
    }

    private func finish() {
        if let track = recorder.finish() {
            message = Message(
                level: .success,
                title: "Track saved",
                message: "\"\(track.name)\" is saved on this phone with \(track.points.count) points. Export it to put a GPX file in Files."
            )
        } else if let error = recorder.lastError {
            message = Message(level: .warning, title: "Track not saved", message: error)
        }
    }

    private func export(_ track: Track) {
        if let url = recorder.export(track) {
            message = Message(
                level: .success,
                title: "GPX exported",
                message: "The file is in Files → On My iPhone → Koro Maps → Koro Maps Export → \(url.lastPathComponent)."
            )
        } else if let error = recorder.lastError {
            message = Message(level: .warning, title: "Not exported", message: error)
        }
    }

    private func clock(_ seconds: TimeInterval) -> String {
        let total = max(0, Int(seconds.rounded()))
        let hours = total / 3600
        let minutes = (total % 3600) / 60
        let secs = total % 60
        return hours > 0
            ? String(format: "%d:%02d:%02d", hours, minutes, secs)
            : String(format: "%d:%02d", minutes, secs)
    }

    private func openSystemSettings() {
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }
}
