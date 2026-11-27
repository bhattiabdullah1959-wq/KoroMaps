import CoreLocation
import MapLibre
import SwiftUI

/// The map, wrapped for SwiftUI.
///
/// The basemap comes from the active pack as a local PMTiles archive, so nothing here
/// touches the network. The route line and the puck are added once the style is ready;
/// a reroute replaces the shape rather than tearing the map down.
///
/// Nothing in here may assume the style has loaded. `map.style` is nil until MapLibre
/// finishes parsing it, and the style is replaced whenever the active pack changes, so
/// the coordinator keeps the last route and camera intent and reapplies both when a
/// style arrives.
struct MapView: UIViewRepresentable {

    let styleURL: URL?
    let route: Route?
    let isNavigating: Bool
    let onLongPress: (CLLocationCoordinate2D) -> Void

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> MLNMapView {
        let map = MLNMapView(frame: .zero, styleURL: styleURL)
        map.delegate = context.coordinator
        map.showsUserLocation = true
        map.logoView.isHidden = true
        map.compassView.isHidden = true
        map.attributionButtonPosition = .bottomLeft
        map.setCenter(
            CLLocationCoordinate2D(latitude: -37.8165, longitude: 144.9690),
            zoomLevel: 14,
            animated: false
        )

        let press = UILongPressGestureRecognizer(
            target: context.coordinator,
            action: #selector(Coordinator.handleLongPress(_:))
        )
        press.minimumPressDuration = 0.45
        map.addGestureRecognizer(press)

        context.coordinator.mapView = map
        context.coordinator.update(
            route: route,
            isNavigating: isNavigating,
            onLongPress: onLongPress,
            on: map
        )
        return map
    }

    func updateUIView(_ map: MLNMapView, context: Context) {
        if map.styleURL?.path != styleURL?.path {
            map.styleURL = styleURL
        }
        context.coordinator.update(
            route: route,
            isNavigating: isNavigating,
            onLongPress: onLongPress,
            on: map
        )
    }

    final class Coordinator: NSObject, MLNMapViewDelegate {

        private static let routeSourceID = "michi-route"
        private static let casingLayerID = "michi-route-casing"
        private static let lineLayerID = "michi-route-line"

        weak var mapView: MLNMapView?

        /// The last intent, kept so `didFinishLoading` can honour it on the style
        /// that just arrived. Without this, a route set while the style was loading
        /// would stay invisible until some unrelated view state changed.
        private var route: Route?
        private var isNavigating = false
        private var onLongPress: (CLLocationCoordinate2D) -> Void = { _ in }

        private var routeID: UUID?
        private var routeSource: MLNShapeSource?

        func update(
            route: Route?,
            isNavigating: Bool,
            onLongPress: @escaping (CLLocationCoordinate2D) -> Void,
            on map: MLNMapView
        ) {
            self.route = route
            self.isNavigating = isNavigating
            self.onLongPress = onLongPress

            show(route: route, on: map, style: map.style)
            followUser(isNavigating: isNavigating, on: map)
        }

        // MARK: Long press

        @objc func handleLongPress(_ gesture: UILongPressGestureRecognizer) {
            guard gesture.state == .began, let map = mapView else { return }
            let point = gesture.location(in: map)
            onLongPress(map.convert(point, toCoordinateFrom: map))
        }

        // MARK: Style

        func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
            // A freshly loaded style has none of our layers. Forget the cached source
            // and route id, then put both back: the shape goes on this style, and the
            // camera follows the trip again if it was following before the reload.
            routeSource = nil
            routeID = nil
            show(route: route, on: mapView, style: style)
            followUser(isNavigating: isNavigating, on: mapView)
        }

        // MARK: Route line

        private func show(route: Route?, on map: MLNMapView, style: MLNStyle?) {
            guard let route else {
                routeSource?.shape = nil
                routeID = nil
                return
            }
            guard route.id != routeID else { return }
            // Not loaded yet, or a trip with nothing to draw: leave routeID unset so
            // the next update — or the style finishing — retries instead of skipping.
            guard route.shape.count > 1, let style else { return }
            routeID = route.id

            var coordinates = route.shape
            let line = MLNPolyline(coordinates: &coordinates, count: UInt(coordinates.count))

            // Reuse the source when this style already carries one. `addSource` with a
            // duplicate identifier throws, and the style reload path is exactly where a
            // stale coordinator could try it.
            if let existing = style.source(withIdentifier: Self.routeSourceID) as? MLNShapeSource {
                existing.shape = line
                routeSource = existing
                addLayers(to: style, source: existing)
            } else if let source = routeSource {
                source.shape = line
                addLayers(to: style, source: source)
            } else {
                let source = MLNShapeSource(identifier: Self.routeSourceID, shape: line, options: nil)
                style.addSource(source)
                routeSource = source
                addLayers(to: style, source: source)
            }

            if !isFollowing(map) {
                // Frame the trip the plain way: centre of the route's bounding box at a
                // city zoom. Less tidy than fitting the bounds exactly, and one fewer
                // API whose behaviour I cannot check here.
                let latitudes = route.shape.map(\.latitude)
                let longitudes = route.shape.map(\.longitude)
                if let minLat = latitudes.min(), let maxLat = latitudes.max(),
                   let minLon = longitudes.min(), let maxLon = longitudes.max() {
                    let centre = CLLocationCoordinate2D(
                        latitude: (minLat + maxLat) / 2,
                        longitude: (minLon + maxLon) / 2
                    )
                    map.setCenter(centre, zoomLevel: 12.5, animated: false)
                }
            }
        }

        /// Casing under the line, then the line. Each is added only if this style does
        /// not already have it, so a repeated style load cannot stack duplicates or
        /// throw on a duplicate layer identifier.
        private func addLayers(to style: MLNStyle, source: MLNShapeSource) {
            // Casing: the route has to read over a road of the same width, and a
            // single line disappears into a junction.
            if style.layer(withIdentifier: Self.casingLayerID) == nil {
                let casing = MLNLineStyleLayer(identifier: Self.casingLayerID, source: source)
                casing.lineColor = NSExpression(forConstantValue: UIColor(Theme.bg))
                casing.lineWidth = NSExpression(forConstantValue: 11)
                casing.lineJoin = NSExpression(forConstantValue: "round")
                casing.lineCap = NSExpression(forConstantValue: "round")
                style.addLayer(casing)
            }

            if style.layer(withIdentifier: Self.lineLayerID) == nil {
                let layer = MLNLineStyleLayer(identifier: Self.lineLayerID, source: source)
                layer.lineColor = NSExpression(forConstantValue: UIColor(Theme.route))
                layer.lineWidth = NSExpression(forConstantValue: 7)
                layer.lineJoin = NSExpression(forConstantValue: "round")
                layer.lineCap = NSExpression(forConstantValue: "round")
                style.addLayer(layer)
            }
        }

        // MARK: Camera

        private func followUser(isNavigating: Bool, on map: MLNMapView) {
            guard isNavigating else {
                if map.userTrackingMode != .none { map.userTrackingMode = .none }
                return
            }
            // Zoom is set when tracking starts, not on every update: otherwise each
            // SwiftUI redraw would undo the driver's own pinch zoom mid-trip.
            if map.userTrackingMode != .followWithHeading {
                map.userTrackingMode = .followWithHeading
                map.setZoomLevel(16.5, animated: false)
            }
        }

        private func isFollowing(_ map: MLNMapView) -> Bool {
            map.userTrackingMode != .none
        }
    }
}
