# Ahun terrain conformity — implementation brief 01

Date: 2026-12-15
Status: engineering plan; no geometry has been modified by this document.

## Purpose

Define the next geometry pass for the supplied Ahun v2 road, shoulder and DTM30 terrain. The road axis and road ribbon are the current candidate and must remain unchanged unless a separate review explicitly approves a road correction. Shoulder conformity and terrain integration are separate tasks.

## Current evidence

The v2 review reports:
- Road underside is 0.012–0.128 m above the interpolated DTM30 surface at sampled vertices.
- Shoulder underside ranges from 0.102 m below to 0.237 m above the interpolated DTM30 surface.
- These are vertex-height comparisons against an interpolated terrain surface, not triangle-triangle collision tests.
- DTM30 is a coarse blockout and cannot certify final grading.

## Required geometry pass

### 1. Preserve source geometry and coordinate frame

- Keep the original v2 files immutable as source inputs.
- Preserve EPSG:32637 and the shared local origin.
- Do not shift, rescale, rotate or smooth the approved road centerline during shoulder work.
- Record hashes for every input asset and outputs for reproducibility.

### 2. Build a terrain query structure

- Triangulate/use the actual terrain mesh surface, not only its vertices.
- Build a spatial acceleration structure (BVH/AABB tree or equivalent) for terrain and road/shoulder triangles.
- Query terrain height and surface normal at road/shoulder sample locations.
- Treat areas outside the terrain mesh footprint as invalid; never extrapolate silently.

### 3. Run triangle-level diagnostics

For road and shoulders independently:
- Detect triangle intersections/penetrations against terrain triangles.
- Measure signed vertical clearance at dense samples across each road/shoulder cross-section and along its length.
- Report counts and locations of: penetration, near-contact, acceptable clearance, excessive float, and missing terrain coverage.
- Keep the vertex interpolation screen as a quick diagnostic, but do not label it an exact collision test.
- Export issue locations as GeoJSON or CSV so problem sections can be inspected in a viewer.

### 4. Conform shoulders without moving the road

- Use the road edge as the fixed inner boundary.
- Rebuild or deform shoulder top surfaces to follow the terrain and maintain a continuous join with the road.
- Recompute shoulder underside/thickness after top-surface conformity; do not simply translate the entire slab vertically.
- Where the DTM is too coarse or the required cut/fill is substantial, mark the area for terrain refinement rather than forcing a false fit.
- Keep left and right shoulder results independently addressable.

### 5. Terrain integration

- For the blockout stage, create an explicit road corridor cut/fill mask and a controlled transition outside the shoulder.
- Preserve the source DTM as a reference layer.
- Do not bake vegetation, rocks or decorative ground cover into the grading surface.
- The final terrain pass requires a higher-resolution terrain source; DTM30 remains provisional.

## Provisional QA gates

These are proposed engineering targets for the next review, not measured results or final production tolerances:
- No unreported triangle intersections between road and terrain.
- No unreported triangle intersections between conforming shoulders and terrain.
- Road centerline and road-edge positions remain unchanged from the accepted v2 input.
- Every reported clearance exception includes coordinates/station, side/layer, and measured magnitude.
- No silent extrapolation beyond terrain coverage.
- All generated meshes retain documented units, coordinate frame, local origin, and layer names.

Numerical clearance tolerances must be finalized after selecting the target engine, terrain resolution, and collision representation. Do not claim a pass based only on vertex-height interpolation.

## Deliverables for the next review

1. Machine-readable QA report with input hashes and per-layer metrics.
2. GeoJSON/CSV issue map for intersections, float and coverage gaps.
3. Revised left/right shoulder meshes, separately exported.
4. Before/after comparison in a 3D viewer using the same camera and scale.
5. Explicit pass/fail list against the QA gates above.

## Out of scope for this pass

- Dense forest dressing or rock scatter expansion.
- Vehicle handling or swept-path validation.
- Final material authoring and lighting.
- Claims of survey accuracy or GPX deviation without the original survey/GPX source.
