# Ahun — high-resolution DEM intake

The current scene uses GEDTM30 (~30 m) for broad landscape shape. It is not suitable for metre-scale shoulder grading, cut/fill, ditches, or road-edge reconstruction. Do not upsample it and present interpolated pixels as new terrain detail.

## Validate a candidate local DEM

Install the terrain dependencies, then run from the repository root:

    python tools/ahun/validate_ahun_dem.py path/to/local_dem.tif

The validator accepts projected metre-based GeoTIFF/COG rasters with a native pixel size between 0.25 m and 10 m, at least 98% valid coverage in a bounded overview sample, and a broad plausible elevation range. It writes a sibling .validation.json report; use --report path.json to choose another destination.

The validator does not alter the raster, reproject it, fill NoData, or claim survey accuracy. It records CRS, native pixel dimensions/GSD, bounds, sampled elevation range, scale/offset, and coverage. It intentionally rejects geographic-degree rasters and coarse sources.

## Before production use

Manually verify:
- acquisition date and source/licence;
- horizontal CRS and vertical datum/units;
- whether the product is a bare-earth DTM or surface DSM;
- coverage across the full route corridor;
- alignment against current aerial imagery and known road edges;
- artefacts, void filling, vegetation/building contamination, and edge effects.

A successful intake report means only that the raster passed basic technical screening. It is not yet connected to the terrain/road mesh build and is not evidence of surveyed accuracy.
