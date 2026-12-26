"""Browser location fix part 5."""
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
    ('  const applyStart = useCallback((place: Destination | null) => {\n    const next: LngLat = place ? [place.lng, place.lat] : (myLocRef.current ?? ORIGIN);\n', '  const applyStart = useCallback((place: Destination | null) => {\n    const loc = myLocRef.current;\n    const locUsable = loc != null && insideRoadCoverage({ lng: loc[0], lat: loc[1] });\n    const next: LngLat = place ? [place.lng, place.lat] : locUsable && loc ? loc : ORIGIN;\n'),
    ('                    {!savedPlaces.home && !savedPlaces.work && (\n                      <p className="chips-hint">\n                        No saved places yet. Add Home and Work once and they appear here, on every route.\n                      </p>\n                    )}\n', '                    {!savedPlaces.home && !savedPlaces.work && (\n                      <p className="chips-hint">\n                        No saved places yet. Add Home and Work once and they appear here, on every route.\n                      </p>\n                    )}\n                    {locError && !myLoc && (\n                      <p className="chips-hint" role="status">\n                        {locError === \'denied\'\n                          ? \'Location is blocked for this site. Allow location in your browser, then reload to start from where you are.\'\n                          : \'Your location is not known yet. Check that location is on in this device, then reload.\'}\n                      </p>\n                    )}\n'),
])
print('loc_5 ok')
