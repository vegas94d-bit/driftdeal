# Ahun art asset manifest

| Asset | Intended use | Status |
|---|---|---|
| Ahun top-down route plan | Level overview | Concept reference only; replace with GIS-derived render |
| Road centerline GeoJSON | Source geometry | v2 candidate supplied as smoothed GPX-derived line; original GPX comparison still pending |
| Road surface material | Runtime road mesh | Not created |
| Road ribbon v2 | Drivable surface geometry | Structurally validated production candidate; 6.5 m wide, 0.16 m slab; clears current DTM30 vertex-interpolation screen by 1–13 cm underneath; engine import and exact triangle intersection checks pending |
| Separate roadside shoulders v2 | Terrain transition / edge dressing | Closed slabs generated; height screen shows local terrain penetration and floating sections; must be conformed before acceptance |
| Terrain DTM30 | Base terrain | Coarse blockout only; not suitable to certify final cut/fill or shoulder grading |
| Shoulder / guardrail / retaining-wall / drainage / rock kit | Level dressing | Prototype GLB + preview generated; unplaced art assumptions |
| Forest vegetation kit | Level dressing | Four low-poly prototype families + preview generated; unplaced art assumptions |
| Assembled forest and rock scatter | Level dressing | Provisional procedural art assumptions; not surveyed placement; triangle-level clearance check pending |
| Laurel C33 player vehicle | Gameplay vehicle | Reference/spec only |
| Replay camera treatment | Optional analog look | Art direction approved; implementation pending |

## Generated prototype libraries

- `ahun_roadside_kit_blockout.glb`: guardrail, concrete retaining wall, dry-stone wall, and U-channel drainage proxies.
- `ahun_vegetation_kit_blockout.glb`: tall and small conifers, broadleaf tree, and roadside shrub.
- Both libraries export review PNGs and JSON provenance reports. Display positions are for kit inspection only; no real-world placements are implied.
- Prototype dimensions, silhouettes, and materials are art assumptions pending visual review.

## Art rules

- Keep the road layout faithful to source geometry.
- Do not add roads, shortcuts, parking areas, or linkups absent from the selected route.
- Build road and terrain as separate layers.
- Keep analog/VHS treatment optional and mostly for replay/camera modes.
- Use worn, lived-in surfaces; avoid glossy motorsport presentation and obligatory neon.
- Mark each visual asset as concept, approved_direction, reference_only, production_candidate, or final.

## Rock forms

- `fractured_rock_outcrop_3m`: irregular faceted outcrop proxy.
- `rock_boulder_2m`: standalone angular boulder proxy.
- Both are closed low-poly meshes with deterministic variation. They remain unplaced art assumptions and do not represent verified geological features or roadside locations.
- Assembled scene rock scatter: sparse outcrop/boulder clusters with deterministic scale and orientation variation. All placements are provisional composition placeholders tagged `art_assumption`; no geology or actual roadside positions are asserted.
- `rock_slope_segment_12m`: large faceted backdrop module with an irregular ridge profile. Closed low-poly mesh for distant composition and scale tests only; not a surveyed cliff or confirmed Ahun rock face.
