# Driftdeal — UE5 Visual Production Plan 01

Status: proposed production direction; no engine migration or runtime implementation has been performed.

## Decision

Keep the existing JavaScript/Canvas build as the playable physics and handling prototype. Treat Unreal Engine 5 as the leading target for the eventual high-fidelity 3D presentation, subject to a small technical validation before committing to a full migration.

The two tracks have a clear boundary:
- **Prototype track:** vehicle response, scoring, drift rules, input feel, quick iteration.
- **3D production track:** environment, vehicle presentation, lighting, materials, effects, camera and replay.

Do not rewrite the current game until a representative UE5 scene proves that the target look and target hardware budget are achievable.

## Visual identity

Driftdeal is underground street-drift documentary, not glossy motorsport and not a 2000s neon arcade racer.

Core visual language:
- Japanese mountain roads, industrial edges, small garages and real street locations.
- Graphite, cold asphalt gray, dirty concrete, faded white and restrained tail-light red.
- Directional pools of light from headlights, brake lamps and sparse street lighting.
- Used surfaces: patched asphalt, rubber, grime, chipped paint, weathered barriers.
- Cinematic framing with restrained grain and lens artifacts. VHS/MiniDV treatment belongs primarily to replay/camera modes, not permanently over the gameplay image.

## First visual proof

Build one compact vertical slice on the Big Akhun route:
1. One road segment with real route curvature, not a fabricated loop.
2. One C33-class sedan with recognizable proportions and no unlicensed OEM marks.
3. One camera setup, initially high follow / top-down-oblique, with a later chase-camera variant.
4. A complete lighting pass for dusk or night.
5. Road material, terrain edge, rock/forest silhouettes and safety barriers.
6. Tire smoke, skid marks, brake lights and headlight response.
7. A short replay mode with optional analog treatment.

The proof is successful when the road reads clearly at gameplay distance, the car feels planted in the world, and the scene retains the intended underground mood without relying on excessive post-processing.

## UE5 feature strategy

Use features selectively:
- Nanite only where asset geometry benefits; do not assume every foliage or vehicle asset should use it.
- Lumen as a quality target, with a fallback lighting configuration for constrained hardware.
- Material instances for asphalt, concrete, paint, glass and rubber.
- Decals or spline-based meshes for road markings, tire traces and grime.
- Niagara for tire smoke, dust and sparks.
- Data-driven road and segment definitions so geometry can be rebuilt without hand-editing the level.
- Separate gameplay camera and replay camera post-process profiles.

## Hardware and scalability

The current development laptop has an RTX 3060 Laptop GPU with 6 GB VRAM and 16 GB system RAM. This is a constrained development target, not a promise of maximum UE5 settings.

For the first proof:
- Use a small streaming/working area, not a large open world.
- Keep texture sizes and material complexity under control.
- Avoid stacking expensive translucent effects.
- Provide Low / Medium / High scalability presets.
- Validate frame time and VRAM in an actual editor build before increasing scene density.
- Treat a future workstation upgrade as a production scaling step, not a prerequisite for writing the pipeline.

## Asset pipeline

Every asset must have a source and a status:
- `reference_only`: visual reference; not game-ready.
- `concept`: generated or painted exploration.
- `approved_direction`: user-approved style direction.
- `production_candidate`: imported and technically checked.
- `final`: approved in the target scene.

Prefer original or properly licensed assets. Track attribution and license for external models, textures, scans and map-derived data. Do not use generated mood images as geometry or as evidence of real road shape.

## Technical gates before migration

**Gate V1 — scene feasibility**
- Create a greybox UE5 scene with one road segment and a placeholder sedan.
- Confirm camera scale, road readability, lighting direction and target mood.

**Gate V2 — representative asset pass**
- Replace placeholders with a production-candidate road material, barrier, terrain/rock set and vehicle blockout.
- Measure frame time and memory on the available laptop.

**Gate V3 — vehicle integration**
- Connect a simple vehicle actor to the existing handling model through a documented interface.
- Do not silently change or replace the selected experimental physics calibration.
- Compare the same input traces in the prototype and UE5 scene.

**Gate V4 — decision**
- Continue UE5 production only if visual quality, performance and workflow are acceptable.
- Otherwise revise the rendering scope before migrating gameplay code.

## Explicit non-goals for this proof

No open world, multiplayer, full vehicle roster, economy, progression system, full garage feature set or final physics certification. These remain later product work.
