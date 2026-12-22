# Driftdeal — Big Akhun level package

This folder contains the source pipeline for the first complete location package.

## Scope
- Road route from the Sputnik access area to the Big Akhun summit.
- A published GPX ascent track as the primary candidate centerline.
- OpenStreetMap road-network extraction as an independent fallback/reference.
- WGS84 GeoJSON export with route centerline and source metadata.
- A Blender road-ribbon blockout that preserves GPX elevation when supplied.

## Current status
The route endpoints are reference anchors, not surveyed game coordinates:
- Start: 43.540444, 39.804925 (Sputnik access area)
- Finish: 43.550395, 39.843507 (summit area)

A useful source has been located: quaeldich.de publishes a GPX download for the southwest ascent from Sochi. Its route description identifies the start opposite Hotel Sputnik and reports 10.2 km / 650 m ascent. The GPX is downloaded at build time and is not copied into this repository. Source page: https://www.quaeldich.de/paesse/achun/befahrungen/suedwestauffahrt-von-sotschi/

The importer checks that the track stays inside the Ahun source bounds, starts and finishes near the reference anchors, and has a plausible length. It preserves elevation values where all trackpoints provide them. This is a community GPX track, not a surveyed engineering alignment: compare it against current OSM and aerial imagery before treating it as production geometry.

## Build pipeline

Requires Python 3.10+ and internet access for source download.

From the repository root, build from the published ascent track:

    python tools/ahun/build_ahun_from_gpx.py
    python tools/ahun/validate_ahun.py

If the GPX source is unavailable, build a separate OSM-derived candidate:

    python tools/ahun/build_ahun.py
    python tools/ahun/validate_ahun.py

The OSM builder tries several public Overpass mirrors sequentially, reconstructs a directed road graph (including one-way and reverse-one-way tags), and stops if either anchor is more than 400 m from the drivable network. The GPX and OSM builders write to the same generated route paths, so run one source at a time and record which source produced the current candidate.

Run the offline tests with:

    python -m unittest discover -s tools/ahun -p 'test_*.py' -v

The checks cover OSM graph directionality, endpoint snapping, Overpass failover, and GPX parsing/elevation. Passing automated checks does not replace visual comparison against current map imagery.

The terrain stage also runs a broad corridor screening pass:

    python tools/ahun/analyze_ahun_corridor.py

It samples the GEDTM30 surface on both sides of the candidate route at 30, 60, and 90 m offsets and exports `generated/ahun_terrain_candidates.geojson` (sample points), `generated/ahun_terrain_candidate_zones.geojson` (aggregated continuous runs), `generated/ahun_corridor_analysis.json`, and a review PNG. These are low-confidence `terrain_candidate` points only. They are not cliff, retaining-wall, guardrail, drainage, or road-edge detections; do not use them as real-world placements without imagery review. The source DTM is approximately 30 m and cannot resolve roadside details.

A separate unplaced roadside art kit is built with:

    python tools/ahun/build_ahun_roadside_kit.py

It exports `generated/ahun_roadside_kit_blockout.glb`, `generated/ahun_roadside_kit_preview.png`, and a report. The review render uses the same geometry as the GLB and labels the kit as unplaced art assumptions. The kit contains provisional guardrail, concrete wall, dry-stone wall, and drainage-channel proxies. All are tagged `art_assumption`, displayed separately for review, and are not placed along the real route. The guardrail is a silhouette proxy, not an engineering-accurate or collision-rated barrier.

The automated pipeline also creates an engine-neutral GLB road slab and visual previews:

    python -m pip install -r tools/ahun/requirements-geometry.txt
    python tools/ahun/build_ahun_mesh.py

Outputs include `generated/ahun_road_blockout.glb`, a full route plan, a 1.3 km width-detail view, an elevation profile, and a mesh validation report. The GLB is importable into Blender and can be used as an engine-neutral geometry handoff.

For a native Blender file and FBX export, install Blender and run:

    blender --background --python tools/ahun/geojson_to_blender.py

The initial road width (6.5 m) and thickness (0.16 m) are explicit blockout assumptions, not surveyed measurements. The mesh follows the GPX elevation profile. Banking, terrain, shoulders, barriers, markings, and collision geometry remain separate downstream tasks.

## Outputs

The builders write:
- `generated/route.geojson`
- `generated/build_report.json`
- `generated/network.geojson` (OSM builder only)

The mesh stage writes:
- `generated/ahun_road_blockout.glb`
- `generated/ahun_route_plan.png`
- `generated/ahun_road_width_detail.png`
- `generated/ahun_elevation_profile.png`
- `generated/mesh_report.json`

The Blender stage writes:
- `generated/ahun_road_blockout.blend`
- `generated/ahun_road_blockout.fbx`

Generated outputs are intentionally not committed until the source route has been reviewed.

## Coordinate conventions and source attribution

