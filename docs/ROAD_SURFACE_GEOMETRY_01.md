# Driftdeal — procedural road surface geometry 01

Status: engine-neutral generator integrated into the Ahun blockout. Initial numeric values are explicit art/blockout assumptions, not surveyed road measurements.

## Layer architecture

1. Terrain remains the base elevation surface.
2. A separate closed road slab is generated from a local metric XYZ centerline.
3. The road cross-section is parameterized independently of the terrain mesh.
4. Roadside shoulders are generated as independent left/right closed slabs; cut/fill transitions, barriers and drainage remain separate layers.
5. Asphalt appearance (aggregate, wear, rubber, cracks, patches and markings) is a material/decal layer, not baked into the collision profile.

## Geometry generator

`tools/ahun/build_ahun_road_surface.py` builds an engine-neutral watertight mesh. Inputs:
- centerline: Nx3 local metric coordinates;
- width: scalar or per-station array;
- banking: scalar or per-station angle array (positive raises the left edge);
- crown: center height relative to the road edges;
- thickness: slab depth;
- optional deterministic micro-roughness for render-only use;
- odd number of cross-section samples;
- optional adaptive subdivision of long centerline segments, preserving endpoints and the original polyline.

The generator validates finite inputs, non-zero consecutive plan-view segments, station tangents, width limits, bank limits, closed topology, plan-view footprint self-intersection and non-degenerate triangle area. It also records a dimensionless triangle aspect indicator for mesh diagnostics. Adaptive subdivision is now used by the Ahun blockout at a maximum 12 m station spacing; inserted points are linearly interpolated in XYZ, so the source route is densified but not smoothed or displaced. The footprint test includes both road edges and the end caps, so a tight hairpin cannot silently fold one carriageway edge through the other. The same source parameters can later feed an Unreal spline/mesh component or another runtime implementation.

## Current Ahun integration

`tools/ahun/build_ahun_mesh.py` now calls the independent generator. The current blockout deliberately uses:
- 6.5 m constant width;
- 0.16 m slab thickness;
- five cross-section samples;
- 0.025 m crown;
- zero banking;
- zero geometric micro-roughness;
- road elevation sampled from GEDTM30 with 0.15 m visual clearance.

Width is still a blockout assumption. The present GPX/DTM data do not establish surveyed pavement edges, camber or banking.

The current pipeline also exports `ahun_shoulder_blockout.glb`: two separate shoulder slabs up to 1.25 m wide and 0.12 m thick. The inner edge follows the road edge; the outer edge has a provisional 0.12 m drop. The width may be reduced independently per side to avoid plan-view footprint intersections. A separate `ahun_shoulder_terrain_diagnostics.json` samples the coarse GEDTM30 at the outer edge and records implied crossfall and residuals, but does not deform the shoulder mesh. `ahun_shoulder_cut_fill_candidates.geojson` exports the flagged outer-edge stations as map points for later terrain-source review; these are screening candidates, not surveyed cut/fill boundaries. This separation is intentional: the approximately 30 m DTM is too coarse to define metre-scale shoulder grades or a detailed cut/fill solution. All dimensions remain art assumptions. Per-station width and bank profiles are supported by the generator but must not be invented for the production road.

## Runtime and visual separation

- Collision should use a stable road surface without stochastic micro-roughness.
- Fine asphalt grain, cracks, patches and rubber should be shader/decal detail.
- Larger physical defects should be authored as explicit geometry or collision modifications with bounded dimensions.
- The rendered road and vehicle collision surface must share the same centerline, width and cross-section profile.
- Terrain blending and cut/fill should be solved around the road; do not deform the road to hide coarse DTM errors.

## Next validation

- Compare the road edges against aerial imagery or measured widths.
- Derive bank/camber profiles only from reliable cross-section data or deliberately approved art direction.
- Add station-level profile data and preview cross-sections through tight bends.
- Plan-view footprint self-intersection and tight-hairpin folding checks are implemented and covered by offline tests.
- 3D triangle area and aspect-indicator checks are implemented; the current footprint check remains a plan-view guard, not a full 3D collision or terrain-clearance proof.
- Next: use a higher-resolution terrain/road-edge source to replace the broad DTM shoulder sampling and build explicit cut/fill transitions. The present 30 m DTM cannot justify metre-scale edge elevations or detailed roadside grades.
- Add curvature-aware subdivision/smoothing only where supported by source geometry; do not smooth away measured route bends.
- Export the same parameters to UE5 and compare the imported mesh against the engine-neutral GLB.
