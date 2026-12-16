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


## Major lead confirmed: existing 2008 Greater Sochi airborne LiDAR

A 2023 peer-reviewed paper by I.A. Rylskiy, D.A. Paramonov, A.Yu. Kozhukhar and A.I. Terskaya documents airborne laser scanning campaigns over Greater Sochi, Krasnaya Polyana and Lago-Naki. For Greater Sochi specifically, the paper identifies a 2008 flight campaign covering approximately 1,050 km². It states that the survey used RIEGL Q560 and Leica ALS50 airborne laser scanners (or comparable equipment) and an IGI DigiCam 60 medium-format aerial camera (or comparable equipment).

The paper reports:
- LiDAR point density: 5–16 returns per square metre;
- simultaneous aerial photography at 5–10 cm image resolution;
- ground-classified point clouds, with classes including ground, structures, vegetation and other;
- TIN and gridded terrain models derived from the ground class;
- a 1 m terrain grid with stated vertical accuracy around 15–20 cm for the high-detail levels;
- use of these derived data in 1:2,000 and 1:500 topographic plans.

This is a materially stronger candidate than the generic 5 m commercial fallback. It is a documented existing local survey campaign whose stated coverage is Greater Sochi, not merely Krasnaya Polyana. The paper does not provide a public download link, tile index, exact survey footprint polygon or reuse licence. Therefore it does **not yet prove** that the Ahun route corridor is in the deliverable coverage or that we can legally obtain/reuse the files.

Paper: Rylskiy et al. (2023), “Creating a virtual model of the area of Greater Sochi – Krasnaya Polyana – Lago-Naki Plateau”, DOI: 10.35595/2414-9179-2023-1-29-589-606. Relevant pages 597–599 (campaign coverage, sensors, density, classified ground points and terrain products). The paper lists corresponding authors' institutional affiliations and email addresses on its opening page; contact the authors to ask who owns/archives the 2008 Sochi campaign and whether a 1 m bare-earth DTM or classified LAS/LAZ can be licensed for the Ahun AOI.

Reference: https://pdfs.semanticscholar.org/e3fe/402209b2fc254e27ab076a726af6b81b7faf.pdf

### Correction to the earlier 2020 lead

The 2020 ALS reference is a separate possible survey lead and should not be conflated with the documented 2008 Greater Sochi campaign. The 2008 campaign is now the primary acquisition lead because the paper explicitly names Greater Sochi and gives technical characteristics. We should not claim that either campaign includes the Ahun corridor until its actual flight footprint or tile index is obtained.

## Implementation implications

The existing `validate_ahun_dem.py` accepts projected metre-based GeoTIFF/COG rasters at 0.25–10 m GSD, so a 1 m DTM is within its intended intake range. However, the terrain builder currently hardcodes the GEDTM30 remote raster and assumes EPSG:4326 source coordinates before projecting to EPSG:32637. It is **not yet** a general local-DEM importer.

Before integrating any local Sochi DTM:
1. Add a build option for a local DEM path and preserve its source CRS and transform.
2. Reproject/resample only through an explicit, documented warp to the project's metric working CRS; never silently relabel coordinates.
3. Record source vertical datum and any vertical transformation separately from horizontal CRS.
4. Clip by the route corridor plus a buffer, retaining enough surrounding terrain for drainage, cut/fill and visual context.
5. Compare the DTM with orthophoto and known road edges; check for vegetation/building contamination and acquisition-era road changes.
6. Keep the existing 30 m source as a broad regional background only. Use the 1 m DTM for local terrain shape if its coverage and licence are confirmed.
7. Keep road geometry independent and apply the existing clearance diagnostics to the new terrain; a good DTM does not itself solve road grading.

No LiDAR/DTM source files have been acquired in this commit.
