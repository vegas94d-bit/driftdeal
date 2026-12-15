# Ahun pipeline review — OSM overlay and clearance diagnostic

Date: 2026-12-15  
Reference build: CI run 381  
Follow-up CI: run 393 is testing the clearance diagnostic integration.

## OSM overlay findings

The run 381 artifact includes a point-to-nearest-road comparison against the OSM network:

- 454 GPX points compared against 3,248 OSM road segments.
- Median nearest-road distance: 2.8 m.
- 90th percentile: 7.4 m.
- 95th percentile: 9.0 m.
- Three points exceed 25 m; none exceed 50 m.
- The largest deviation is GPX point 206 at 28.4 m, near 39.8333588 E, 43.5451736 N.
- Points 203–211 form a contiguous deviation cluster around the same OSM way (739571415), rather than an isolated single-point spike.

The overlay suggests the candidate route and mapped road network broadly agree, but this local cluster deserves aerial-image review. OSM nearest-road distance is only a screening metric: parallel roads, access spurs, missing mapping and generalized centerlines can all produce misleading offsets. The GPX geometry has not been snapped or modified.

## Clearance diagnostic added

A new pipeline stage samples the upward-facing vertices and centroids of road/shoulder mesh triangles against the piecewise-planar triangle surface of the same DTM raster used for the terrain mesh.

- Script: `tools/ahun/validate_ahun_surface_clearance.py`
- Tests: `tools/ahun/test_ahun_surface_clearance.py`
- CI step: “Screen road and shoulder clearance against terrain triangles”
- Report: `locations/ahun/generated/ahun_surface_clearance_report.json`

The diagnostic applies GLB scene-node transforms before sampling and converts from the shared EPSG:32637 local frame into the raster's declared CRS. It does not modify the road or shoulder meshes.

This is a dense clearance screen, not a complete triangle-triangle intersection proof. The terrain is still the coarse GEDTM30 blockout; passing this check cannot establish survey accuracy or engine collision correctness.

## Current status and next gates

1. Keep the candidate GPX unchanged; manually review the 203–211 OSM outlier cluster against imagery.
2. Wait for CI run 393 to finish validating the clearance stage against a fresh full build.
3. If the diagnostic passes, inspect its clearance distributions and out-of-grid counts before interpreting the values.
4. Continue to keep shoulder conformance separate from road-axis alignment. Do not use the coarse DTM to force metre-scale shoulder grading.
5. Obtain higher-resolution elevation data before detailed cut/fill and roadside engineering.

The route remains a candidate blockout, not a surveyed or production-ready game track.
