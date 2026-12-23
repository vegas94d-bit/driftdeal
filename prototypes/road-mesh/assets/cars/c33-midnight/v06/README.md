# Laurel C33 Midnight v0.6 — runtime asset

Original Driftdeal concept asset. Two self-contained glTF 2.0 binary exports, validated by Blender 4.3.2 and binary checks.

- `C33_Midnight_v06.glb`: 75,970 triangles; close camera.
- `C33_Midnight_v06_LOD1.glb`: 28,691 triangles; distance.
- Both have five primitives, one PBR material, three embedded atlas maps, and no external resources. Scale: meters; +Y up, -X forward; origin on ground between axles; wheelbase 2.67 m. Approx dimensions: 4.667 x 1.879 x 1.316 m.
- Wheel pivots: `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`. Retain parent camber; spin corresponding RimTyre mesh about its local glTF Z axis. For steering use a separate parent transform. Approx rolling radius 0.336 m.
- 192 sampled wheel-spin checks showed no body intersections at static ride height and zero steering. Steering clearance, suspension travel, vehicle performance and integration remain untested. No interior, collision model, or switchable lighting in this asset.

## Integration checkpoint

Load in the existing road-mesh demo, align model coordinates to the current vehicle state, preserve established physics and route geometry, and do not touch the main 2D game. Validate loading, scale, facing, independent wheel transforms, fallback, first driving test, and screenshots. Do not merge main. Original editable asset and private research remain outside this public repository.

SHA-256:
- LOD0: `6c3d16a6e9abf710c25c58389992a74a27e7eeb548d78ac250842e516dafd30b`
- LOD1: `5c740f6d782db68cbaecb0d760cc459d5983b4f8e4d962b3d66f4db07e0836d4`
