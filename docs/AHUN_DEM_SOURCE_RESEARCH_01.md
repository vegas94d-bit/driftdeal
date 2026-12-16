# Ahun — elevation source research 01

Date: 2026-12-16  
Scope: identify a defensible elevation source for the Big Akhun road corridor. This is a source-screening note, not a claim that a dataset has been acquired or validated.

## Current limitation

The pipeline currently uses GEDTM30 at approximately 30 m posting. This is acceptable for broad landscape shape only. It cannot resolve a 6.5 m road, shoulder edges, ditches, retaining structures or reliable metre-scale crossfall. Upsampling it does not add terrain information.

The existing intake validator accepts native projected GeoTIFF/COG data with metre units and 0.25–10 m pixel spacing. A candidate passing that validator is only accepted for manual review; vertical datum, source provenance, licence, DTM/DSM type and alignment still need verification.

## Candidate sources

### A. Existing Sochi airborne survey / LiDAR work — highest-value lead

A 2025 geoscience publication describes a 2020 map of hazardous geological processes for the Sochi municipal area at 1:10,000, produced using airborne laser scanning (ALS) and aerial photography (AFS). The paper also illustrates LiDAR-derived terrain models from the Aibga ridge in Krasnaya Polyana, within Sochi.

This is a strong lead that detailed local survey data may exist in the wider municipal/regional geodata workflow. It does **not** establish that the Big Akhun corridor was covered, that the source files are publicly downloadable, or that the underlying point cloud/DTM can be reused. Next action: identify the 2020 survey project owner and request coverage metadata plus a bare-earth DTM or classified ground point cloud for the Ahun route corridor.

Reference: https://geosciences.cifra.science/archive/1-2-2025-february/10.60797/GEO.2025.2.2

### B. Airbus 3D World DTM 5 — best commercial fallback to price-check

Airbus lists a global, off-the-shelf 5 m DTM product. It is derived from satellite stereo data and aims to remove vegetation and buildings, so it is materially more appropriate than a DSM for broad bare-earth terrain shaping.

Important limitations:
- 5 m posting is still coarse relative to a 6.5 m road and is not a road survey.
- Published global accuracy figures are not a guarantee for this steep, forested local corridor.
- Airbus notes that sensitive-country areas may require an on-demand release request. Availability for the exact Ahun AOI in Russia must be confirmed before relying on it.
- Request a clipped sample covering the route plus a buffer, with metadata, vertical datum, acquisition dates, DTM processing level, licence and explicit confirmation of delivery availability.

References:
- https://www.space-solutions.airbus.com/imagery/airbus-3d-world-portfolio/3d-dtm/
- https://docs.sar.api.intelligence.airbus.com/elevation

### C. Airbus 1 m / 0.5 m DTM — engineering-grade commercial enquiry

Airbus advertises on-demand DTM products at 1 m and 0.5 m, based on multi-stereo satellite imagery. These are closer to the required scale for road-edge terrain, but remain image-derived products and may be subject to area availability, vegetation filtering limitations, cost and export/release restrictions. Treat as a quote/request path, not a guaranteed source.

Reference: https://www.space-solutions.airbus.com/imagery/airbus-3d-world-portfolio/3d-dtm/

### D. Copernicus / NextGIS / global open DEMs — not an upgrade for this task

Copernicus GLO-30 is a 30 m DSM, including vegetation and buildings. The European EEA-10 product is 10 m but its published coverage is European countries and does not establish coverage for Sochi/Russia. NextGIS' Sochi DEM product is also explicitly Copernicus 30 m. These sources may help compare broad elevation trends, but do not solve road cross-section grading.

References:
- https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM
- https://data.nextgis.com/ru/region/RU-CITY-046/dem/

## Recommended acquisition order

1. **Ask for existing Sochi 2020 ALS/AFS coverage metadata** around Big Akhun. If the corridor is covered, request a bare-earth DTM and/or classified ground LAS/LAZ, not just a rendered hillshade or DSM.
2. **In parallel, request an Airbus DTM 5 AOI sample/availability quote** for the exact corridor. Do not purchase before confirming that the Russian AOI can be delivered and the licence permits use in a commercial game.
3. If DTM 5 is available and passes screening, use it for terrain shape and shoulder pre-grading only. Keep the road's own procedural cross-section editable and separately validated.
4. For final road-edge grading and collision, prefer LiDAR or a fresh local survey/photogrammetric ground model at roughly 0.5–1 m or better, with known vertical datum and control.

## Intake and acceptance gates

For every candidate dataset, retain the original file and record:
- provider, product name/version, acquisition date and licence;
- DTM vs DSM classification and ground-filtering method;
- horizontal CRS, vertical datum and units;
- native pixel spacing / point density, NoData coverage and AOI bounds;
- stated accuracy and any quality masks;
- alignment checks against orthophoto, known road edges and control points.

Run:

```bash
python tools/ahun/validate_ahun_dem.py path/to/candidate_dem.tif
```

A passing report is only a technical intake screen. Do not silently replace the current GEDTM30 terrain, alter the road centerline, or claim production-grade clearance until the candidate has been manually reviewed and the downstream pipeline has been adapted to preserve its CRS and vertical datum.

## Decision

No high-resolution elevation dataset has yet been acquired or confirmed for the Ahun corridor. Keep the existing GEDTM30 scene explicitly marked as a blockout. The next meaningful geometry improvement depends on obtaining actual higher-resolution source data, not further mesh densification.