Source GeoJSON uses WGS84 longitude/latitude; GPX elevation is stored as the third coordinate where available. The quaeldich.de GPX source page and contributor attribution should be retained in project documentation. Check the source site's terms before redistributing derived GPX data or public builds.

The OSM builder uses OpenStreetMap data. Preserve attribution and comply with ODbL when redistributing OSM-derived data.


## Vegetation prototype library

Build the unplaced vegetation kit with:

    python tools/ahun/build_ahun_vegetation_kit.py

It exports `generated/ahun_vegetation_kit_blockout.glb`, `generated/ahun_vegetation_kit_preview.png`, and a JSON report. The first library contains tall and compact conifers, a broadleaf silhouette, and a low roadside shrub. These are reusable stylized art prototypes only; they are not botanically verified species and are not placed along the Ahun route. The coarse GEDTM30 raster is not used to scatter individual trees. Forest density, clearings, roadside setbacks, and species mix require aerial/street-level reference review before a placement pass.

## Procedural road surface

The Ahun road slab is now generated by the engine-neutral `tools/ahun/build_ahun_road_surface.py` module rather than a one-off ribbon builder. It supports per-station width and banking profiles, a crowned cross-section, closed slab thickness, deterministic optional render roughness, and watertightness checks. The current blockout uses a constant 6.5 m assumed width, 0.16 m thickness, 25 mm crown, zero banking and no geometric micro-roughness; none of these values should be mistaken for surveyed pavement measurements. See `docs/ROAD_SURFACE_GEOMETRY_01.md` for the layer architecture and runtime/collision separation.

## First assembled environment blockout

The oblique review PNG draws the actual faceted rock-slope and outcrop/boulder meshes as polygon geometry, rather than showing only point markers for their placement. Tree crowns remain simplified markers in this diagnostic view; the GLB contains the full tree meshes. The preview is a technical blockout visualization, not a final lighting/material render.

The CI pipeline also assembles a combined terrain + candidate road + provisional forest scene:

    python tools/ahun/build_ahun_scene_blockout.py

Outputs:
- `generated/ahun_environment_blockout.glb` — combined engine-neutral scene in the shared local UTM coordinate frame.
- `generated/ahun_environment_preview.png` — plan-view composition preview.
- `generated/ahun_environment_3d_preview.png` — oblique terrain/road/tree-scale review image.
- `generated/ahun_environment_report.json` — provenance, seed, placement bounds and limitations.

Tree placement is deterministic and seeded. Provisional trees are grouped into irregular patches on both sides of the candidate road, with variable patch lengths, clear gaps, one or two staggered rows, mixed silhouettes and 16–145 m nominal setbacks. Each instance records its side, row and provisional patch ID and is tagged `art_assumption`. This is a composition system, not a reconstruction of real forest boundaries: the coarse DTM cannot identify individual trees or woodland edges. No roadside barriers, walls, drainage or buildings are placed in this assembled pass. Offline tests cover determinism, two-sided/multi-row patch structure, provenance tags, road setbacks and prototype geometry.


## Rock and cut-slope art modules

The roadside kit includes two additional unplaced low-poly rock forms: a fractured outcrop mass and a standalone boulder. They are closed meshes with deterministic shape variation and are exported only as art-direction modules. Their presence in the kit does not indicate a mapped rock cut, exposed bedrock, or verified roadside placement at Big Akhun. Any eventual placement must be reviewed against current imagery and the road's actual sightlines and clearance.


## Procedural rock composition pass

The assembled environment adds sparse, seeded rock outcrop and boulder clusters on both sides of the candidate road. Placements are nominally 34–118 m from the candidate centerline, use separated patches and varied scale/orientation, and sample the terrain raster for ground height. These are composition placeholders tagged `art_assumption`, not detections of real rock faces, geology, or roadside objects. Plan and oblique previews include rock markers; the combined GLB contains low-poly rock meshes. Offline tests cover deterministic placement, two-sided distribution, type/provenance and road setback.


### Large rock-slope backdrop module

The roadside kit now includes rock_slope_segment_12m, a closed faceted mesh with a broken ridge silhouette. The assembled scene groups two to five modules into short distant formations on either side of the route. Modules are spaced 10.5 m apart (slight overlap against their 12 m nominal length), with a shared patch offset and restrained alignment variation so the result reads as a connected rock mass rather than isolated blocks. This is a composition rule for testing mountain-scale framing, not a claim about actual cliff geometry or placement at Ahun. The 12 × 5 × 6 m nominal envelope and all formation positions are art assumptions. Tests check closed topology, approximate dimensions, deterministic placement, and within-patch continuity.


## High-resolution DEM intake

Before detailed shoulder grading or cut/fill work, screen any candidate local GeoTIFF/COG with:

    python tools/ahun/validate_ahun_dem.py path/to/local_dem.tif

The validator records native GSD and CRS without changing or upsampling the source. See docs/AHUN_HIGHRES_DEM_INTAKE_01.md for acceptance criteria and manual provenance checks. Passing validation does not yet integrate the raster into the terrain build.
