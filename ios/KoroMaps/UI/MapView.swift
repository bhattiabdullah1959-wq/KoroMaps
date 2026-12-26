import CoreLocation
import MapLibre
import Metal
import SwiftUI
import UIKit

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
///
/// MapLibre Native on iOS renders with Metal only. A simulator whose host has no Metal
/// GPU (for example a macOS VM on Linux) cannot create an `MLNMapView`: it aborts with
/// `std::bad_alloc`. In that case the map is replaced by the same asphalt ground the
/// no-pack fallback draws, so the rest of the app still opens and the unit tests can
/// run. Phones all have Metal and get the real map.
struct MapView: View {

    /// A one-shot request to move the camera to a point. The id is what makes a second
    /// tap on the same place count as a new request.
    struct CentreRequest {
        let id: Int
        let coordinate: CLLocationCoordinate2D
    }

    let styleURL: URL?
    let route: Route?
    let isNavigating: Bool
    let centre: CentreRequest?
    let onLongPress: (CLLocationCoordinate2D) -> Void

    var body: some View {
        if MTLCreateSystemDefaultDevice() != nil {
            MapCanvas(
                styleURL: styleURL,
                route: route,
                isNavigating: isNavigating,
                centre: centre,
                onLongPress: onLongPress
            )
        } else {
            ZStack {
                Theme.mapGround
                VStack(spacing: Theme.s2) {
                    Image(systemName: "map")
                        .font(.system(size: 24, weight: .medium))
                        .accessibilityHidden(true)
                    Text("The map needs a Metal GPU. Run Koro Maps on an iPhone to see the map.")
                        .font(Typography.caption)
                        .multilineTextAlignment(.center)
                }
                .foregroundStyle(Theme.textMuted)
                .padding(Theme.s6)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

private struct MapCanvas: UIViewRepresentable {

    let styleURL: URL?
    let route: Route?
    let isNavigating: Bool
    let centre: MapView.CentreRequest?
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
            centre: centre,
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
            centre: centre,
            onLongPress: onLongPress,
            on: map
        )
    }

    final class Coordinator: NSObject, MLNMapViewDelegate {

        private static let routeSourceID = "michi-route"

        /// Casing first, line on top: the route has to read over a road of the same
        /// width, and a single line disappears into a junction.
        private static let routeLayers: [(id: String, colour: UIColor, width: Double)] = [
            ("michi-route-casing", UIColor(Theme.bg), 11),
            ("michi-route-line", UIColor(Theme.route), 7),
        ]

        weak var mapView: MLNMapView?

        /// The last intent, kept so `didFinishLoading` can honour it on the style
        /// that just arrived. Without this, a route set while the style was loading
        /// would stay invisible until some unrelated view state changed.
        private var route: Route?
        private var isNavigating = false
        private var onLongPress: (CLLocationCoordinate2D) -> Void = { _ in }

        private var routeID: UUID?
        private var lastCentreID: Int?

        func update(
            route: Route?,
            isNavigating: Bool,
            centre: MapView.CentreRequest?,
            onLongPress: @escaping (CLLocationCoordinate2D) -> Void,
            on map: MLNMapView
        ) {
            self.route = route
            self.isNavigating = isNavigating
            self.onLongPress = onLongPress

            show(route: route, on: map, style: map.style)
            followUser(isNavigating: isNavigating, on: map)
            centreIfRequested(centre, on: map)
        }

        /// One re-centre per request. Not a tracking mode: after this the map stays
        /// where it was put, so a pan is not fought by the next update.
        private func centreIfRequested(_ centre: MapView.CentreRequest?, on map: MLNMapView) {
            guard let centre, centre.id != lastCentreID else { return }
            lastCentreID = centre.id
            map.setCenter(centre.coordinate, zoomLevel: 16, animated: true)
        }

        // MARK: Long press

        @objc func handleLongPress(_ gesture: UILongPressGestureRecognizer) {
            guard gesture.state == .began, let map = mapView else { return }
            let point = gesture.location(in: map)
            onLongPress(map.convert(point, toCoordinateFrom: map))
        }

        // MARK: Style

        func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
            // A freshly loaded style has none of our layers. Forget the route id so the
            // shape is put on this style, and follow the trip again if it was following
            // before the reload.
            routeID = nil
            show(route: route, on: mapView, style: style)
            followUser(isNavigating: isNavigating, on: mapView)
        }

        // MARK: Route line

        private func show(route: Route?, on map: MLNMapView, style: MLNStyle?) {
            guard let route else {
                // Clearing the shape is enough: the source and its layers stay on the
                // style for the next trip.
                (style?.source(withIdentifier: Self.routeSourceID) as? MLNShapeSource)?.shape = nil
                routeID = nil
                return
            }
            guard route.id != routeID else { return }
            // Not loaded yet, or a trip with nothing to draw: leave routeID unset so
            // the next update — or the style finishing — retries instead of skipping.
            guard route.shape.count > 1, let style else { return }
            routeID = route.id

            // Looked up on the style rather than cached: the style is replaced when the
            // pack changes, and `addSource` with a duplicate id throws.
            let source: MLNShapeSource
            if let existing = style.source(withIdentifier: Self.routeSourceID) as? MLNShapeSource {
                source = existing
            } else {
                source = MLNShapeSource(identifier: Self.routeSourceID, shape: nil, options: nil)
                style.addSource(source)
            }

            let coordinates = route.shape
            source.shape = MLNPolyline(coordinates: coordinates, count: UInt(coordinates.count))
            addLayers(to: style, source: source)

            if map.userTrackingMode == .none {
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

        /// Each layer is added only when this style does not already have it, so a
        /// repeated style load cannot stack duplicates or throw on a duplicate id.
        private func addLayers(to style: MLNStyle, source: MLNShapeSource) {
            for spec in Self.routeLayers where style.layer(withIdentifier: spec.id) == nil {
                let layer = MLNLineStyleLayer(identifier: spec.id, source: source)
                layer.lineColor = NSExpression(forConstantValue: spec.colour)
                layer.lineWidth = NSExpression(forConstantValue: spec.width)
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

    }
}
