# Sideloading Koro Maps with a free Apple ID

Personal build, not App Store. Every step below uses free tools and a free Apple ID.

## Get the IPA

The **iOS unsigned IPA** workflow builds the IPA and publishes it with a download page on
GitHub Pages: `https://<owner>.github.io/<repo>/`, with the file `KoroMaps-unsigned.ipa`. The
repository owner must set Settings → Pages → Build and deployment → Source to **GitHub
Actions** once before the first run. The workflow run also keeps a dated copy as the
`koromaps-unsigned-ipa` artifact for 14 days. The page source is in `site/`; see
`site/README.md`.

## What a free account gives you — and what it takes away

Apple's own account page, for a personal team:

| Limit | Value |
|---|---|
| Provisioning profile lifetime | **7 days** (168 hours from issue) |
| App IDs registerable | 10, each expiring after 7 days |
| Devices | 3, each expiring after 7 days |
| Apps installed per device | 3 |
| SideStore, in practice | 3 apps *including SideStore itself*, 10 different apps per week |

Capabilities a free team cannot sign, and which Koro Maps therefore does not request:

| Capability | What Koro Maps loses |
|---|---|
| Push notifications | No server-pushed alerts while suspended. Everything is detected in-process, which is what offline-first already needed |
| CarPlay | No in-car screen. Phone mounted on the dash |
| App Groups | No shared container with a widget or extension |
| iCloud / Sign in with Apple / In-App Purchase | No cloud sync. Settings and packs move by export/import |

What a free team **can** sign, and Koro Maps depends on: **Background Modes → location**.
That is what keeps guidance running with the screen locked.

## Before anything: Developer Mode

iOS 16 and later refuse to run sideloaded apps unless developer mode is on.

1. Settings → Privacy & Security → **Developer Mode** → On.
2. Restart when prompted.
3. After the restart, confirm the toggle is still on and tap **Turn On**.

If the toggle is missing, connect the phone to a Mac running Xcode once; the menu
appears after Xcode has seen the device.

## Option A — SideStore (recommended: no computer after setup)

Refreshes on the phone itself, which is the only way a 7-day cycle is tolerable.

1. On a computer, install **AltServer** (macOS or Windows) and the **LocalDevVPN** app
   from the App Store on the phone.
2. Generate a pairing file with **JitterbugPair** (or use SideStore's own pairing flow),
   and import it into LocalDevVPN.
3. Install SideStore onto the phone using AltServer → Install SideStore, signed with
   your Apple ID.
4. On the phone: Settings → General → VPN & Device Management → trust your Apple ID.
5. Open SideStore → sign in with the same Apple ID → **My Apps** → `+` → choose the
   `KoroMaps-unsigned.ipa` from Files.
6. Turn on LocalDevVPN. SideStore now refreshes installed apps on-device, over Wi-Fi,
   without a computer.

The catch: refresh needs LocalDevVPN on and network access at some point in the week.
Do it on Wi-Fi at home, not on a mountain.

## Option B — AltStore Classic (a computer on the same Wi-Fi)

1. Install AltServer on a Mac or PC that stays on.
2. AltServer menu → Install Mail Plugin (macOS), then Install AltStore → your device.
3. Trust the developer profile on the phone (Settings → General → VPN & Device
   Management).
4. Open AltStore → My Apps → `+` → select `KoroMaps-unsigned.ipa`.
5. Keep AltServer running on the same Wi-Fi as the phone. AltStore refreshes in the
   background; if it misses, open AltStore and pull to refresh.

## Option C — Sideloadly (a computer every time)

Simplest one-off, worst weekly ergonomics.

1. Install Sideloadly on the computer.
2. Connect the iPhone by cable, or enable Wi-Fi install.
3. Drag `KoroMaps-unsigned.ipa` in, enter your Apple ID, click Start.
4. Trust the profile on the phone.
5. Leave Sideloadly running if you want its automatic refresh; otherwise repeat weekly.

## Option D — Xcode (the development path)

With the phone connected and a team selected:

```bash
cd ios && xcodegen generate
xcodebuild -project KoroMaps.xcodeproj -scheme Koro Maps \
  -destination 'platform=iOS,name=Your iPhone' \
  -allowProvisioningUpdates DEVELOPMENT_TEAM=YOURTEAMID build
```

Xcode installs it; no IPA needed. Repeat weekly. Best for iterating, not for daily use.

## The 7-day clock, and automating it

Nothing extends a free profile past 7 days. What differs is where the re-signing runs:

| Tool | After setup | Refresh trigger |
|---|---|---|
| SideStore | No computer | On-device, needs LocalDevVPN + Wi-Fi |
| AltStore Classic | Computer on the same Wi-Fi | AltServer |
| Sideloadly | Computer running | Its refresh daemon |
| Xcode | Mac + cable | You, weekly |
| Paid Developer Program ($99/yr) | — | About once a year |

Practical routine: refresh on the same day each week (Sunday evening, say) while the
phone charges on Wi-Fi. Koro Maps shows the expiry date and a countdown in Settings → This
build, read from the embedded provisioning profile, so the app tells you before iOS
does.

If you are in the EU, Japan or Brazil, **AltStore PAL** is a marketplace option where
sideloaded apps do not expire — worth checking before committing to a weekly ritual.

## When the app expires

Symptom: tapping the icon shows a brief launch then closes, or iOS says the developer
can no longer be verified. The app is intact; the signature is not.

1. Do **not** delete the app. Deleting removes its container, which is where the region
   packs and settings live.
2. Re-sign and install over the top with the **same bundle ID** — SideStore `+`, AltStore
   `+`, Sideloadly with the new IPA. The container is preserved.
3. Open Koro Maps and check Settings → Region packs: the pack should still be there with its
   size. If it is, you lost nothing.
4. If you did have to delete and reinstall: Settings → Region packs → Import, and pick
   the pack you exported to Files (Koro Maps → Koro Maps Export).

Koro Maps' own protections: packs live in Application Support, not the bundle; deleting a
pack requires a confirmation that names it and its size; export writes a copy to the
Files-visible folder.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| "Unable to Verify App" | profile expired or not trusted | re-sign; trust the profile in VPN & Device Management |
| Install fails with "maximum App ID limit" | 10 App IDs used this week | wait for the 7-day window, or use another Apple ID |
| Install fails with "maximum number of apps" | 3 apps already installed | remove one (export its data first) |
| App opens but the map is empty | no pack, or a pack without a basemap | import a pack with `basemap.pmtiles`; the map screen says which is missing |
| "No route found" | tiles missing or the point is outside the pack | re-import the pack; check the destination is inside `bounds` |
| Guidance stops when the screen locks | location permission is "While Using", not "Always" | iOS Settings → Koro Maps → Location → Always |
| Voice silent | phone on silent, or spoken directions off | Settings → Guidance; note that `.playback` audio ignores the mute switch |
