import SwiftUI

/// The evidence screen for the airplane-mode test: every fix, step change and
/// background transition, in order, with a share sheet so the log can leave the phone.
struct DiagnosticsScreen: View {

    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var diagnostics = Diagnostics.shared

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                HStack(spacing: Theme.s4) {
                    stat(
                        "Fixes",
                        "\(diagnostics.fixes)",
                        spoken: Self.spokenCount(diagnostics.fixes, "fix", "fixes")
                    )
                    stat(
                        "Background",
                        "\(Int(diagnostics.backgroundSeconds)) s",
                        spoken: Self.spokenCount(Int(diagnostics.backgroundSeconds), "second", "seconds")
                            + " in the background"
                    )
                    Spacer()
                    Button("Clear") { diagnostics.clear() }
                        .font(Typography.caption)
                        .foregroundStyle(Theme.danger)
                        .frame(minHeight: Theme.target)
                }
                .padding(.horizontal, Theme.s4)
                .padding(.vertical, Theme.s2)
                .background(Theme.surface)

                if diagnostics.entries.isEmpty {
                    VStack(spacing: Theme.s2) {
                        Text("Nothing logged yet")
                            .font(Typography.body)
                            .foregroundStyle(Theme.text)
                        Text("Start a trip: every tenth fix, every step change and every background transition appears here.")
                            .font(Typography.caption)
                            .foregroundStyle(Theme.textMuted)
                            .multilineTextAlignment(.center)
                    }
                    .padding(Theme.s6)
                    .frame(maxHeight: .infinity)
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 2) {
                            ForEach(diagnostics.entries.reversed()) { entry in
                                let time = Self.time.string(from: entry.at)
                                HStack(alignment: .top, spacing: Theme.s2) {
                                    Text(time)
                                        .font(.system(size: 11, design: .monospaced))
                                        .foregroundStyle(Theme.textFaint)
                                    Text(entry.text)
                                        .font(.system(size: 12, design: .monospaced))
                                        .foregroundStyle(Theme.textMuted)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                                // One stop per line: a timestamp on its own says
                                // nothing, and two stops per entry doubles a log that is
                                // already hundreds of lines long.
                                .accessibilityElement(children: .ignore)
                                .accessibilityLabel("\(time), \(entry.text)")
                            }
                        }
                        .padding(Theme.s4)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            .background(Theme.bg)
            .navigationTitle("Diagnostics")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    ShareLink(item: diagnostics.exportText.isEmpty ? "No entries" : diagnostics.exportText) {
                        Image(systemName: "square.and.arrow.up")
                            .foregroundStyle(Theme.accent)
                    }
                    // An icon-only control has no name of its own.
                    .accessibilityLabel("Share log")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }.foregroundStyle(Theme.accent)
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private func stat(_ label: String, _ value: String, spoken: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value)
                .font(Typography.display(22))
                .foregroundStyle(Theme.text)
            Text(label.uppercased())
                .font(Typography.micro)
                .foregroundStyle(Theme.textFaint)
        }
        // The number and its label are one fact; "12" on its own is a stop with no
        // meaning in it.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    /// "1 fix", "12 fixes": a count read aloud needs the thing it counts.
    private static func spokenCount(_ count: Int, _ singular: String, _ plural: String) -> String {
        "\(count) \(count == 1 ? singular : plural)"
    }

    private static let time: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm:ss"
        return formatter
    }()
}
