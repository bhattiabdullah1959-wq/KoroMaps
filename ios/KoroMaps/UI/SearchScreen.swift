import CoreLocation
import SwiftUI

/// Find a street in the pack, then plan a route to it.
///
/// Results come from the pack's own place index, which holds the street names the pack
/// was built with — no network and no geocoder — so the list is exactly what this phone
/// can route to offline, and the copy never offers more than that. When a pack has no
/// index, or the file cannot be read, the screen says which of those it is instead of
/// showing an empty list for every query.
/// `@MainActor` for the whole view, not just `body`: SwiftUI calls `body` on the main
/// actor, but the `.task` closures below are `@Sendable` and cannot capture a view that is
/// not Sendable. A global-actor-isolated type is implicitly Sendable, so the isolation both
/// permits those captures and keeps every `@State` write on the main actor.
@MainActor
struct SearchScreen: View {

    /// Called with the chosen place; the caller decides whether that becomes a
    /// destination, a Home/Work slot or something else.
    let onPick: (IndexedPlace) -> Void

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var packs: PackStore
    @EnvironmentObject private var settings: SettingsStore
    @EnvironmentObject private var location: LocationService

    private enum LoadState {
        case loading
        case ready
        case unavailable(String)
        case failed(String)
    }

    @State private var index: PlaceIndex?
    @State private var state: LoadState = .loading
    @State private var query = ""
    /// Held in state rather than derived in `body`: a derived list would scan the whole
    /// index on every redraw, and location publishes about once a second.
    @State private var results: [IndexedPlace] = []
    @FocusState private var typing: Bool

    private var activePack: InstalledPack? { settings.activePack(in: packs.packs) }
    private var origin: CLLocationCoordinate2D? { location.location?.coordinate }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.s3) {
            header
            field
            content
            Spacer(minLength: 0)
        }
        .padding(Theme.s4)
        .background(Theme.bg)
        .task { await load() }
        // `task(id:)` rather than `onChange(of:perform:)`: the latter is deprecated in
        // the iOS 17 SDK, and its replacement is iOS 17 only. This target is 16.4.
        .task(id: query) { refreshResults() }
        .onAppear { typing = true }
    }

    private var header: some View {
        HStack(spacing: Theme.s2) {
            FieldLabel(text: "Search")
            Spacer(minLength: Theme.s2)
            Button("Cancel") { dismiss() }
                .buttonStyle(KoroMapsButtonStyle(role: .ghost))
                .fixedSize()
                .accessibilityLabel("Cancel search")
        }
    }

    private var field: some View {
        HStack(spacing: Theme.s2) {
            // Decoration: the field's own label already says what it is.
            Image(systemName: "magnifyingglass")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Theme.textFaint)
                .accessibilityHidden(true)

            TextField("Street name", text: $query)
                .font(Typography.body)
                .foregroundStyle(Theme.text)
                .focused($typing)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .submitLabel(.search)
                .accessibilityLabel("Search this pack")

            if !query.isEmpty {
                Button {
                    query = ""
                    typing = true
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 16))
                        .foregroundStyle(Theme.textFaint)
                        .frame(width: Theme.s8, height: Theme.s8)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
            }
        }
        .padding(.horizontal, Theme.s3)
        .frame(minHeight: Theme.s14)
        .background(Theme.surface2)
        .overlay(
            RoundedRectangle(cornerRadius: Theme.rSM).strokeBorder(Theme.borderInput, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: Theme.rSM))
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .loading:
            HStack(spacing: Theme.s3) {
                ProgressView().tint(Theme.accent)
                Text("Reading \(activePack?.manifest.name ?? "the pack")…")
                    .font(Typography.body)
                    .foregroundStyle(Theme.textMuted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

        case .unavailable(let message):
            Notice(level: .warning, title: "No search in this pack", message: message)

        case .failed(let message):
            Notice(level: .danger, title: "Search unavailable", message: message)

        case .ready:
            resultsList
        }
    }

    @ViewBuilder
    private var resultsList: some View {
        let total = index?.count ?? 0
        if query.trimmingCharacters(in: .whitespacesAndNewlines).count < PlaceIndex.minimumQuery {
            Text("Type at least two letters. Search covers the \(total) street names in this pack.")
                .font(Typography.caption)
                .foregroundStyle(Theme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
        } else if results.isEmpty {
            Text(
                "No street called “\(query)” in this pack. Koro Maps searches street names only — not "
                + "suburbs, businesses or addresses — so a name you can see on the map is the surest "
                + "match. For anywhere else, long-press the map."
            )
            .font(Typography.caption)
            .foregroundStyle(Theme.textMuted)
            .fixedSize(horizontal: false, vertical: true)
        } else {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(results) { place in
                        row(place)
                    }
                }
            }
        }
    }

    private func row(_ place: IndexedPlace) -> some View {
        Button {
            typing = false
            onPick(place)
            dismiss()
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: Theme.s3) {
                Image(systemName: "mappin")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Theme.accent)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 2) {
                    Text(place.name)
                        .font(Typography.sans(16, weight: .medium))
                        .foregroundStyle(Theme.text)
                        .lineLimit(1)
                    Text(place.subtitle)
                        .font(Typography.caption)
                        .foregroundStyle(Theme.textFaint)
                        .lineLimit(1)
                }

                Spacer(minLength: Theme.s2)

                if let origin {
                    Text(Format.distance(PlaceIndex.metres(from: origin, to: place.coordinate)))
                        .font(Typography.caption)
                        .foregroundStyle(Theme.textMuted)
                }
            }
            .padding(.vertical, Theme.s3)
            .frame(minHeight: Theme.target)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        // One stop per result: the name, which place it is, and how far are one answer.
        .accessibilityElement(children: .combine)
    }

    /// Re-runs the search for the current query: called when the query changes and when
    /// the index arrives, never from `body`.
    private func refreshResults() {
        results = index?.search(query, near: origin) ?? []
    }

    /// Takes the active pack's index from the cache, decoding it off the main thread the
    /// first time. A whole region is a few hundred thousand rows, and the sheet has to
    /// open at once either way.
    ///
    /// Every write below is SwiftUI state; the view's isolation keeps them on the main
    /// actor, and the cache's `await` resumes back onto it.
    private func load() async {
        guard let pack = activePack else {
            state = .unavailable(
                "No region pack is active, so there is nothing to search. Import one in Settings → Region packs."
            )
            return
        }
        guard let url = pack.placesURL else {
            state = .unavailable(
                "“\(pack.manifest.name)” has no place index, so Koro Maps cannot search it. "
                + "Long-press the map to set a destination instead."
            )
            return
        }

        let packID = pack.id
        do {
            let (loaded, fromCache) = try await PlaceIndexCache.shared.index(for: url, packID: packID)
            index = loaded
            state = .ready
            refreshResults()
            // Logged once per decode, not once per opening: the log is evidence, not a
            // transcript of every tap.
            if !fromCache {
                Diagnostics.shared.log("Search: \(loaded.count) street names from \(packID)")
            }
        } catch {
            state = .failed(
                "Koro Maps could not read the place index in “\(pack.manifest.name)”. Re-import the pack."
            )
            Diagnostics.shared.log("Search: index unreadable — \(error.localizedDescription)")
        }
    }
}
