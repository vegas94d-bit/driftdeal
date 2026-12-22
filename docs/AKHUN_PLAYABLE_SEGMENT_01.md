# Big Akhun — playable segment candidate 01

Status: **drivable prototype tested with automated inputs, pending owner playtest**

Date: 2026-12-19

## Source and provenance

The candidate route is derived from the community-published quäldich.de GPX ascent from Sochi. The source route is not represented as an official Streetcar Special course, surveyed road centerline or production-cleared asset.

- Source page: https://www.quaeldich.de/paesse/achun/befahrungen/suedwestauffahrt-von-sotschi/
- GPX source: https://www.quaeldich.de/qdtp/anfahrten/78246_8602.gpx
- Recovered build artifact: GitHub Actions run 49709919002, artifact `ahun-3d-road-blockout`, SHA-256 `e4bd128229d2c79ec56d3654101e81bbb65aa3150c5e7eacfbd38b4cda7c54d5`.
- Candidate route: 454 source points, approximately 10.2 km.

The GPX and DEM are reference inputs. Keep their source representation immutable. Confirm source terms and compare against current road mapping before redistributing source-derived geometry.

## Selected section

- Core chainage: **5,550–6,450 m** on the candidate reference route.
- Core length: **900 m**.
- Include a separate approach/run-in and exit/run-out when packaging the playable level; do not silently include them in the 900 m core.
- The curvature scan found seven distinct corner runs in the core, with alternating turn character and one short same-direction continuation. Indicative median radii by run were approximately 78, 97, 54, 43, 67, 91 and 125 m.
- Smoothed GPX elevation profile: approximately 52 m net rise across the core; 95th-percentile absolute grade approximately 9.4%, with a local maximum around 10.8%.

The curvature scan used a resampled 5 m line, local smoothing and a 140 m curvature threshold. Elevation statistics used a broad 105 m smoothing window to suppress obvious GPX altitude noise. These are selection metrics, not final road engineering values. A 30 m global DTM cannot validate road-edge crossfall or metre-scale terrain clearance.

## Why this section

This section offers enough length to build a compact driving rhythm: approach, several medium/technical corners, direction changes and short recovery gaps. It is a better first playable candidate than attempting to turn the full 10 km reference route into a level at once.

The tightest detected turn run has an indicative radius around 43 m. Treat it as a tuning target, not a hard constraint: test whether the Laurel C33 can initiate, hold and exit a drift without an artificial speed trap. If not, open the radius or widen the outside edge in the gameplay layer.

## First-pass gameplay targets

These are blockout targets to validate in the viewer, not measured road dimensions:

- Preserve the recognizable route silhouette and sequence where they help place identity.
- Use the reference road width as a starting point only; test a playable width around 7.5–8.5 m, with local widening at the tightest transitions if required.
- Do not apply a blanket lateral shift. Adjust individual corners only after viewing the line and sightline from the driving camera.
- Keep elevation changes smooth; avoid using noisy GPX samples as literal road grade.
- Create shoulders/run-off and a small staging/pull-off only where terrain and sightlines make them useful. These are level-design features, not claims about existing roadside facilities.
- Prioritize readable corner entry, drift initiation space, exit recovery and continuous flow over exact GPS reproduction.

## Implementation

`prototypes/road-mesh/segment-package.mjs` now extracts a chainage-bounded route segment in a local metric frame, resamples it at a maximum spacing, includes exact endpoints and retains source chainage/index provenance. `buildGameplaySegment` applies existing non-destructive gameplay edits in segment-local distance and returns flow analysis plus edit diagnostics.

The module is independent of the GPX source format. Projection/import remains the responsibility of the existing route importer. No source route coordinates or third-party GPX data are committed in this change.

## Viewer integration

The isolated Three.js viewer now imports `segment-package.mjs`. After a route is loaded, it defaults to chainage 5,550–6,450 m when the route is long enough, otherwise to the first available 900 m. The user can edit start/end chainage, display the selected segment, or return to the whole route. The viewer reports segment length, detected corner sections and direction changes. The reference route remains unchanged.

The viewer now also routes DEM-backed terrain through `buildGradedTerrainMesh`: it crops the source DEM around the active road ribbon, preserves the source grid topology, grades the corridor and exposes maximum cut/fill plus changed-vertex diagnostics. The crop is local to the currently visible segment to bound the grading solver cost.

## Local Chrome check, 2026-12-22

Used the 454-point GPX above and [Skadi N43E039](https://elevation-tiles-prod.s3.amazonaws.com/skadi/N43/N43E039.hgt.gz) in the viewer's local projection. The original source interval remains 5550–6450 m. Cosine windows of radius 28 m in plan and 48 m in elevation taper at both ends. The road is 8 m wide on an 11 m base.

| Metric | Original | Gameplay |
| --- | ---: | ---: |
| Horizontal length | 899 m | 888.8 m |
| Minimum estimated radius, 701 stations | 4.8 m | 22.8 m |
| Maximum grade | 16.0% | 9.8% |
| Edge crossings, 701 stations | 3 | 0 |

At 1,401 stations the minimum radius was 22.7 m with zero crossings. Rise was 52.4 m and maximum bank 4.6°. The DEM sampling interval after interpolation was about 1.72 × 2.38 m. Interpolation adds no survey detail. A temporary rectangular grid supports grading. Only cells entirely within 50 m of a road station render. Tree placement reserves extra room for crowns. The standalone preview rendered 45,702 ground triangles and 1,110 trees.

Sampled minimum vertical gaps to the graded surface were 0.18 m for asphalt and 0.15 m for shoulders. These samples do not prove continuous clearance. The exported sampled gaps are separate from source DEM diagnostics. Chrome inspection covered the start, bends in both directions, guardrails, shadows and the overview. The corridor boundary remains visible from above.

## Driving prototype

The [local driving test](../prototypes/road-mesh/DRIVING.md) covers a keyboard-controlled run to the finish, a separate handbrake slide and camera mode checks in Chrome. The original passive preview remains separate.

## Not yet verified

- Vehicle handling, collisions and frame rates on target hardware still need testing.
- No claim is made that this is the Streetcar Special layout.
- No final radius, road width, banking, collision or terrain grading has been approved.
- No production game integration is included in this stage.
