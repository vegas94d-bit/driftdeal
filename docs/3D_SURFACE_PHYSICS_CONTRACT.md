# Driftdeal 3D Surface / Vehicle Physics Contract

Status: **proposed architecture; no engine or physics implementation selected**  
Date: 2026-12-15  
Scope: first 3D vertical slice, beginning with the Big Akhun road.

## 1. Core principle

Visual geometry and vehicle physics must be separate representations derived from
the same authoritative road-surface definition. They must not be authored as
unrelated systems and then aligned by eye.

The road surface definition is the shared contract. The render mesh may be dense,
shaded and split into visual materials. The physics representation should be
simple, deterministic and cheap to query. Both use the same coordinate frame,
stationing, width and cross-section profile.

This does **not** select Planck.js, a game engine, or a vehicle physics library.
The existing 2D game and its experimental physics prototype remain separate.

## 2. Authoritative road data

For each road station, retain at minimum:

- world position of the centerline (X, Y, Z);
- tangent and lateral direction;
- left and right road-edge positions;
- road width;
- crossfall / banking angle;
- crown profile;
- surface material ID;
- station distance along the route.

The profile is continuous between stations. Interpolation must be deterministic
and shared by render and physics exporters. Station spacing is adaptive: tighten
it through hairpins, rapid elevation changes and profile transitions; relax it
on smooth straights.

A single hard-coded width or bank angle must not be treated as surveyed truth.
Those values remain blockout assumptions until supported by better source data.

## 3. Two derived representations

### 3.1 Render representation

- Detailed road top and thickness geometry.
- Separate shoulder, curb, markings, barriers and roadside assets.
- Visual smoothing, normals, material layers and LOD are allowed.
- Render-only detail must not change the collision surface.

### 3.2 Physics representation

Initial candidate: a lightweight triangulated road ribbon generated from the
same station/cross-section data. It may use fewer cross-section samples than the
render mesh, but must preserve the same top surface within a declared tolerance.

At a queried world position, the surface sampler returns:

- height;
- surface normal;
- material ID;
- longitudinal and lateral surface directions;
- validity / outside-road status.

The sampler must not infer grip from visual material names or texture pixels.
Grip coefficients belong to explicit physical material data.

## 4. Vehicle contact contract

Each wheel queries the surface independently at its contact patch. The result
feeds that wheel's tire calculation:

1. Surface normal and gravity determine the local normal load, with suspension
   load transfer handled by the vehicle model.
2. Longitudinal and lateral tire forces are computed in the local contact frame.
3. Combined-slip limits prevent the tire from producing unlimited force.
4. The selected material supplies baseline grip and optional roughness /
   bump parameters.
5. Temperature, pressure and wear modify the tire state, not the road geometry.

The road must not directly set a car's velocity or yaw. It supplies contact
geometry and material properties; the vehicle and tire models produce forces.

## 5. Material model

Use stable IDs, not free-form labels, for example:

- asphalt_dry;
- asphalt_wet;
- concrete;
- gravel;
- dirt;
- grass.

Each material definition may contain longitudinal grip, lateral grip,
rolling resistance, roughness scale and optional wetness response. Exact
coefficients are not selected here; they require controlled vehicle tests.

A visual shader may make wet asphalt look wet, but the physical wetness value
must come from the same material/environment state rather than visual inference.

## 6. Terrain and off-road

The road ribbon owns the drivable road surface. The terrain mesh owns the
surrounding landscape. Their overlap is not allowed to create ambiguous contact
surfaces.

Where a wheel leaves the road corridor, the sampler should query the terrain or
an explicit roadside collision surface and return its material. It must not
continue returning asphalt simply because the nearest road centerline is close.

Shoulders remain a separate surface class until their geometry and clearance
are validated. A provisional shoulder must not silently behave as full-grip
asphalt.

## 7. Performance and determinism

- Build the surface query structure offline with the track package.
- Use a spatial index (uniform grid, BVH or equivalent) to locate candidate
  road segments / triangles; do not scan the entire route per wheel per frame.
- Cache the last segment for each wheel and search nearby segments first.
- Keep physics queries deterministic and independent of render frame rate.
- Run vehicle physics at a fixed timestep; interpolate only presentation.
- Render LOD and visual tessellation must not alter physics results.

## 8. Validation gates

A track is not physics-ready until all of these pass:

1. Road mesh and physics surface share the same local coordinate frame.
2. Cross-section height and normal agree within an explicit tolerance.
3. No unintended gaps or self-intersections in the drivable corridor.
4. Road-to-shoulder and road-to-terrain transitions have defined ownership.
5. Each material boundary is testable and reproducible.
6. A test vehicle can drive straight, brake, corner and drift across known
   sections without unexplained force discontinuities.
7. Clearance diagnostics pass against the available terrain source; coarse DTM
   success is not represented as survey-grade validation.

For the current Ahun blockout, the GEDTM30 source is approximately 30 m resolution.
It is suitable for broad terrain shape and preliminary crossfall estimates,
not final grading, collision accuracy or roadside cut/fill decisions.

## 9. Current implementation boundary

Already present in the Ahun tooling:

- GPX-derived centerline;
- terrain blockout and shared local UTM frame;
- separate procedural road slab;
- variable per-station bank input in the road mesh builder;
- dense road/shoulder clearance screening.

Not yet implemented or accepted:

- final cross-section profile with cut/fill transitions;
- terrain-conformed shoulders;
- authoritative exported physics surface package;
- runtime surface sampler / spatial index;
- integration with any 3D vehicle physics model;
- vehicle validation on the Ahun track.

## 10. Open decisions

The following remain open until a working vertical slice provides evidence:

- 3D engine and runtime physics stack;
- triangle-ribbon versus sampled heightfield representation;
- tire model and suspension implementation for the 3D branch;
- material coefficients and wet-surface response;
- required target hardware and query budget.

The 2D game's current Pacejka-based model and the separate Planck.js prototype
must not be silently merged into this 3D architecture. Reuse should follow
measurement and explicit approval.
