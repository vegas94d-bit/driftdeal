# Driftdeal — Big Akhun level package

This folder contains the source pipeline for the first complete location package.

## Scope
- Road route from the Sputnik access area to the Big Akhun summit.
- OSM road-network extraction and shortest-path reconstruction.
- WGS84 GeoJSON export with route centerline and road-network context.
- A neutral level manifest for later engine import.
- A Blender road-ribbon blockout generated from the reviewed centerline.

## Current status
The route endpoints are reference anchors, not surveyed game coordinates:
- Start: 43.540444, 39.804925 (Sputnik access area)
- Finish: 43.550395, 39.843507 (summit area)

The generator tries several public Overpass mirrors sequentially, downloads current OpenStreetMap road ways in the corridor, reconstructs a directed graph (including OSM one-way and reverse-one-way tags), and finds a candidate route. It snaps only to usable road-graph nodes and stops if either anchor is more than 400 m from the network. The report records both snap distances. Review the resulting GeoJSON against OSM before treating it as production geometry.

No fictional road segments are added. The script fails if the graph cannot connect the anchors. No generated route or Blender mesh is committed yet.

## Build pipeline

Requires Python 3.10+ and internet access for the OSM extraction step. The builder uses sequential Overpass failover (`overpass-api.de`, Private.coffee, then VK Maps); if all endpoints fail, it reports each failure without writing a partial route.

From the repository root:

    python tools/ahun/build_ahun.py
    python tools/ahun/validate_ahun.py

The validation step checks WGS84 coordinates, source bounds, duplicate vertices, suspicious gaps, route length, anchor snap distances, and consistency with the build report. Run the offline graph-builder unit tests with `python -m unittest discover -s tools/ahun -p 'test_*.py'`. Passing these checks does not replace visual comparison against OpenStreetMap.

After reviewing the candidate route, install Blender and run:

    blender --background --python tools/ahun/geojson_to_blender.py

This creates `generated/ahun_road_blockout.blend` and `generated/ahun_road_blockout.fbx`. The initial road width (6.5 m) is an explicit blockout assumption, not a surveyed measurement. The mesh is flat: elevation, banking, terrain, shoulders, barriers, and collision geometry remain separate downstream tasks.

## Outputs

The OSM builder writes:
- `generated/network.geojson`
- `generated/route.geojson`
- `generated/build_report.json`

The Blender stage writes:
- `generated/ahun_road_blockout.blend`
- `generated/ahun_road_blockout.fbx`

Generated outputs are intentionally not committed until the source route has been reviewed.

## Coordinate conventions and licensing
Source GeoJSON uses WGS84 longitude/latitude. The report includes a metric length estimate. Engine-specific meshes, shoulders, terrain, barriers, and collision geometry are downstream products and must not be baked into source centerline data.

The scripts use OpenStreetMap data. Preserve attribution and comply with ODbL when redistributing derived data.
