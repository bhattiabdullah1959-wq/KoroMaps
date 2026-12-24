import Combine
import CoreLocation
import Foundation

/// Location for driving: continuous, high accuracy, and explicitly allowed to keep
/// running when the screen locks or the app is backgrounded.
///
/// The whole navigation feature depends on `allowsBackgroundLocationUpdates`, which
/// is available to a free Apple ID through the `location` background mode. Nothing
/// here uses push notifications or CarPlay, neither of which a free team can sign.
final class LocationService: NSObject, ObservableObject {

    @Published private(set) var location: CLLocation?
    @Published private(set) var heading: CLHeading?
    @Published private(set) var authorization: CLAuthorizationStatus = .notDetermined
    @Published private(set) var lastError: String?
    @Published private(set) var isNavigating = false

    /// Called for every usable fix while navigating.
    var onFix: ((CLLocation) -> Void)?

    private let manager = CLLocationManager()

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBestForNavigation
        manager.activityType = .automotiveNavigation
        // A pause in a car park would drop guidance exactly when the driver resumes.
        manager.pausesLocationUpdatesAutomatically = false
        manager.distanceFilter = 5
        authorization = manager.authorizationStatus
        if authorization == .authorizedAlways || authorization == .authorizedWhenInUse {
            manager.startUpdatingLocation()
        }
    }

    var hasPermission: Bool {
        authorization == .authorizedAlways || authorization == .authorizedWhenInUse
    }

    var isDenied: Bool {
        authorization == .denied || authorization == .restricted
    }

    func requestPermission() {
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestAlwaysAuthorization()
        case .authorizedWhenInUse:
            // Upgrading to Always is what keeps guidance alive on a locked screen.
            manager.requestAlwaysAuthorization()
        default:
            break
        }
    }

    func startUpdates() {
        manager.startUpdatingLocation()
        manager.startUpdatingHeading()
    }

    /// Turns on the background-capable mode. Set only while a trip is active: the
    /// blue status-bar indicator is a promise to the user, not a default.
    func beginNavigation() {
        guard hasPermission else { return }
        isNavigating = true
        manager.allowsBackgroundLocationUpdates = true
        manager.showsBackgroundLocationIndicator = true
        manager.startUpdatingLocation()
        manager.startUpdatingHeading()
    }

    func endNavigation() {
        isNavigating = false
        manager.allowsBackgroundLocationUpdates = false
        manager.showsBackgroundLocationIndicator = false
        manager.stopUpdatingHeading()
    }
}

extension LocationService: CLLocationManagerDelegate {

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        DispatchQueue.main.async {
            self.authorization = status
            if status == .authorizedAlways || status == .authorizedWhenInUse {
                manager.startUpdatingLocation()
            }
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let fix = locations.last, fix.horizontalAccuracy >= 0, fix.horizontalAccuracy < 50 else { return }
        DispatchQueue.main.async {
            self.location = fix
            if self.isNavigating { self.onFix?(fix) }
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
        DispatchQueue.main.async { self.heading = newHeading }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // CLError is a struct, not an NSError subclass, so read the sentence from Error.
        let message = error.localizedDescription
        DispatchQueue.main.async { self.lastError = message }
    }
}
