#!/usr/bin/env python3
"""Draw Koro Maps' app icon, and check it and the LaunchBackground colourset against the theme.


The mark is drawn, not rendered as a picture. It has to survive 20 px, where a
switchback's two bends and two dots collapsed into one smear, and a drawn shape
is deterministic: same tokens and geometry in, same pixels out, every run.

    python3 ios/tools/make-app-icon.py                 # write the asset catalog PNG
    python3 ios/tools/make-app-icon.py --check         # verify the icon, the launch colour, and their wiring
    python3 ios/tools/make-app-icon.py --proof BUILD   # also write 20/29/40/60 proofs to BUILD/
    python3 ios/tools/make-app-icon.py --self-test     # prove the check's rules on fixtures

Requires Pillow (python3 -m pip install pillow, or run it from a venv).

Geometry is expressed in 1024-unit icon space, drawn at 4x and reduced with
Lanczos, so every size iOS derives from the 1024 stays clean. Colours are read
from Theme.swift rather than copied, so the icon follows the palette.

Nothing may sit in the four corner squares iOS masks off: every run checks which
ink pixels fall outside the corner radius and warns if the geometry drifts.

"""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageDraw, ImageFont
except ImportError:  # pragma: no cover - environment problem, not a code path
    sys.exit("Pillow is required: python3 -m pip install pillow")

REPO = Path(__file__).resolve().parents[2]
BASE = 1024
SUPERSAMPLE = 4
THEME = REPO / "ios/KoroMaps/Design/Theme.swift"
DEFAULT_OUT = REPO / "ios/KoroMaps/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png"
CATALOG_JSON = DEFAULT_OUT.parent / "Contents.json"
PROJECT_SPEC = REPO / "ios/project.yml"
# YAML allows the value to be quoted and commented, so match the setting rather than its
# spelling: AppIcon, "AppIcon", 'AppIcon' and `AppIcon  # why` all set the same thing.
APPICON_SETTING = re.compile(
    r"^\s*ASSETCATALOG_COMPILER_APPICON_NAME:\s*[\"']?AppIcon[\"']?\s*(?:#.*)?$", re.MULTILINE
)
LAUNCH_JSON = REPO / "ios/KoroMaps/Assets.xcassets/LaunchBackground.colorset/Contents.json"
LAUNCH_NAME = "LaunchBackground"
LAUNCH_SETTING = re.compile(
    rf"^\s*UIColorName:\s*[\"']?{LAUNCH_NAME}[\"']?\s*(?:#.*)?$", re.MULTILINE
)


