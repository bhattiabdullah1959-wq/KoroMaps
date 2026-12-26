"""Browser location fix part 1."""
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


edit('client/src/data/geo.ts', [
    ('/**\n * a browser fix is only shown as "you are here" when its accuracy radius is this small.\n * Network, Wi-Fi and cell-tower fixes can be hundreds of metres or kilometres out, which\n * would put the blue dot and the route start on the wrong street or in a river.\n */\nexport const MAX_ME_ACCURACY_M = 50;\n\n/** True when a reported position accuracy is precise enough to show as the device spot. */\nexport function isPreciseLocationFix(accuracyM: number | null | undefined, maxM = MAX_ME_ACCURACY_M): boolean {\n  if (accuracyM == null) return true;\n  if (!Number.isFinite(accuracyM)) return false;\n  return accuracyM <= maxM;\n}\n', '/**\n * Browser position fixes are used at any accuracy. On a laptop or desktop the position\n * often comes from Wi-Fi and can be 100 m or more wide; a vague fix is still better than\n * none. A fix is rejected only when its numbers are missing or out of range.\n */\nexport function isUsableLocationFix(lat: number, lng: number, accuracyM?: number | null): boolean {\n  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;\n  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;\n  if (lat === 0 && lng === 0) return false;\n  if (accuracyM != null && !Number.isFinite(accuracyM)) return false;\n  return true;\n}\n'),
])
print('loc_1 ok')
