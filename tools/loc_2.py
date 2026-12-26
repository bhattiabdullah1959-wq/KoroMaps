"""Browser location fix part 2."""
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
    ("import { compassAngle, formatDistance, formatDuration, isPreciseLocationFix, metresBetween, type LngLat } from '../data/geo';", "import { compassAngle, formatDistance, formatDuration, isUsableLocationFix, metresBetween, type LngLat } from '../data/geo';"),
    ('  const [myLoc, setMyLoc] = useState<LngLat | null>(null);\n  const myLocRef = useRef<LngLat | null>(myLoc);\n  myLocRef.current = myLoc;\n', "  const [myLoc, setMyLoc] = useState<LngLat | null>(null);\n  const myLocRef = useRef<LngLat | null>(myLoc);\n  myLocRef.current = myLoc;\n  /** Why the browser has not given a position yet: permission blocked, or none available. */\n  const [locError, setLocError] = useState<'denied' | 'unavailable' | null>(null);\n"),
])
print('loc_2 ok')
