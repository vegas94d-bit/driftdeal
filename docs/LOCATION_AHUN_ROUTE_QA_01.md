# Ahun candidate route QA — 01

Status: preliminary review; route is not approved as a final surveyed road centerline.

## Current candidate

- Source: [quäldich southwest ascent from Sochi](https://www.quaeldich.de/paesse/achun/befahrungen/suedwestauffahrt-von-sotschi/)
- GPX: [78246_8602.gpx](https://www.quaeldich.de/qdtp/anfahrten/78246_8602.gpx)
- Track points: 454
- Calculated horizontal length: 10,201.7 m
- GPX elevation range: 10–662 m
- Start anchor snap distance: 119.1 m
- Finish anchor snap distance: 221.9 m
- Road ribbon: 6.5 m wide, 0.16 m thick (blockout assumptions, not measured road dimensions)
- Terrain source: GEDTM30 filtered DTM, approximately 30 m source spacing.

## External cross-check

The Sochi National Park visitor information describes the ascent from the Sputnik area as approximately 12 km. This is a useful broad consistency check, not proof that this GPX is the exact same road alignment: [Sochi National Park — Akhun Tower](https://npsochi.ru/mesta/turisticheskie-obekty-natsparka/bashnya-akhun/).

The candidate track is approximately 10.2 km. The difference may reflect different start/end conventions or route variants. Do not scale, stretch, or append road geometry to force a 12 km match.

## Review findings

1. The route has 454 ordered points and builds as a continuous candidate line. The largest consecutive horizontal point gaps are approximately 70.6 m near the final points; inspect this summit approach against current road imagery before accepting it.
2. The GPX finish is about 222 m from the selected summit anchor. The start is about 119 m from the selected Sputnik-side anchor. These are proximity checks only.
3. The plan view contains several tight bends and a broad eastern/summit-side loop. Preserve the source track for now; do not trim or invent connecting roads without visual evidence.
4. The 3D terrain preview displays the candidate centerline with a +8 m display-only lift for legibility. This offset is not present in the exported road GLB.
5. GPX elevations and GEDTM30 elevations agree broadly (mean difference +1.18 m; RMSE 4.43 m; maximum absolute difference 14.26 m), but local deviations still require review.

## OSM comparison automation

The pipeline now runs `tools/ahun/compare_ahun_osm.py` after downloading and validating the published GPX. It downloads the current drivable OSM network independently, compares every GPX point to the nearest OSM road segment in UTM 37N, records the nearest OSM way metadata for the largest deviations, and writes:

- `generated/ahun_osm_comparison.json` — distance distribution, outlier counts and worst point indices.
- `generated/ahun_osm_comparison.png` — full-route overlay plus a zoomed view of the largest deviation.
- `generated/ahun_osm_network.geojson` — the downloaded drivable OSM network with way IDs and road tags.

This is deliberately a non-destructive screening pass. It does not snap, trim, reroute or overwrite the GPX centerline. Nearest-road distance alone cannot prove alignment because parallel roads, access spurs, incomplete OSM mapping and generalized centerlines can produce misleading matches. The first successful automated pass compared 454 GPX points against 3,248 OSM road segments: median nearest-road distance 2.8 m, p95 9.0 m, maximum 28.4 m, with three points above 25 m. This is a strong broad alignment signal, not proof of route identity. The largest outlier is GPX point 206 at approximately 43.5451736 N, 39.8333588 E ([OpenStreetMap view](https://www.openstreetmap.org/?mlat=43.5451736&mlon=39.8333588#map=18/43.5451736/39.8333588)). Its nearest mapped segment belongs to OSM way 739571415 (`highway=unclassified`, `surface=asphalt`, no name). Points 203–211 form a contiguous deviation cluster against that same way. This metadata does not establish whether the GPX is wrong or OSM has a parallel/misplaced road representation; inspect current aerial imagery before changing geometry. The overlay still needs visual interpretation.

## First terrain corridor screening result\n\nThe first automated corridor pass completed successfully on the GEDTM30 crop. It sampled both sides of all 454 route points at 30, 60 and 90 m offsets (1,362 valid samples per side). It emitted 1,462 low-confidence candidate points, all classified as `moderate` (15–30°); none fell into the `steep` or `very_steep` bands. A second pass aggregated these into 72 continuous review zones (32 left / 40 right), grouped by side and 30/60/90 m sample offset, with a minimum of four consecutive samples and a 100 m maximum route gap. These are review corridors, not individual roadside assets. Treat this as broad, smoothed terrain context only: the approximately 30 m filtered DTM cannot resolve a road cut, shoulder, retaining wall, guardrail, or narrow slope break. The result is not a placement map. The next iteration should aggregate samples into continuous along-route zones and test side/orientation behavior before artists use the layer.\n\n## Next validation gate

- Review the generated OSM overlay and distance distribution against the candidate GPX.
- Confirm the Sputnik-side start, the summit approach, the final turn and the apparent eastern loop.
- Only after alignment is confirmed, refine terrain resolution and road cross-section, then add shoulders, retaining cuts, barriers and markings.

## Explicit limitations

This package is a geometry blockout, not a surveyed reconstruction or a finished Unreal Engine level. GEDTM30 is too coarse for final road edges, retaining walls, drainage, barriers or detailed embankments. No vegetation, buildings, road furniture or collision tuning is included.
