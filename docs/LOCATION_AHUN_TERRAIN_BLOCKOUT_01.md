# Big Akhun — terrain and draped road blockout 01

## Status

First engine-neutral 3D terrain + road package generated successfully in GitHub Actions. The outputs are prototype geometry, not a finished Unreal level.

## Elevation source

- Source: OpenGeoHub GEDTM30 filtered global DTM.
- Nominal source spacing: approximately 30 m. Mesh density does not imply higher source detail.
- CRS: WGS84 source raster; geometry projected to UTM zone 37N (EPSG:32637).
- Crop: 39.795–39.875 E, 43.530–43.560 N.
- Raster crop: 320 × 120 cells; 38,400 terrain vertices; 75,922 triangles.
- NoData in the selected crop: 0 cells. No interpolation was required.
- Terrain is a broad mountain blockout, not surveyed high-resolution terrain.

## Candidate road

- Source: published southwest Ahun ascent GPX from quaeldich.de.
- Centerline: 454 points; approximately 10.21 km.
- Candidate route elevation: 10–662 m.
- Road width: 6.5 m, an explicit blockout assumption, not a measured road width.
- Road slab thickness: 0.16 m.
- Road top is bilinearly sampled from the DTM with 0.15 m visual clearance.
- Road and terrain GLBs share the same EPSG:32637 local origin.
- Road mesh: 1,816 vertices, 3,628 faces; watertight.
- GPX-to-DTM sampled elevation comparison: RMSE 4.43 m; maximum absolute difference 14.26 m.

## Important route validation note

The GPX remains a candidate, not an authoritative surveyed centerline. The terrain preview shows a small summit-area out-and-back/loop-like section. Compare that section and the full road alignment against current OSM road geometry and aerial imagery before treating the route as final. Do not silently trim or invent road geometry.

## Current package contents

The CI artifact `ahun-3d-road-blockout` contains:
- `ahun_terrain_blockout.glb` — terrain surface.
- `ahun_road_blockout.glb` — draped road slab.
- `ahun_terrain_crop.tif` — source crop used for the terrain.
- `ahun_terrain_preview.png` — elevation surface with candidate GPX overlay.
- Route GeoJSON, road plan, width detail, elevation comparison, and JSON build reports.

## Not yet built

No road shoulders, cut/fill banks, retaining walls, barriers, markings, drainage, vegetation, rocks, buildings, collision tuning, materials, or Unreal scene. The next geometry pass should validate the route, then establish road shoulders and terrain transition before adding roadside assets.
