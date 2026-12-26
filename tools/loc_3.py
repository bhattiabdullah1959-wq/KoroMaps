"""Browser location fix part 3."""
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


edit('client/src/screens/MapScreen.tsx', [
    ('  const origin = useMemo<LngLat>(\n    () => (startPlace ? [startPlace.lng, startPlace.lat] : myLoc ?? ORIGIN),\n    [startPlace, myLoc],\n  );\n  const originRef = useRef<LngLat>(origin);\n  originRef.current = origin;\n  /** "My location", "Melbourne CBD" (no location permission yet) or the chosen place name. */\n  const originLabel = startPlace ? startPlace.name : myLoc ? \'My location\' : \'Melbourne CBD\';\n  const startIsMyLocation = !startPlace && myLoc != null;\n', '  /** The browser position is the default start only when it is inside the mapped roads. */\n  const myLocInCoverage = myLoc != null && insideRoadCoverage({ lng: myLoc[0], lat: myLoc[1] });\n  const origin = useMemo<LngLat>(\n    () => (startPlace ? [startPlace.lng, startPlace.lat] : myLocInCoverage && myLoc ? myLoc : ORIGIN),\n    [startPlace, myLoc, myLocInCoverage],\n  );\n  const originRef = useRef<LngLat>(origin);\n  originRef.current = origin;\n  /** "My location", "Melbourne CBD" (no usable location yet) or the chosen place name. */\n  const originLabel = startPlace ? startPlace.name : myLocInCoverage ? \'My location\' : \'Melbourne CBD\';\n  const startIsMyLocation = !startPlace && myLocInCoverage;\n'),
])
print('loc_3 ok')
