# Ahun — shoulder and cut/fill screening 01

Status: diagnostic pipeline only. No production earthworks geometry is inferred from the current global DTM.

## Outputs

- `ahun_shoulder_blockout.glb`: independent provisional shoulder strips; local sections are omitted where the offset footprint would overlap at tight hairpins.
- `ahun_shoulder_terrain_diagnostics.json`: station-by-station comparison between the provisional outer shoulder edge and the coarse DTM.
- `ahun_shoulder_cut_fill_candidates.geojson`: point features for stations flagged for further terrain-source review.
- `mesh_report.json`: summary metrics and output filenames.

## Current blockout assumptions

- Road width: 6.5 m.
- Requested shoulder width: up to 1.25 m per side; may be reduced where the complete footprint self-intersects.
- Shoulder thickness: 0.12 m.
- Provisional outer drop: 0.12 m.
- Road visual clearance above the DTM: 0.15 m.

These are art/blockout values, not surveyed dimensions or civil-engineering recommendations.

## Diagnostic interpretation

The DTM is approximately 30 m resolution. Its bilinear samples at the shoulder outer edge are useful only as a broad mismatch screen. They do not resolve the true pavement edge, ditch, bank, retaining wall, slope break or roadside grading.

A station is flagged when either:
- DTM-implied crossfall across the requested shoulder width exceeds 25 degrees; or
- the DTM outer-edge elevation differs from the provisional shoulder edge by more than 0.25 m.

The 25-degree and 0.25 m thresholds are pipeline screening tolerances, not engineering safety limits. A flagged point is not proof that a cut or fill exists at that location. It indicates that the current blockout and coarse terrain source disagree enough to require better evidence.

## Next data needed

For detailed cut/fill and terrain-conformed shoulder geometry, use a local DEM/DSM or photogrammetric terrain surface with metre-scale or better ground sampling, preferably checked against aerial imagery and surveyed road edges. Preserve the current DTM as the broad landscape context rather than upsampling it and treating interpolated pixels as new detail.

## Geometry rules

- Keep road slab, shoulders, terrain and future cut/fill transition meshes separate.\n- Shoulder conflict zones are excluded locally and listed in the mesh metadata; do not bridge them with overlapping triangles.
- Do not silently clamp an excessive terrain crossfall and claim a conforming edge.
- Do not deform the candidate road centerline to compensate for DTM error.
- Do not place retaining walls, guardrails or drainage from these screening points alone.
- Re-run the route and footprint checks after any change to centerline, shoulder width or terrain source.
