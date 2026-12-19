# Ahun LiDAR data request — acquisition brief

Date: 2026-12-16  
Project: Driftdeal — Big Akhun (Sochi) road environment  
Purpose: obtain permissioned terrain data for a non-survey, real-time game environment prototype.

## Why this request is grounded

Rylskiy et al. (2023), DOI 10.35595/2414-9179-2023-1-29-589-606, document a 2008 airborne laser scanning campaign over Greater Sochi (approximately 1,050 km²). The paper reports 5–16 LiDAR points/m², simultaneous 5–10 cm aerial photography, classified point clouds including ground, and 1 m gridded terrain models with stated 15–20 cm vertical accuracy for detailed levels. The paper names RIEGL Q560 and Leica ALS50 scanners and IGI DigiCam 60 (or comparable equipment).

This establishes a credible historical dataset lead. It does not establish exact Ahun corridor coverage, current archive custody, availability, or a reuse licence.

## Requested area of interest

Candidate GPX centerline bounds (WGS84):
- West: 39.806385° E
- South: 43.5406075° N
- East: 39.8628998° E
- North: 43.5491524° N

Request the actual flight footprint and tile index first. For a preliminary quote, use the above bounds buffered by approximately 500 m in all directions (approximate WGS84 box: 39.8002–39.8691° E, 43.5361–43.5537° N). Final AOI should be a route corridor polygon, not just this rectangular envelope.

The GPX is a candidate route, not a surveyed or approved alignment. The acquisition request should therefore include a little wider coverage to allow route correction and surrounding terrain context.

## Preferred deliverables

Priority 1:
- Classified original LAS/LAZ point cloud with class codes and return attributes, especially ground class.
- Bare-earth DTM derived from ground-class points, preferably 0.5–1.0 m grid.
- Tile index / coverage polygon and metadata for all intersecting tiles.

Priority 2:
- Orthophoto / orthomosaic from the same campaign, with pixel size, CRS and acquisition date.
- DSM or first-return surface, if available, kept separate from bare-earth DTM.
- Breaklines, contours, hydrography or survey control points, if supplied with the original project.

## Mandatory metadata and permissions

Please provide:
- Exact survey date(s), flight footprint and tile index.
- Horizontal CRS, coordinate epoch if applicable, vertical datum and height units.
- Point density statistics, classification method and ground-class quality notes.
- DTM grid spacing, interpolation method, void handling and stated horizontal/vertical accuracy.
- Whether the terrain model is bare-earth DTM or surface DSM.
- Data owner / archive custodian and whether the original survey contractor retains the source files.
- Licence terms and written permission for modification, conversion, derivative meshes, and commercial video-game use/distribution.
- Price, minimum order size, delivery format, and expected lead time.

Do not accept a screenshot, hillshade, web map tile or unreferenced mesh as a substitute for the source data and metadata.

## Technical intake after receipt

1. Preserve original delivery unchanged and calculate file hashes.
2. Validate a projected metre-based GeoTIFF/COG using:
   `python tools/ahun/validate_ahun_dem.py path/to/candidate_dem.tif`
3. Inspect LAS/LAZ header, CRS VLR/EVLR, point density, class distribution, tile coverage and ground returns independently.
4. Confirm vertical datum and transformation before merging with the project's local working CRS.
5. Compare DTM and orthophoto against current road edges and known control.
6. Build a local test crop and rerun road/shoulder clearance diagnostics.
7. Do not replace the broad GEDTM30 regional terrain until the candidate passes provenance, coverage, alignment and licensing review.

## Reference

Rylskiy, I.A.; Paramonov, D.A.; Kozhukhar, A.Yu.; Terskaya, A.I. (2023). “Creating a virtual model of the area of Greater Sochi – Krasnaya Polyana – Lago-Naki Plateau.” DOI: 10.35595/2414-9179-2023-1-29-589-606.

Full text: https://pdfs.semanticscholar.org/e3fe/402209b2fc254e27ab076a726af6b81b7faf.pdf