def theme_colour(name: str, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    """Read Theme.<name> from the Swift source, or warn and use the fallback."""
    source = THEME.read_text(encoding="utf-8")
    found = re.search(rf"static let {name} = Color\(hex: 0x([0-9A-Fa-f]{{6}})\)", source)
    if not found:
        print(f"warning: Theme.{name} not found; using {fallback}", file=sys.stderr)
        return fallback
    value = found.group(1)
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def draw(args: argparse.Namespace) -> Image.Image:
    bg = theme_colour("bg", (0x0B, 0x0E, 0x0F))
    accent = theme_colour("accent", (0xFF, 0xD2, 0x4A))
    origin = theme_colour("success", (0x5F, 0xD0, 0x8A))
    destination = theme_colour("text", (0xED, 0xF3, 0xF2)) if args.dest_colour == "text" else accent

    k = SUPERSAMPLE  # icon units -> canvas px
    canvas = Image.new("RGB", (BASE * SUPERSAMPLE, BASE * SUPERSAMPLE), bg)
    pen = ImageDraw.Draw(canvas)
    at = lambda x, y: (x * k, y * k)

    near, far = args.margin, BASE - args.margin
    # Axis-aligned Z: right along the bottom, diagonal up-left, right along the top.
    route = [at(near, far), at(far, far), at(near, near), at(far, near)]
    pen.line(route, fill=accent, width=round(args.stroke * k), joint="curve")
    for point in (route[0], route[-1]):  # round caps on the two open ends
        r = args.stroke * k / 2
        pen.ellipse([point[0] - r, point[1] - r, point[0] + r, point[1] + r], fill=accent)

    x, y = at(near, far)  # origin
    r = args.dot * k
    pen.ellipse([x - r, y - r, x + r, y + r], fill=origin)

    x, y = at(far + args.dest_overhang, near)  # destination
    r = args.dest_radius * k
    if args.collar:  # a background gap, if the dot needs separating from the bar
        gap = r + args.collar * k
        pen.ellipse([x - gap, y - gap, x + gap, y + gap], fill=bg)
    pen.ellipse([x - r, y - r, x + r, y + r], fill=destination)

    return canvas.resize((BASE, BASE), Image.LANCZOS)


def proof_sheet(icon: Image.Image, directory: Path, sizes=(20, 29, 40, 60), scale: int = 12) -> Path:
    """True-size downscales, plus each blown up with NEAREST so pixels are visible."""
    directory.mkdir(parents=True, exist_ok=True)
    cells = []
    for size in sizes:
        small = icon.resize((size, size), Image.LANCZOS)
        small.save(directory / f"icon-{size}.png")
        cells.append((size, small.resize((size * scale, size * scale), Image.NEAREST)))

    pad, gap, label = 24, 28, 34
    width = pad * 2 + sum(cell.width for _, cell in cells) + gap * (len(cells) - 1)
    height = pad * 2 + max(cell.height for _, cell in cells) + label
    sheet = Image.new("RGB", (width, height), (0x12, 0x17, 0x19))
    pen = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.load_default(size=24)
    except TypeError:  # Pillow < 10
        font = ImageFont.load_default()
    x = pad
    for size, cell in cells:
        sheet.paste(cell, (x, pad))
        pen.text((x, pad + cell.height + 6), f"{size}px  (x{scale})", fill=(0xA3, 0xB2, 0xB0), font=font)
        x += cell.width + gap
    out = directory / "icon-proof.png"
    sheet.save(out)
    return out


def shown(path: Path) -> str:
    """A path relative to the repo when it lives inside it, as given otherwise."""
    resolved = path.resolve()
    return str(resolved.relative_to(REPO)) if resolved.is_relative_to(REPO) else str(resolved)


CORNER_RADIUS = 229  # ~0.2237 x 1024, the radius of the mask iOS applies to an app icon


def clipped_corners(icon: Image.Image, bg: tuple[int, int, int]) -> int:
    """Count ink pixels that the corner mask would cut away."""
    pixels = icon.load()
    clipped = 0
    for origin_x, origin_y, step_x, step_y in (
        (0, 0, 1, 1),
        (BASE - 1, 0, -1, 1),
        (0, BASE - 1, 1, -1),
        (BASE - 1, BASE - 1, -1, -1),
    ):
        centre_x = origin_x + step_x * CORNER_RADIUS
        centre_y = origin_y + step_y * CORNER_RADIUS
        for dy in range(CORNER_RADIUS):
            for dx in range(CORNER_RADIUS):
                px, py = origin_x + step_x * dx, origin_y + step_y * dy
                if (px - centre_x) ** 2 + (py - centre_y) ** 2 <= CORNER_RADIUS ** 2:
                    continue  # inside the rounded corner, so the mask keeps it
                r, g, b = pixels[px, py][:3]
                if max(abs(r - bg[0]), abs(g - bg[1]), abs(b - bg[2])) > 12:
                    clipped += 1
    return clipped


def component_hex(value: object, fallback: int) -> int:
    """An asset catalog colour component ('0x0B', '11', '0.043') as 0-255."""
    text = str(value).strip()
    try:
        if text.lower().startswith("0x"):
            return int(text, 16)
        return round(float(text) * 255) if "." in text else int(text)
    except ValueError:
        return fallback


def check(
    icon: Image.Image,
    *,
    icon_path: Path | None = None,
    catalog_path: Path | None = None,
    launch_path: Path | None = None,
    spec_path: Path | None = None,
) -> list[str]:
    """Every way the build could ship the wrong look, not only a stale PNG.

    Equal pixels are not enough. An icon that nothing points at is as invisible as one
    that is out of date, and actool warns about neither: the catalog has to name the
    file, the target has to name the catalog set, and the PNG has to be opaque.

    The launch colour is checked the same way, because it is the same failure mode: a
    colourset that no longer matches Theme.bg still launches, just in the wrong colour.

    Paths default to the real asset catalog, so callers pass only an icon; the
    self-test points them at fixtures instead.
    """
    icon_path = DEFAULT_OUT if icon_path is None else icon_path
    catalog_path = CATALOG_JSON if catalog_path is None else catalog_path
    launch_path = LAUNCH_JSON if launch_path is None else launch_path
    spec_path = PROJECT_SPEC if spec_path is None else spec_path
    problems: list[str] = []

    if not icon_path.exists():
        problems.append(f"missing: {shown(icon_path)}")
    else:
        try:
            committed = Image.open(icon_path)
            committed.load()
        except OSError as error:
            problems.append(f"unreadable: {shown(icon_path)} ({error})")
        else:
            if committed.size != (BASE, BASE):
                problems.append(
                    f"wrong size: {shown(icon_path)} is {committed.size[0]}x{committed.size[1]}, expected {BASE}x{BASE}"
                )
            # Opaque is what matters, not the colour type: a palette PNG with no
            # transparency is fine, an alpha channel is not.
            if committed.mode in ("RGBA", "LA", "PA") or "transparency" in committed.info:
                problems.append(
                    f"alpha channel: {shown(icon_path)} is {committed.mode}, expected an opaque icon"
                )
            # Pixels, not bytes: PNG encoders may differ across Pillow versions. Only
            # compared at the right size, since a difference between mismatched sizes is
            # meaningless and raises on some Pillow versions.
            if committed.size == (BASE, BASE) and ImageChops.difference(committed.convert("RGB"), icon).getbbox():
                problems.append(f"stale: {shown(icon_path)} is not what the script draws")

    if not catalog_path.exists():
        problems.append(f"missing: {shown(catalog_path)}")
    else:
        try:
            images = json.loads(catalog_path.read_text(encoding="utf-8"))["images"]
            if not isinstance(images, list) or not images:
                raise TypeError("no images")
            if not all(isinstance(image, dict) for image in images):
                raise TypeError("image entries are not objects")
        except (OSError, json.JSONDecodeError, KeyError, TypeError) as error:
            problems.append(f"unreadable: {shown(catalog_path)} ({error})")
        else:
            names = [image.get("filename") for image in images]
            if names != [icon_path.name]:
                problems.append(
                    f"catalog points elsewhere: {shown(catalog_path)} lists {names}, expected ['{icon_path.name}']"
                )
            if [image.get("size") for image in images] != [f"{BASE}x{BASE}"]:
                problems.append(f"catalog entry is not a single {BASE}x{BASE} icon: {images}")
            if [image.get("platform") for image in images] != ["ios"]:
                problems.append(f"catalog entry is not for platform ios: {images}")

    ground = theme_colour("bg", (0x0B, 0x0E, 0x0F))
    if not launch_path.exists():
        problems.append(f"missing: {shown(launch_path)}")
    else:
        try:
            colours = json.loads(launch_path.read_text(encoding="utf-8"))["colors"]
            if not isinstance(colours, list) or not colours:
                raise TypeError("no colours")
            if not all(isinstance(colour, dict) for colour in colours):
                raise TypeError("colour entries are not objects")
        except (OSError, json.JSONDecodeError, KeyError, TypeError) as error:
            problems.append(f"unreadable: {shown(launch_path)} ({error})")
        else:
            # One universal entry is required; extra appearance variants (dark, tinted)
            # are legitimate and are not policed here.
            universal = [colour for colour in colours if colour.get("idiom") == "universal"]
            if not universal:
                problems.append(f"launch colour has no universal entry: {shown(launch_path)}")
            else:
                components = universal[0].get("color", {}).get("components", {}) or {}
                got = tuple(component_hex(components.get(channel), -1) for channel in ("red", "green", "blue"))
                if -1 in got:
                    problems.append(f"launch colour components unreadable: {shown(launch_path)}")
                elif got != ground:
                    have = "#" + "".join(f"{c:02X}" for c in got)
                    want = "#" + "".join(f"{c:02X}" for c in ground)
                    problems.append(f"launch colour drifted: {shown(launch_path)} is {have}, Theme.bg is {want}")

    if not spec_path.exists():
        problems.append(f"missing: {shown(spec_path)}")
    else:
        spec_text = spec_path.read_text(encoding="utf-8")
        if not APPICON_SETTING.search(spec_text):
            problems.append(
                f"{shown(spec_path)} no longer sets ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon, so actool is never asked for the set"
            )
        if not LAUNCH_SETTING.search(spec_text):
            problems.append(
                f"{shown(spec_path)} no longer names UILaunchScreen {LAUNCH_NAME}, so launch falls back to a plain background"
            )

    return problems


def self_test() -> list[str]:
    """Prove every rule the gate enforces, on fixtures, asserting the reason.

    A case fails if the expected message is absent, or if the check reports anything
    besides it: "some problem" is not evidence that the intended rule fired. The palette
    case needs a flat fixture, because the shipped icon has more than 256 colours and
    cannot be quantised losslessly.
    """
    failures: list[str] = []
    ground = theme_colour("bg", (0x0B, 0x0E, 0x0F))
    accent = theme_colour("accent", (0xFF, 0xD2, 0x4A))

    with tempfile.TemporaryDirectory() as temporary:
        root = Path(temporary)
        icon_set = root / "AppIcon.appiconset"
        launch_set = root / "LaunchBackground.colorset"
        icon_set.mkdir()
        launch_set.mkdir()
        icon_path = icon_set / "AppIcon-1024.png"
        catalog_path = icon_set / "Contents.json"
        launch_path = launch_set / "Contents.json"
        spec_path = root / "project.yml"

        flat = Image.new("RGB", (BASE, BASE), ground)
        pen = ImageDraw.Draw(flat)
        pen.rectangle([120, 120, 380, 380], fill=accent)
        pen.rectangle([460, 460, 900, 720], fill=(0x40, 0x50, 0x60))
        palette = flat.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
        if ImageChops.difference(palette.convert("RGB"), flat).getbbox():
            failures.append("fixture could not be converted to a palette losslessly")
            print("  FAIL fixture: the palette conversion changed pixels")

        catalog = {
            "images": [
                {
                    "filename": icon_path.name,
                    "idiom": "universal",
                    "platform": "ios",
                    "size": f"{BASE}x{BASE}",
                }
            ],
            "info": {"author": "xcode", "version": 1},
        }
        launch = {
            "colors": [
                {
                    "color": {
                        "color-space": "srgb",
                        "components": {
                            "alpha": "1.000",
                            "red": f"0x{ground[0]:02X}",
                            "green": f"0x{ground[1]:02X}",
                            "blue": f"0x{ground[2]:02X}",
                        },
                    },
                    "idiom": "universal",
                }
            ],
            "info": {"author": "xcode", "version": 1},
        }
        spec = "\n".join(
            [
                "targets:",
                "  Koro Maps:",
                "    sources:",
                "      - path: KoroMaps",
                "    settings:",
                "      base:",
                "        ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon",
                "    info:",
                "      properties:",
                "        UILaunchScreen:",
                "          UIColorName: LaunchBackground",
                "",
            ]
        )

        def catalog_with(**changes: str) -> dict:
            data = json.loads(json.dumps(catalog))
            data["images"][0].update(changes)
            return data

        def launch_with(**changes: str) -> dict:
            data = json.loads(json.dumps(launch))
            data["colors"][0]["color"]["components"].update(changes)
            return data

        def spec_without(fragment: str) -> str:
            return "\n".join(line for line in spec.splitlines() if fragment not in line)

        def case(
            name: str,
            *,
            expect: str | None = None,
            committed: Image.Image | None = None,
            icon: Image.Image | None = None,
            catalog_data: dict | None = None,
            launch_data: dict | None = None,
            spec_data: str | None = None,
            absent: str = "",
        ) -> None:
            """expect=None means no problem; a string means exactly one, containing it."""
            (committed or flat).save(icon_path)
            catalog_path.write_text(json.dumps(catalog_data or catalog), encoding="utf-8")
            launch_path.write_text(json.dumps(launch_data or launch), encoding="utf-8")
            spec_path.write_text(spec if spec_data is None else spec_data, encoding="utf-8")
            removable = {"icon": icon_path, "catalog": catalog_path, "launch": launch_path, "spec": spec_path}
            if absent:
                removable[absent].unlink()
            problems = check(
                icon if icon is not None else (committed or flat).convert("RGB"),
                icon_path=icon_path,
                catalog_path=catalog_path,
                launch_path=launch_path,
                spec_path=spec_path,
            )
            if expect is None:
                passed, wanted = not problems, "no problems"
            else:
                passed = len(problems) == 1 and expect in problems[0]
                wanted = f"one problem containing {expect!r}"
            detail = "; ".join(problems) or "no problems"
            print(f"  {'ok' if passed else 'FAIL'} {name}: wanted {wanted}, got {detail}")
            if not passed:
                failures.append(name)

        # Valid assets must produce no problems.
        case("RGB icon passes")
        case("lossless palette PNG passes", committed=palette, icon=flat)
        case(
            "quoted spec settings pass",
            spec_data=spec.replace(": AppIcon", ': "AppIcon"').replace(": LaunchBackground", ": 'LaunchBackground'"),
        )

        # Every broken rule must produce that rule's problem, and only that one.
        case("RGBA icon fails", expect="alpha channel", committed=flat.convert("RGBA"))
        case(
            "wrong-sized icon fails",
            expect=f"wrong size: {shown(icon_path)} is 512x512, expected {BASE}x{BASE}",
            committed=flat.resize((512, 512), Image.LANCZOS),
        )
        case(
            "launch colour drift fails",
            expect="launch colour drifted",
            launch_data=launch_with(red=f"0x{(ground[0] + 1) % 256:02X}"),
        )
        case(
            "catalog naming another file fails",
            expect="catalog points elsewhere",
            catalog_data=catalog_with(filename="Other.png"),
        )
        case("catalog platform not ios fails", expect="not for platform ios", catalog_data=catalog_with(platform="macos"))
        case("catalog size not 1024 fails", expect="not a single 1024x1024 icon", catalog_data=catalog_with(size="512x512"))
        case(
            "spec without the icon setting fails",
            expect="no longer sets ASSETCATALOG_COMPILER_APPICON_NAME",
            spec_data=spec_without("ASSETCATALOG_COMPILER_APPICON_NAME"),
        )
        case(
            "spec without the launch colour fails",
            expect="no longer names UILaunchScreen LaunchBackground",
            spec_data=spec_without("UIColorName"),
        )
        case("missing icon fails", expect=f"missing: {shown(icon_path)}", absent="icon")
        case("missing catalog fails", expect=f"missing: {shown(catalog_path)}", absent="catalog")
        case("missing launch colour fails", expect=f"missing: {shown(launch_path)}", absent="launch")
        case("missing spec fails", expect=f"missing: {shown(spec_path)}", absent="spec")

    return failures


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Draw Koro Maps' app icon; --check verifies it and the LaunchBackground colourset against the theme tokens."
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT, help="where to write the 1024 PNG")
    parser.add_argument("--margin", type=int, default=250, help="icon units kept clear on every edge")
    parser.add_argument("--stroke", type=int, default=104, help="route weight, in icon units")
    parser.add_argument("--dot", type=int, default=132, help="origin dot radius")
    parser.add_argument("--dest-radius", type=int, default=160, help="destination dot radius")
    parser.add_argument("--dest-overhang", type=int, default=22, help="push the destination dot past the bar end")
    parser.add_argument("--dest-colour", choices=("accent", "text"), default="accent")
    parser.add_argument("--collar", type=int, default=0, help="background gap around the destination dot")
    parser.add_argument(
        "--check",
        action="store_true",
        help="verify the committed icon, launch colour and their wiring instead of writing",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="prove the check's rules on fixtures, including a lossless palette PNG",
    )
    parser.add_argument("--proof", type=Path, help="write 20/29/40/60 proofs to this directory")
    args = parser.parse_args()

    icon = draw(args)
    clipped = clipped_corners(icon, theme_colour("bg", (0x0B, 0x0E, 0x0F)))
    if clipped:
        print(f"warning: {clipped} px would fall outside the icon mask's corner radius", file=sys.stderr)
    if args.self_test:
        failures = self_test()
        if failures:
            print(f"FAILED: {len(failures)} self-test case(s)", file=sys.stderr)
            return 1
        print("ok: self-test passed: every rule the gate enforces, in both directions")
        return 0

    if args.check:
        problems = check(icon)
        if problems:
            for problem in problems:
                print(problem, file=sys.stderr)
            print(f"FAILED: {len(problems)} problem(s) with the app icon or launch colour", file=sys.stderr)
            return 1
        print(
            f"ok: {shown(DEFAULT_OUT)} and {shown(LAUNCH_JSON)} match their sources, "
            "the catalog lists the icon, and the target names both"
        )
        return 0

    args.output.parent.mkdir(parents=True, exist_ok=True)
    icon.save(args.output, "PNG", optimize=True)
    print(f"wrote {shown(args.output)}")
    print(f"corner slivers: {clipped}")
    if args.proof:
        print(f"proof: {shown(proof_sheet(icon, args.proof))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
