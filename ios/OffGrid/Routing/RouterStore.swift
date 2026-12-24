import Combine
import Foundation

/// One Valhalla engine per installed pack, built once and shared.
///
/// `Valhalla` maps the pack's tile extract when it is constructed, and it is meant to
/// exist once per process. Two engines for the same pack is not just slower: it
/// duplicates that mapping in memory. The route preview and the driving session ask
/// here, so the engine that planned the trip is the engine that reroutes mid-trip.
///
/// Building happens on a background queue. Mapping a city pack is slow enough to be
/// visible as a frozen screen if it ran on the main thread. Completions come back on
/// the main queue.
final class RouterStore: ObservableObject {

    private var engines: [String: ValhallaRouter] = [:]
    private let queue = DispatchQueue(label: "app.michi.routers", qos: .userInitiated)

    /// The pack's engine, built on first use. A second request for the same pack
    /// while the first is still building waits for that build on the serial queue
    /// and then receives the same instance, rather than starting another.
    func router(
        for pack: InstalledPack,
        completion: @escaping (Result<ValhallaRouter, Error>) -> Void
    ) {
        // Held strongly: this store outlives every caller, and a weak capture would
        // only create a path where the completion never fires.
        queue.async {
            let result: Result<ValhallaRouter, Error>
            if let engine = self.engines[pack.id] {
                result = .success(engine)
            } else {
                result = Result { try ValhallaRouter(tilesTar: pack.tilesURL) }
                if case .success(let engine) = result {
                    self.engines[pack.id] = engine
                }
            }

            DispatchQueue.main.async { completion(result) }
        }
    }

    /// Drops a pack's engine. Called when the pack is deleted or replaced: the tiles
    /// stay mapped in memory until the engine itself is released.
    func forget(_ packID: String) {
        queue.async { self.engines[packID] = nil }
    }
}
