"""Close-plan fix: reset the drive sheet height and bring the map back to the route area."""
from pathlib import Path


def edit(path: str, pairs: list[tuple[str, str]]) -> None:
    p = Path(path)
    text = p.read_text(encoding='utf-8')
    for old, new in pairs:
        n = text.count(old)
        if n != 1:
            raise SystemExit(f"{path}: anchor found {n} times:\n{old[:160]}")
        text = text.replace(old, new)
    p.write_text(text, encoding='utf-8')


edit('client/src/screens/MapScreen.tsx', [(
"""  // Fit the route into the part of the map the drive sheet leaves uncovered.
  useEffect(() => {
    const el = driveSheetRef.current;
    if (panel !== 'drive' || picking || !routeResult || !el) return;
""",
"""  // A closed drive sheet no longer pads anything. The measured height is the room the route
  // fit and the map names keep clear for the sheet, so it goes back to zero when the plan
  // closes; otherwise the map names kept the old bottom strip (and vanished) and the map
  // stayed shifted below the route.
  useEffect(() => {
    if (panel !== 'drive') setSheetH(0);
  }, [panel]);

  // Fit the route into the part of the map the drive sheet leaves uncovered.
  useEffect(() => {
    const el = driveSheetRef.current;
    if (panel !== 'drive' || picking || !routeResult || !el) return;
""",
)])

edit('client/src/map/useMap.ts', [
(
"""  // True while the map is being dragged, pinched, wheeled or eased: place names stay put.
  const movingRef = useRef(false);
""",
"""  // True while the map is being dragged, pinched, wheeled or eased: place names stay put.
  const movingRef = useRef(false);
  // Bounding box of the route last fitted, so the camera can come back to it when the plan closes.
  const lastRouteBoxRef = useRef<[number, number, number, number] | null>(null);
""",
),
(
"""      map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
        padding: { top: 96, bottom, left: 28, right: 28 },
        maxZoom: 15.5,
        duration: 0,
      });
    }
  }, [overlay.route, overlay.bottomPad, following, loaded]);
""",
"""      map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
        padding: { top: 96, bottom, left: 28, right: 28 },
        maxZoom: 15.5,
        duration: 0,
      });
      lastRouteBoxRef.current = [minLng, minLat, maxLng, maxLat];
    } else if (!overlay.route && overlay.destination) {
      // A new plan is still being worked out: the box of the old route no longer applies.
      lastRouteBoxRef.current = null;
    } else if (!overlay.route && !overlay.destination && !following && lastRouteBoxRef.current) {
      // The plan closed and its route and pin are gone. The camera was left below the route,
      // because the fit above had to keep the route clear of the drive sheet. Move back to the
      // middle of the route area at the same zoom, so the map shows that place again and not
      // the empty land or sea south of it.
      const [minLng, minLat, maxLng, maxLat] = lastRouteBoxRef.current;
      lastRouteBoxRef.current = null;
      map.easeTo({ center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2], duration: 300 });
    }
  }, [overlay.route, overlay.bottomPad, overlay.destination, following, loaded]);
""",
),
])
print('close ok')
