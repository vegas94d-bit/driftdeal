# Ahun Pipeline Review 03 — Cross-Section Clearance

Date: 2026-12-15  
Branch: `feature/ahun-level-package`  
CI run: [#393](https://github.com/vegas94d-bit/driftdeal/actions/runs/49476764898)  
Source commit: `a9fbaa392b6639fdfa4e498ddbc21cb59b6e4d4`

## Result

The full pipeline completed successfully: all 17 workflow stages passed, including the new dense road/shoulder clearance screen. The screen itself reports substantial negative clearance, so this is a successful diagnostic run, **not a geometry acceptance**.

Artifact: `ahun-3d-road-blockout` (15.5 MB; artifact ID `16848972742`).

## Clearance findings

The validator compares upward-facing road/shoulder mesh samples against the same piecewise-planar GEDTM30 raster triangulation used for the terrain mesh. It applies GLB node transforms and converts the local EPSG:32637 frame into the raster's declared CRS.

| Mesh | Samples | Below -1 cm | Share | Minimum | Median |
|---|---:|---:|---:|---:|---:|
| Road | 34,212 | 12,467 | 36.4% | -1.839 m | +0.175 m |
| Shoulder | 33,300 | 16,280 | 48.9% | -2.652 m | +0.218 m |

No sampled points fell outside the raster grid.

## Root cause identified in the current road builder

The current road builder samples the DTM only at GPX centerline points, adds 0.15 m, then builds a 6.5 m wide slab with zero banking. That establishes centerline clearance but does not establish clearance at either road edge on cross-sloped terrain.

The shoulder builder is also intentionally not terrain-conformed: it creates provisional strips with a fixed 0.12 m outer drop. Its separate DTM analysis is diagnostic-only and cannot guarantee clearance.

This is consistent with the negative cross-section samples. It is not evidence of a CRS offset: the samples remain inside the raster grid, the terrain and road share the same local UTM origin, and the validator explicitly transforms to the raster's declared EPSG:4326 CRS. A more detailed per-station diagnostic is still needed before selecting a grading strategy.

## Next geometry gate

1. Add per-station cross-section sampling across the road width, not only at the centerline.
2. Build a terrain-following road top profile with controlled crown/banking and explicit cut/fill transitions where crossfall is too steep.
3. Keep the road as a separate editable geometry layer above the terrain, rather than deforming the terrain mesh to hide intersections.
4. Apply the same clearance gate to shoulders; do not label the shoulder blockout terrain-conformed until it passes.
5. Extend the report with worst-sample coordinates and station/side attribution so failures can be traced to exact locations.
6. Re-run the full pipeline and review the updated GLB and previews before accepting the geometry.

## Limitations

- GEDTM30 remains a coarse approximately 30 m terrain source. It is suitable for broad terrain shape, not final road grading or roadside cut/fill decisions.
- The current validator samples upward-facing triangle vertices and centroids; it is not a complete triangle-triangle intersection proof.
- Positive clearance against this DTM would still not establish survey accuracy or engine collision correctness.
- The GPX route remains a candidate and still requires manual review against current aerial imagery, particularly the previously documented OSM deviation cluster.

## Preview

The environment preview is a scale/composition blockout only. Tree, rock and slope placements remain art assumptions; they are not mapped roadside assets.
