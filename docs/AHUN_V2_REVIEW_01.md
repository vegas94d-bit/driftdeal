# Ahun v2 package review

Date: 2026-12-15
Input: user-supplied `ahun_road_v2.zip`

## Package inventory

- `ahun_environment_v2.glb` — assembled scene with terrain, road, shoulder slabs, forest, rock scatter and distant rock slopes.
- `ahun_road_v2.glb` — standalone road ribbon.
- `ahun_shoulder_v2.glb` — standalone shoulder slabs.
- `ahun_terrain_v2.glb` — standalone terrain blockout.
- `centerline_v2.geojson` — smoothed GPX-derived centerline.

## Checks performed

- GLB files parse successfully as glTF 2.0.
- Combined scene contains six named geometry layers. Scene metadata identifies the shared coordinate frame as EPSG:32637 with a shared local origin.
- Centerline contains 4,950 points. Reprojected length: approximately 9,898.8 m.
- Road mesh: 49,500 vertices, 98,996 faces; watertight.
- Shoulder mesh: 39,600 vertices, 79,192 faces; watertight.
- Road ribbon width: 6.50 m (measured across mesh sections).
- Road slab thickness: 0.16 m (top/bottom mesh separation).
- Road centerline sampled from the mesh aligns to the supplied GeoJSON centerline within 0.007 m maximum in the shared local frame.
- Centerline grade from the supplied elevation values: approximately -0.36% to +10.82%.
- Local curvature check is window-dependent: minimum radius about 5.46 m using a 5 m half-window, and 7.56 m using a 10 m half-window. This is consistent with a tight hairpin; it is not a vehicle-swept-path or gameplay validation.
- Terrain blockout: 53,648 vertices and 106,997 faces.
- Forest layer: 780,566 vertices and 1,484,804 faces. Nearest forest-vertex to road-vertex distance is 2.17 m in this mesh-level screening. Rock scatter minimum is 2.95 m; distant rock slopes minimum is 6.04 m. These are proximity screens, not a full triangle-collision test.

## Assessment

The supplied v2 package is structurally valid and the road mesh follows its supplied centerline very closely. The claimed route length and grade range are reproducible from the GeoJSON. The road and shoulder meshes are closed solids and the combined scene retains descriptive layer names.

## Not yet validated

- Import and material/scale behavior in the target game engine.
- Exact road/terrain triangle intersections, cut/fill correctness and terrain conformity.
- Survey accuracy of the GPX-derived route and the reported local GPX deviations.
- Whether the forest/rock placement is artistically and geographically correct. The scene metadata explicitly describes vegetation as procedural art assumptions, not surveyed vegetation.
- Gameplay suitability of the tightest hairpins for the intended drift car.

## Recommendation

Accept v2 as the current geometry candidate for engine-import testing, not as final terrain or gameplay geometry. Keep the DTM30 terrain and large local cut/fill areas provisional. Do not begin dense forest art dressing until the road/terrain relationship and engine import are reviewed.
