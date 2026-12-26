"""Browser location fix part 4: the geolocation watch effect in MapScreen.tsx."""
from pathlib import Path


def edit(path: str, pairs: list[tuple[str, str]]) -> None:
    p = Path(path)
    text = p.read_text(encoding="utf-8")
    for old, new in pairs:
        n = text.count(old)
        if n != 1:
            raise SystemExit(f"{path}: anchor found {n} times:\n{old[:120]}")
        text = text.replace(old, new)
    p.write_text(text, encoding="utf-8")


OLD = '''  // The browser's position: the "you are here" dot, the default route start and the
  // distances in search. Without a precise fix the start falls back to Melbourne CBD.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    let alive = true;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        if (!alive) return;
        // Ask for GPS precision and ignore vague network or cell fixes. A fix that could be
        // hundreds of metres out must not put the blue dot in the wrong street or river, or
        // become a route start that has no road on its side of the water.
        if (!isPreciseLocationFix(p.coords.accuracy)) return;
        const next: LngLat = [p.coords.longitude, p.coords.latitude];
        const prev = myLocRef.current;
        // Small GPS shifts should not redraw the map or move the default start.
        if (prev && metresBetween(prev, next) < 15) return;
        myLocRef.current = next;
        setMyLoc(next);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
'''

NEW = '''  // The browser's position: the "you are here" dot, the default route start and the
  // distances in search. A laptop or desktop browser often gives a Wi-Fi fix 100 m or
  // more wide; it is used all the same. Without any fix the start falls back to Melbourne CBD.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    let alive = true;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        if (!alive) return;
        const { latitude, longitude, accuracy } = p.coords;
        const next: LngLat = [longitude, latitude];
        if (!isUsableLocationFix(latitude, longitude, accuracy)) return;
        setLocError(null);
        const prev = myLocRef.current;
        // Small shifts should not redraw the map or move the default start; with a vague
        // fix, ignore moves smaller than half its accuracy radius.
        const minMove = Math.max(15, (Number.isFinite(accuracy) ? accuracy : 0) / 2);
        if (prev && metresBetween(prev, next) < minMove) return;
        myLocRef.current = next;
        setMyLoc(next);
      },
      (e) => {
        if (!alive) return;
        setLocError(e.code === 1 ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
'''

edit('client/src/screens/MapScreen.tsx', [(OLD, NEW)])
print('loc_4 ok')
