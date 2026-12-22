# Ahun vegetation production plan 01

## Purpose

Create a reusable stylized vegetation library for the Ahun mountain-road vertical slice. The first deliverable is a small engine-neutral prototype kit, not a finished forest and not a claim about exact botanical species or surveyed tree positions.

## Visual direction

- Mountain forest should read as dense, layered, and naturally irregular rather than as a uniform wall of identical conifers.
- Use multiple silhouette families and scale variation. Keep the distant canopy mass calmer; reserve individual branch and leaf detail for near-road assets.
- Roadside vegetation must preserve clear sightlines around bends and must not obscure the road edge, signs, guardrails, or player camera.
- Avoid a generic alpine-pine look. Final species mix and foliage character require current local photo/aerial references for the Sochi / Ahun environment.
- Ground dressing (ferns, grasses, leaf litter, rocks, exposed soil) is a separate pass.

## Prototype library

The current unplaced GLB kit contains four art-assumption families:

1. Tall layered conifer — background forest silhouette.
2. Compact layered conifer — midground variation.
3. Clustered broadleaf tree — breaks repeated conifer silhouettes.
4. Low shrub — potential verge dressing after review.

All dimensions are provisional art controls. These models are intentionally low-poly and engine-neutral. They are not botanically accurate and should be replaced or refined after the first visual review.

## Placement rules — not yet implemented

1. Obtain current aerial imagery and street-level reference along the candidate GPX route.
2. Mark visible forest boundaries, clearings, road cuts, utility corridors, buildings, and sightline openings as review layers.
3. Build a placement mask in the same EPSG:32637 local frame as the road and terrain.
4. Exclude the road surface and a configurable safety verge from tree placement. Do not infer the verge width from the 30 m DTM.
5. Use clustered, seeded distribution with density gradients and deliberate gaps; avoid uniform random scatter.
6. Place broadleaf variants as controlled silhouette breaks, not a random equal mix.
7. Use terrain only as a broad eligibility constraint. The current GEDTM30 raster cannot reliably determine individual tree locations, species, trunks, canopy clearance, or road-edge setbacks.
8. Export instances separately from source prototypes so artists can replace, move, or delete each placement.

## Current outputs

- `tools/ahun/build_ahun_vegetation_kit.py` — procedural low-poly prototype generator.
- `tools/ahun/test_ahun_vegetation_kit.py` — offline validation tests.
- `locations/ahun/generated/ahun_vegetation_kit_blockout.glb` — engine-neutral prototype library.
- `locations/ahun/generated/ahun_vegetation_kit_preview.png` — visual review render.
- `locations/ahun/generated/ahun_vegetation_kit_report.json` — dimensions, provenance, and limitations.

## Quality gates

- Every prototype remains tagged `art_assumption` until supported by reference.
- No vegetation placements are presented as real-world observations without imagery evidence.
- Tree instances must not intersect the road or block essential corner sightlines.
- The forest should read as varied layers, not repeated copies at a fixed interval.
- Keep source prototypes separate from placement data and engine-specific instancing.
- Preserve the route centerline, road mesh, and terrain geometry unchanged during vegetation work.

## Next implementation target

Create an imagery-review layer and a controllable forest-placement mask. Only after reference review should the pipeline generate a first scatter pass; use seeded clustered distribution, explicit roadside exclusion, and visible uncertainty metadata.
