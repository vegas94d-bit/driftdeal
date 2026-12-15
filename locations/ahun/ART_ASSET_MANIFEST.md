# Ahun art asset manifest

| Asset | Intended use | Status |
|---|---|---|
| Ahun top-down route plan | Level overview | Concept reference only; replace with GIS-derived render |
| Road centerline GeoJSON | Source geometry | Pending Overpass build |
| Road surface material | Runtime road mesh | Not created |\n| Separate roadside shoulders | Terrain transition / edge dressing | Two provisional closed shoulder slabs generated; not terrain-conformed |
| Shoulder / guardrail / retaining-wall / drainage / rock kit | Level dressing | Prototype GLB + preview generated; unplaced art assumptions |
| Forest vegetation kit | Level dressing | Four low-poly prototype families + preview generated; unplaced art assumptions |
| Laurel C33 player vehicle | Gameplay vehicle | Reference/spec only |
| Replay camera treatment | Optional analog look | Art direction approved; implementation pending |

## Generated prototype libraries\n\n- `ahun_roadside_kit_blockout.glb`: guardrail, concrete retaining wall, dry-stone wall, and U-channel drainage proxies.\n- `ahun_vegetation_kit_blockout.glb`: tall and small conifers, broadleaf tree, and roadside shrub.\n- Both libraries export review PNGs and JSON provenance reports. Display positions are for kit inspection only; no real-world placements are implied.\n- Prototype dimensions, silhouettes, and materials are art assumptions pending visual review.\n\n## Art rules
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

- rock_slope_segment_12m: large faceted backdrop module with an irregular ridge profile. Closed low-poly mesh for distant composition and scale tests only; not a surveyed cliff or confirmed Ahun rock face.
