"""Map pin fix: the drive sheet header shows the pin's distance from the start, not 0 m."""
from pathlib import Path

p = Path('client/src/screens/MapScreen.tsx')
text = p.read_text(encoding='utf-8')
old = """    const pin = pinDestination(mapLabels, lngLat);
    if (pickingStart) { applyStart(pin); return; }
    chooseDestination(pin);
"""
new = """    const pin = pinDestination(mapLabels, lngLat);
    if (pickingStart) { applyStart(pin); return; }
    // Work out the distance from the current start point, so the plan header reads
    // "Pin on the map \u00b7 12 km from you" instead of "0 m from you".
    chooseDestination({ ...pin, distance: metresBetween(originRef.current, lngLat) });
"""
if text.count(old) != 1:
    raise SystemExit('anchor not found once')
p.write_text(text.replace(old, new), encoding='utf-8')
print('pin ok')
