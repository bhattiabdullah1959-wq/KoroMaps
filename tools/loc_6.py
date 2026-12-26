"""Browser location fix part 6."""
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


edit('client/tests/map.test.ts', [
    ("import { compassAngle, formatDistance, isPreciseLocationFix, scaleBar } from '../src/data/geo.ts';", "import { compassAngle, formatDistance, isUsableLocationFix, scaleBar } from '../src/data/geo.ts';"),
    ("test('only a reasonably precise browser fix is shown as your position', () => {\n  assert.equal(isPreciseLocationFix(5), true);\n  assert.equal(isPreciseLocationFix(50), true);\n  assert.equal(isPreciseLocationFix(51), false);\n  assert.equal(isPreciseLocationFix(1200), false, 'a network fix 1.2 km wide is not a street position');\n  assert.equal(isPreciseLocationFix(null), true, 'a browser that omits accuracy is trusted');\n  assert.equal(isPreciseLocationFix(undefined), true);\n  assert.equal(isPreciseLocationFix(Number.NaN), false);\n  assert.equal(isPreciseLocationFix(80, 100), true);\n});\n", "test('a browser fix is used as your position at any accuracy', () => {\n  assert.equal(isUsableLocationFix(-37.8136, 144.9631, 5), true);\n  assert.equal(isUsableLocationFix(-37.8136, 144.9631, 1200), true, 'a Wi-Fi fix 1.2 km wide is still used');\n  assert.equal(isUsableLocationFix(-37.8136, 144.9631, 9000), true);\n  assert.equal(isUsableLocationFix(-37.8136, 144.9631, null), true, 'a browser that omits accuracy is trusted');\n  assert.equal(isUsableLocationFix(-37.8136, 144.9631), true);\n  assert.equal(isUsableLocationFix(Number.NaN, 144.9631, 10), false);\n  assert.equal(isUsableLocationFix(-37.8136, Number.POSITIVE_INFINITY, 10), false);\n  assert.equal(isUsableLocationFix(-37.8136, 144.9631, Number.NaN), false);\n  assert.equal(isUsableLocationFix(0, 0, 10), false, 'an empty fix is not a place');\n  assert.equal(isUsableLocationFix(95, 144.9631, 10), false);\n  assert.equal(isUsableLocationFix(-37.8136, 181, 10), false);\n});\n"),
])
print('loc_6 ok')
