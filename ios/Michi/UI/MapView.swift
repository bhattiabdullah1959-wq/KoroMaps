import CoreLocation
import MapLibre
import SwiftUI

/// The map, wrapped for SwiftUI.
///
/// The basemap comes from the active pack as a local PMTiles archive, so nothing here
/// touches the network. The route line and the puck are added once the style is ready;
/// a reroute replaces the shape rather than tearing the map down.
struct MapView: UIViewRepresentable {

    let styleURL: URL?
    let route: Route?
    let isNavigating: Bool
    let onLongPress: (CLLocationCoordinate2D) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onLongPress: onLongPress) }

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
        return map
    }

    func updateUIView(_ map: MLNMapView, context: Context) {
        context.coordinator.onLongPress = onLongPress

        if map.styleURL?.path != styleURL?.path {
            map.styleURL = styleURL
        }
        context.coordinator.show(route: route, on: map)
        context.coordinator.followUser(isNavigating: isNavigating, on: map)
    }

    final class Coordinator: NSObject, MLNMapViewDelegate {

        weak var mapView: MLNMapView?
        var onLongPress: (CLLocationCoordinate2D) -> Void

        private var routeID: UUID?
        private var routeSource: MLNShapeSource?

        init(onLongPress: @escaping (CLLocationCoordinate2D) -> Void) {
            self.onLongPress = onLongPress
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
            // so the next update re-adds the route line and its casing to this style.
            routeSource = nil
            routeID = nil
        }

        // MARK: Route line

        func show(route: Route?, on map: MLNMapView) {
            guard let route else {
                if let source = routeSource { source.shape = nil }
                routeID = nil
                return
            }
            guard route.id != routeID else { return }
            // Only remember the route once it is actually on the map: if the style is
            // not loaded yet this must retry on the next update, not skip it forever.
            guard route.shape.count > 1, let style = map.style else { return }
            routeID = route.id
            var coordinates = route.shape
            let line = MLNPolyline(coordinates: &coordinates, count: UInt(coordinates.count))

            if let source = routeSource {
                source.shape = line
            } else {
                let source = MLNShapeSource(identifier: "michi-route", shape: line, options: nil)
                style.addSource(source)
                routeSource = source

                // Casing under the line: the route has to read over a road of the same
                // width, and a single line disappears into a junction.
                let casing = MLNLineStyleLayer(identifier: "michi-route-casing", source: source)
                casing.lineColor = NSExpression(forConstantValue: UIColor(Theme.bg))
                casing.lineWidth = NSExpression(forConstantValue: 11)
                casing.lineJoin = NSExpression(forConstantValue: "round")
                casing.lineCap = NSExpression(forConstantValue: "round")
                style.addLayer(casing)

                let layer = MLNLineStyleLayer(identifier: "michi-route-line", source: source)
                layer.lineColor = NSExpression(forConstantValue: UIColor(Theme.route))
                layer.lineWidth = NSExpression(forConstantValue: 7)
                layer.lineJoin = NSExpression(forConstantValue: "round")
                layer.lineCap = NSExpression(forConstantValue: "round")
                style.addLayer(layer)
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

        // MARK: Camera

        func followUser(isNavigating: Bool, on map: MLNMapView) {
            guard isNavigating else {
                if map.userTrackingMode != .none { map.userTrackingMode = .none }
                return
            }
            if map.userTrackingMode != .followWithHeading {
                map.userTrackingMode = .followWithHeading
            }
            map.setZoomLevel(16.5, animated: false)
        }

        private func isFollowing(_ map: MLNMapView) -> Bool {
            map.userTrackingMode != .none
        }
    }
}
