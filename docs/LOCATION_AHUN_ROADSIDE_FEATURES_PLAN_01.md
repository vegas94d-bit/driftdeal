# Ahun roadside feature analysis plan — 01

Status: analysis specification; no roadside assets or real-world feature positions are approved by this document.

## Purpose

Prepare the next environment-art pass around the candidate Ahun road without inventing retaining walls, rock cuts, guardrails, drainage, or other roadside structures. The current GEDTM30 terrain is approximately 30 m source spacing: suitable for broad landform context, not for detecting a real road shoulder or a wall.

The next tool should produce *candidate terrain constraints* for an artist to review, not claim to reconstruct roadside infrastructure.

## Evidence classes

Every generated feature must carry one of these evidence labels:

- `source_geometry`: directly present in the selected GPX or source elevation raster.
- `map_reference`: directly supported by a dated OSM or imagery reference, with source URL/date recorded.
- `terrain_candidate`: inferred from broad DTM slope or relief; not a real-world object.
- `art_assumption`: intentionally placed for readability/gameplay; not verified against the real road.
- `approved_art`: reviewed and explicitly accepted as a game-art choice.
- `production`: final authored asset placement.

Never promote `terrain_candidate` or `art_assumption` to `map_reference` automatically.

## Proposed analysis pipeline

1. Load the same candidate GPX, terrain crop, raster transform, and EPSG:32637 origin used by the road/terrain builders.
2. Calculate broad terrain gradient from the original DTM. Preserve the source cell size; do not imply that resampling creates detail.
3. Sample terrain on both sides of the centerline at several broad offsets (initially 30, 60, and 90 m). Record left/right elevation difference and local slope estimate separately.
4. Segment consecutive samples into broad zones with consistent slope/relief. Keep a minimum run length to avoid noisy one-cell classifications.
5. Export both raw candidate sample points and aggregated continuous review zones. Group by side, offset, and slope band; split on non-consecutive route indices or gaps over 100 m; require at least four samples per zone. Properties include:
   - `evidence_class: terrain_candidate`
   - source raster and nominal resolution
   - route point range / along-route distance
   - side of road (left/right)
   - sample offset
   - estimated slope and elevation delta
   - confidence / limitations
6. Render a review sheet with the candidate route, broad slope zones, and source-resolution warning.
7. Artist reviews candidates against current aerial imagery and street-level references. Only then can a specific rock face, retaining wall, barrier, or cut be authored.

## Initial interpretation bands

These are analysis thresholds for sorting broad terrain, not engineering standards:

| Broad slope estimate | Internal label | Permitted interpretation |
|---|---|---|
| below 15° | gentle | no constraint implied |
| 15–30° | moderate | terrain transition candidate |
| 30–40° | steep | possible terrain constraint; inspect imagery |
| above 40° | very steep | strong terrain constraint candidate; still not proof of a rock cut or wall |

Do not infer a guardrail from slope alone. Guardrails depend on the actual road edge, drop-off, road authority standards, and current roadside configuration—none of which a 30 m DTM can resolve.

## Roadside asset kit — blockout generated, not placed

- Cut rock / exposed soil modules: still planned; only after imagery review.
- Retaining wall modules: concrete and dry-stone proxies now exist in the unplaced GLB kit; gabion remains planned. Placement requires evidence or explicit art approval.
- Guardrail modules: a simplified straight silhouette proxy and posts now exist in the unplaced GLB kit; curved runs and end terminals remain planned. The proxy is not a standards-accurate or collision-rated barrier; no placement is inferred from the DTM.
- Drainage: an open U-channel proxy now exists in the unplaced GLB kit; ditch, culvert mouth, and grated channel variants remain planned. Real placement requires map/imagery evidence or an explicit art assumption.
- Shoulder and verge: procedural width variation is an art control, not a measured road survey.
- Vegetation: broad forest coverage can be terrain dressing; individual trees and clearings remain authored art.

## Quality gates

- All candidate layers share the road/terrain local origin and EPSG:32637 frame.
- No candidate feature changes the GPX centerline or exported road slab.
- No generated feature is labelled as a real retaining wall, cliff, barrier, or drainage structure.
- Source resolution and uncertainty are visible in every report and preview.
- Candidate zones can be deleted or overridden independently by the level artist.
- A future higher-resolution DEM or photogrammetry pass replaces broad terrain candidates rather than silently refining them.

## Current blockout limitations

- GEDTM30 is approximately 30 m and filtered; it smooths local embankments and road cuts.
- The road ribbon width (6.5 m) and thickness (0.16 m) are blockout assumptions.
- The current road mesh is draped to the DTM, not surveyed road-edge geometry.
- OSM proximity is a screening metric and does not establish exact road identity.
- The road/terrain GLBs still contain no roadside placements. A separate unplaced art-kit GLB contains provisional guardrail, concrete wall, dry-stone wall, and drainage proxies.

## Next implementation target

The first offline-capable analyzer now emits raw candidate points and aggregated left/right review zones. Synthetic tests cover slope bands, left-normal orientation, continuity/gap splitting, and separation by side/offset. Next, validate the resulting zone geometry against imagery and improve terrain sampling only if a higher-resolution source becomes available. Do not generate walls or guardrails from this DTM.
