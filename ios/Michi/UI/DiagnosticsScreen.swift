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
                    stat("Fixes", "\(diagnostics.fixes)")
                    stat("Background", "\(Int(diagnostics.backgroundSeconds)) s")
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
                                HStack(alignment: .top, spacing: Theme.s2) {
                                    Text(Self.time.string(from: entry.at))
                                        .font(.system(size: 11, design: .monospaced))
                                        .foregroundStyle(Theme.textFaint)
                                    Text(entry.text)
                                        .font(.system(size: 12, design: .monospaced))
                                        .foregroundStyle(Theme.textMuted)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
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
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }.foregroundStyle(Theme.accent)
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    private func stat(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value)
                .font(Typography.display(22))
                .foregroundStyle(Theme.text)
            Text(label.uppercased())
                .font(Typography.micro)
                .foregroundStyle(Theme.textFaint)
        }
    }

    private static let time: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm:ss"
        return formatter
    }()
}
