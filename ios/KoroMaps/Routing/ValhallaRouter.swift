import CoreLocation
import Foundation
import Valhalla
import ValhallaConfigModels

enum RouteError: LocalizedError {
    case noActivePack
    case tileMissing(String)
    case engineFailed(String)
    case noRoute(String)

    var errorDescription: String? {
        switch self {
        case .noActivePack:
            return "No region pack is active. Import one in Settings → Region packs before starting a trip."
        case .tileMissing(let path):
            return "The active pack is missing its routing tiles (\(path)). Re-import the pack."
        case .engineFailed(let reason):
            return "The routing engine could not start: \(reason)"
        case .noRoute(let reason):
            return "No route found: \(reason)"
        }
    }
}

extension RouteError {

    /// Where the sentence will be read.
    enum Context {
        /// Planning a trip: the driver is stopped and can choose a different point.
        case planning
        /// Driving: there is no destination to change, only the next attempt.
        case rerouting
    }

    /// A sentence for the driver, in the words of the situation they are in. The
    /// engine's own message belongs in the diagnostics log, not on screen or in a
    /// VoiceOver announcement.
    func message(for context: Context) -> String {
        switch self {
        case .noActivePack:
            return "No region pack is active, so Koro Maps cannot plan a route."
        case .tileMissing:
            return "The pack's routing tiles are missing. Re-import the pack."
        case .engineFailed:
            return context == .rerouting
                ? "The routing engine stopped responding. Koro Maps keeps trying while you drive."
                : "The routing engine could not start. Re-import the pack, or restart Koro Maps."
        case .noRoute:
            return context == .rerouting
                ? "There is no way back to the route from here. Koro Maps keeps trying while you drive."
                : "Koro Maps could not find a route to this point. Try a point on a road."
        }
    }

    /// The single entry point for both screens, including errors that are not ours.
    static func driverMessage(for error: Error, context: Context) -> String {
        guard let routeError = error as? RouteError else {
            return context == .rerouting
                ? "Koro Maps could not work out a way back. It keeps trying while you drive."
                : "Koro Maps could not work out a route. Try a different point."
        }
        return routeError.message(for: context)
    }
}

/// On-device routing over Valhalla, against the tiles in the active region pack.
///
/// `Valhalla` is expensive to build (it maps the tile extract on first use) and is
/// documented as one-per-process, so it is created once and reused. Every call is
/// synchronous inside the engine, so it runs on a serial background queue: a route
/// request must never block the main thread or a location callback.
final class ValhallaRouter {

    private let engine: Valhalla
    private let tilesPath: String
    private let queue = DispatchQueue(label: "app.michi.valhalla", qos: .userInitiated)

    init(tilesTar: URL) throws {
        guard FileManager.default.fileExists(atPath: tilesTar.path) else {
            throw RouteError.tileMissing(tilesTar.lastPathComponent)
        }
        self.tilesPath = tilesTar.path
        do {
            let config = try ValhallaConfig(tileExtractTar: tilesTar)
            // The engine writes this config into Application Support before it builds.
            // Under the default name, a second pack's engine would rewrite the same
            // file; RouterStore can hold several engines at once, so each pack gets
            // its own, as the library's init(_:configName:) documents.
            let packID = tilesTar.deletingLastPathComponent().lastPathComponent
            self.engine = try Valhalla(config, configName: "valhalla-\(packID).json")
        } catch {
            throw RouteError.engineFailed(error.localizedDescription)
        }
    }

    var tilesFile: String { tilesPath }

    /// Routes between two coordinates. Completion is delivered on the main queue.
    func route(
        from origin: CLLocationCoordinate2D,
        to destination: CLLocationCoordinate2D,
        costing: String = "auto",
        completion: @escaping (Result<Route, Error>) -> Void
    ) {
        queue.async { [engine] in
            do {
                let request = Self.requestJSON(origin: origin, destination: destination, costing: costing)
                let payload = try engine.route(rawRequest: request)
                guard let data = payload.data(using: .utf8) else {
                    throw RouteError.noRoute("the engine returned no text")
                }
                let decoder = JSONDecoder()
                decoder.keyDecodingStrategy = .convertFromSnakeCase
                let response = try decoder.decode(ValhallaResponse.self, from: data)
                let route = response.toRoute()
                guard route.shape.count > 1, !route.steps.isEmpty else {
                    throw RouteError.noRoute(response.trip.statusMessage ?? "the engine returned an empty trip")
                }
                DispatchQueue.main.async { completion(.success(route)) }
            } catch {
                DispatchQueue.main.async { completion(.failure(error)) }
            }
        }
    }

    /// Built as a dictionary and serialised, rather than with the generated request
    /// types: the JSON is the contract the server also speaks, so it stays visible.
    /// Units and language sit at the top level, as the pinned RouteRequest model
    /// encodes them; the old `directions_options` wrapper is deprecated in Valhalla.
    private static func requestJSON(
        origin: CLLocationCoordinate2D,
        destination: CLLocationCoordinate2D,
        costing: String
    ) -> String {
        let body: [String: Any] = [
            "locations": [
                ["lat": origin.latitude, "lon": origin.longitude],
                ["lat": destination.latitude, "lon": destination.longitude],
            ],
            "costing": costing,
            "units": "kilometers",
            "language": "en-GB",
        ]
        guard
            let data = try? JSONSerialization.data(withJSONObject: body),
            let string = String(data: data, encoding: .utf8)
        else {
            return "{}"
        }
        return string
    }
}
