#!/usr/bin/env python3
"""Validate a local high-resolution DEM before it enters the Ahun terrain pipeline.

Validation is a screening gate only; source provenance and vertical datum still
require human review before production geometry is generated.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from typing import Any
import numpy as np
import rasterio
from rasterio.enums import Resampling

MIN_GSD_M = 0.25
MAX_GSD_M = 10.0
MIN_VALID_FRACTION = 0.98
MIN_ELEVATION_M = -500.0
MAX_ELEVATION_M = 9000.0

def inspect_dem(path: str | Path) -> dict[str, Any]:
    """Inspect a DEM without modifying its pixels or metadata."""
    source = Path(path)
    if not source.is_file():
        raise FileNotFoundError(f"DEM file does not exist: {source}")
    with rasterio.open(source) as ds:
        if ds.count < 1:
            raise ValueError("DEM has no raster bands")
        if ds.crs is None:
            raise ValueError("DEM has no CRS; refusing to guess its coordinate system")
        if not ds.crs.is_projected:
            raise ValueError("DEM CRS must be projected; geographic degree pixels are not accepted")
        unit = (ds.crs.linear_units or "").lower()
        units = [unit] if unit else []
        if unit not in ("metre", "meter", "metres", "meters"):
            raise ValueError(f"DEM CRS must use metres; reported linear unit: {unit or 'unknown'}")
        pixel_x = float(np.hypot(ds.transform.a, ds.transform.d))
        pixel_y = float(np.hypot(ds.transform.b, ds.transform.e))
        gsd = max(pixel_x, pixel_y)
        if not np.isfinite(gsd) or min(pixel_x, pixel_y) <= 0:
            raise ValueError("DEM has invalid pixel dimensions")
        if min(pixel_x, pixel_y) < MIN_GSD_M or gsd > MAX_GSD_M:
            raise ValueError(f"DEM pixel size {pixel_x:.3f} x {pixel_y:.3f} m is outside the accepted {MIN_GSD_M:g}-{MAX_GSD_M:g} m intake range")
        scale = min(1.0, 1024.0 / max(ds.width, ds.height))
        out_w = max(1, int(round(ds.width * scale)))
        out_h = max(1, int(round(ds.height * scale)))
        sample = ds.read(1, out_shape=(out_h, out_w), masked=True, resampling=Resampling.nearest).astype("float64")
        band_scale = float(ds.scales[0] if ds.scales else 1.0)
        band_offset = float(ds.offsets[0] if ds.offsets else 0.0)
        values = sample.compressed() * band_scale + band_offset
        total = int(sample.size)
        valid_fraction = float(values.size / total) if total else 0.0
        if valid_fraction < MIN_VALID_FRACTION:
            raise ValueError(f"DEM valid coverage is {valid_fraction:.2%}; minimum required is {MIN_VALID_FRACTION:.0%}")
        if not np.isfinite(values).all():
            raise ValueError("DEM contains non-finite valid elevation samples")
        z_min, z_max = float(values.min()), float(values.max())
        if z_min < MIN_ELEVATION_M or z_max > MAX_ELEVATION_M:
            raise ValueError(f"Elevation range {z_min:.1f}..{z_max:.1f} m is outside the broad plausibility range {MIN_ELEVATION_M:g}..{MAX_ELEVATION_M:g} m")
        return {
            "status": "accepted_for_review", "source_file": source.name,
            "source_path": str(source.resolve()), "driver": ds.driver,
            "crs": ds.crs.to_string(), "crs_units": units,
            "width_px": int(ds.width), "height_px": int(ds.height),
            "band_count": int(ds.count), "data_type": ds.dtypes[0],
            "pixel_size_x_m": pixel_x, "pixel_size_y_m": pixel_y,
            "ground_sampling_distance_m": gsd,
            "bounds_source_crs": [float(v) for v in ds.bounds],
            "nodata_value": ds.nodata, "valid_fraction_sampled": valid_fraction,
            "sample_dimensions_px": [out_w, out_h],
            "band_scale": band_scale, "band_offset": band_offset,
            "sampled_elevation_min_m": z_min, "sampled_elevation_max_m": z_max,
            "sampled_elevation_mean_m": float(values.mean()),
            "pixel_data_modified": False, "resampled_or_upsampled": False,
            "limitations": [
                "Automated checks do not establish vertical datum, acquisition date, licensing, or survey accuracy.",
                "The raster has not been clipped, reprojected, or merged into the Ahun terrain.",
                "Review source provenance, vertical datum, coverage, and aerial alignment before production use."
            ]
        }

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dem", type=Path, help="Local GeoTIFF/COG DEM")
    parser.add_argument("--report", type=Path, help="JSON report path (default: sibling validation report)")
    args = parser.parse_args()
    report = inspect_dem(args.dem)
    report_path = args.report or args.dem.with_suffix(args.dem.suffix + ".validation.json")
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    print(f"\nValidation report: {report_path}")

if __name__ == "__main__":
    main()
