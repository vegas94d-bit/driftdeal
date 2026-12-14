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

After reviewing the candidate route, install Blender and run:

    blender --background --python tools/ahun/geojson_to_blender.py

This creates `generated/ahun_road_blockout.blend` and `generated/ahun_road_blockout.fbx`. The initial road width (6.5 m) is an explicit blockout assumption, not a surveyed measurement. If the GPX includes elevation, the road ribbon follows its relative elevation profile; otherwise it remains flat. Banking, terrain, shoulders, barriers, and collision geometry remain separate downstream tasks.

## Outputs

The builders write:
- `generated/route.geojson`
- `generated/build_report.json`
- `generated/network.geojson` (OSM builder only)

The Blender stage writes:
- `generated/ahun_road_blockout.blend`
- `generated/ahun_road_blockout.fbx`

Generated outputs are intentionally not committed until the source route has been reviewed.

## Coordinate conventions and source attribution

Source GeoJSON uses WGS84 longitude/latitude; GPX elevation is stored as the third coordinate where available. The quaeldich.de GPX source page and contributor attribution should be retained in project documentation. Check the source site's terms before redistributing derived GPX data or public builds.

The OSM builder uses OpenStreetMap data. Preserve attribution and comply with ODbL when redistributing OSM-derived data.
