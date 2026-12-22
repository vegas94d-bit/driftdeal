# Big Akhun — Unreal Scene Specification 01

Status: scene brief / implementation contract. This is not a built Unreal level and contains no verified road mesh.

## Scene purpose

Prove the Driftdeal visual identity in a short, representative mountain-road section. The scene must be driven by the approved road source data once the OSM route extraction has been run and reviewed.

## Required scene layers

1. **Road source**
   - Import the reviewed centerline from `generated/route.geojson`.
   - Preserve the original WGS84 source separately.
   - Convert coordinates to a local metric coordinate system before mesh generation.
   - Do not infer road width, banking, elevation or barriers from the centerline alone.

2. **Road surface**
   - Generate a road ribbon from the reviewed centerline and an explicitly authored width profile.
   - Keep centerline, left edge and right edge as separate derived data.
   - Use a layered asphalt material: base aggregate, subtle roughness variation, repaired patches and restrained rubber deposits.
   - No exaggerated wet mirror finish unless the chosen weather/time-of-day calls for it.

3. **Terrain and roadside**
   - Terrain elevation must come from a documented elevation source or deliberate art direction.
   - Add rock, soil, vegetation and retaining edges only after the road footprint is established.
   - Keep foliage and roadside props outside the drivable envelope and sightlines.

4. **Safety and street details**
   - Barriers, posts, reflectors and signs should follow the real road where verified.
   - Missing real-world detail must remain an explicit art decision, not be represented as surveyed fact.
   - Avoid decorative neon and generic racing-event infrastructure.

5. **Vehicle**
   - Placeholder vehicle first; C33 production model later.
   - Prioritize silhouette, wheelbase, ride height, wheel fitment, glass and lighting.
   - Use original/unbranded details; no copied OEM badges or unlicensed logos.

6. **Lighting and atmosphere**
   - First target: overcast late dusk transitioning into night, with controlled pools of artificial light.
   - Headlights and tail lights should contribute to the scene composition.
   - Fog is localized and subtle; do not obscure road reading.
   - Replay profile may add restrained MiniDV grain, bloom and lens artifacts.

## Camera requirements

- Gameplay camera: high follow / top-down-oblique, readable enough to judge road placement and drift angle.
- Replay camera: lower cinematic chase or roadside angle, with optional analog treatment.
- Keep camera effects independent of vehicle physics and scoring.

## Validation checklist

- [ ] Route geometry generated from OSM and visually checked against the source map.
- [ ] Road width and elevation have documented provenance or are explicitly art-authored.
- [ ] Road mesh has no self-intersections at tight bends.
- [ ] Vehicle remains visible and readable through consecutive bends.
- [ ] Barriers and props do not intrude into the intended driving corridor.
- [ ] Headlights, brake lights and smoke read at gameplay camera distance.
- [ ] Frame time and VRAM measured on the target development laptop.
- [ ] Scene assets have license/source and status metadata.

## Current blockers

- The route extraction script exists, but no generated GeoJSON has yet been committed.
- Start/finish anchors are approximate reference points and need snapping review.
- Road width, elevation, terrain, barriers and collision meshes are not yet established.
- No Unreal project, level, vehicle mesh or production material has been created.

## Acceptance

This scene is accepted as the first visual proof only after the checklist is reviewed in a running UE5 build. Documentation or a mood image alone does not count as a completed scene.
