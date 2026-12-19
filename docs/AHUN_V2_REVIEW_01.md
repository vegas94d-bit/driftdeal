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

## Additional road-to-terrain clearance screening

I sampled the upper and lower road/shoulder mesh vertices and compared their elevations with a linear interpolation of the terrain mesh's upward-facing surface vertices at matching XY coordinates. This is a useful clearance screen, but not a full triangle-triangle intersection test.

- Road top above terrain: 0.172–0.288 m; median approximately 0.209 m.
- Road underside above terrain: 0.012–0.128 m; median approximately 0.049 m.
- Shoulder top above terrain: 0.018–0.357 m; median approximately 0.188 m.
- Shoulder underside relative to terrain: -0.102 to +0.237 m; median approximately +0.068 m.

Interpretation: the sampled road slab is above the DTM surface throughout this screen; it is not visibly buried in the coarse terrain mesh, but has a small clearance gap beneath it. The shoulder slabs are less consistent: some sampled underside points fall below the interpolated terrain surface while others float above it. The shoulder/terrain join therefore still needs conforming or a more precise triangle-level intersection and cut/fill pass. The coarse DTM30 is not adequate to certify final grading.

## Assessment

The supplied v2 package is structurally valid and the road mesh follows its supplied centerline very closely. The claimed route length and grade range are reproducible from the GeoJSON. The road and shoulder meshes are closed solids and the combined scene retains descriptive layer names.

## Not yet validated

- Import and material/scale behavior in the target game engine.
- Exact road/terrain triangle intersections, cut/fill correctness and terrain conformity.
- Survey accuracy of the GPX-derived route and the reported local GPX deviations.
- Whether the forest/rock placement is artistically and geographically correct. The scene metadata explicitly describes vegetation as procedural art assumptions, not surveyed vegetation.
- Gameplay suitability of the tightest hairpins for the intended drift car.

## Recommendation

Accept v2 as the current geometry candidate for engine-import testing, not as final terrain or gameplay geometry. The road ribbon clears the current DTM30 sample, but the shoulders need further terrain conformity. Keep DTM30 and large local cut/fill areas provisional. Do not begin dense forest art dressing until the road/terrain relationship and engine import are reviewed.
