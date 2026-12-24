# iOS tools on Linux

The iOS app is written for a Mac, but most of its report queue runs anywhere. These
tools work on Linux:

- `linux-probe.sh` runs `KoroMapsTests/ReportOutboxTests.swift` without a Mac, Xcode or a
  simulator.
- `make-app-icon.py` draws the app icon and checks the committed one.
- `check-workflow.py` checks the job graph in `.github/workflows/ios-ipa.yml`.

## Run the report tests on Linux

1. Install Swift 6.2 for Linux (Ubuntu 24.04 tarball from swift.org):

   ```sh
   curl -LO https://download.swift.org/swift-6.2-release/ubuntu2404/swift-6.2-RELEASE/swift-6.2-RELEASE-ubuntu24.04.tar.gz
   mkdir -p /tmp/swift && tar -xzf swift-6.2-RELEASE-ubuntu24.04.tar.gz -C /tmp/swift --strip-components=1
   export PATH=/tmp/swift/usr/bin:$PATH
   ```

2. Run the probe from the repository root:

   ```sh
   ios/tools/linux-probe.sh
   ```

Pass the usual `swift test` arguments to narrow the run, for example
`ios/tools/linux-probe.sh --filter Unreadable`.

## What it builds

The script makes a throwaway Swift package in a temporary folder. It copies four app
files and the test file, and adds a small `CoreLocation` stub for the two types they
use. The copies are the real sources, so the probe cannot pass on a copy that has
drifted from `ios/KoroMaps/`.

The probe does not check SwiftUI, MapKit, background location, signing or anything
that needs the iOS SDK. Those still need a Mac, or the `compile` job in
`.github/workflows/ios-ipa.yml`.
