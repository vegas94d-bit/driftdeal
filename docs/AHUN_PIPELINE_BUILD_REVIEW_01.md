# Ahun pipeline build review — CI run 379

Date: 2026-12-15  
Workflow: Ahun geometry pipeline checks, run 379  
Result: all 16 workflow stages completed successfully  
Artifact: `ahun-3d-road-blockout` (15,100,166 bytes; artifact ID 16849326261)

## What was built

- Candidate route downloaded from the published Quaeldich GPX page.
- Route graph validated and compared against current OSM data by the pipeline.
- GEDTM30 terrain blockout generated.
- Broad corridor slope candidates and roadside/vegetation prototype libraries generated.
- Road ribbon, separate shoulder slabs and assembled environment GLB exported.
- Preview images and machine-readable reports exported.

## Route evidence and unresolved alignment

- 454 source route points; approximately 10,201.7 m route length.
- Start anchor snap distance: 119.1 m.
- Finish anchor snap distance: 221.9 m.
- Source elevation range: 10–662 m.
- These snap distances are large enough to require explicit review of the start/finish anchors before treating the route as the exact intended section. The GPX remains a candidate, not a surveyed game route.

## Geometry metrics

- Road ribbon: 10,700 vertices, 21,396 faces, watertight.
- Road width: 6.5 m; slab thickness: 0.16 m.
- Road centerline resampled to 1,070 stations, maximum station spacing 12 m.
- Road is draped to the current DTM with a 0.15 m visual clearance.
- Left and right shoulder meshes are independently watertight; requested width 1.25 m per side and thickness 0.12 m.
- Shoulder slabs are explicitly **not terrain-conformed**. The DTM-derived crossfall diagnostic exceeds 25 degrees at 951 left-side and 954 right-side stations, with a maximum implied angle near 65 degrees. This is a warning about the mismatch between a coarse ~30 m DTM and metre-scale shoulder grading; it is not a measurement of actual roadside slope. Do not deform shoulders to this DTM.

## Terrain and dressing

- Terrain crop: 64 × 264 cells, 16,896 vertices and 33,138 faces.
- Source is filtered GEDTM30 at approximately 30 m spacing; it is a broad blockout, not a high-resolution road corridor survey.
- Assembled environment: approximately 34.4 MB GLB.
- 845 tree placements, 126 rock placements and 99 distant slope meshes are included only as deterministic art-composition assumptions. They are not mapped vegetation or verified geology.
- No guardrails, retaining walls, buildings or drainage have been placed.

## Interpretation

The successful pipeline run proves that the current scripts can reproducibly build and package the route/terrain/road/shoulder/environment blockout. It does **not** certify the route alignment, terrain grading, shoulder conformity, roadside feature locations, engine import or gameplay suitability.

## Next gates

1. Review start/finish anchors against aerial imagery and the intended Ahun route.
2. Acquire better elevation data before any fine road-edge cut/fill work.
3. Run terrain-surface triangle diagnostics on the user-supplied v2 package and the generated candidate independently.
4. Rebuild left/right shoulders against an adequate terrain surface while keeping the approved road axis fixed.
5. Import a reviewed GLB into the target real-time engine and validate units, origin, normals, materials and collision.

Dense forest art direction remains deferred; the current vegetation is only a provisional composition layer.
