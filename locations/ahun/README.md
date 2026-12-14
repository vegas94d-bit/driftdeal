# Driftdeal — Big Akhun level package

This folder contains the source pipeline for the first complete location package.

## Scope
- Road route from the Sputnik access area to the Big Akhun summit.
- OSM road-network extraction and shortest-path reconstruction.
- Metric GeoJSON export with route centerline and road-network context.
- A neutral level manifest for later engine import.

## Current status
The route endpoints are reference anchors, not surveyed game coordinates:
- Start: 43.540444, 39.804925 (Sputnik access area)
- Finish: 43.550395, 39.843507 (summit area)

The generator downloads current OpenStreetMap road ways in the corridor, reconstructs a connected graph, and finds a candidate route. It writes a report with length and node count. Review the resulting GeoJSON against OSM before treating it as production geometry.

No fictional road segments are added. The script fails if the graph cannot connect the anchors.

## Build
Requires Python 3.10+ and internet access.

    python tools/ahun/build_ahun.py

Outputs in generated/: network.geojson, route.geojson, build_report.json.

The script uses OpenStreetMap data. Preserve attribution and comply with ODbL when redistributing derived data.

## Coordinate conventions
Source GeoJSON uses WGS84 longitude/latitude. The report includes a metric length estimate. Engine-specific meshes, shoulders, terrain, barriers, and collision geometry are downstream products and must not be baked into source centerline data.
