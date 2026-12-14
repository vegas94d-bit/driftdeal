#!/usr/bin/env python3
"""Build a first Big Akhun terrain blockout from the public GEDTM30 DTM.

Source: OpenTopography-hosted GEDTM30 filtered global 1-arc-second DTM.
The crop is a prototype window around the candidate GPX route, not a surveyed
or final game terrain. The source is ~30 m and should not be described as
higher-resolution data after mesh densification.
"""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from pyproj import Transformer
import trimesh
from scipy.ndimage import distance_transform_edt

SOURCE = (
    "https://s3.opengeohub.org/global/edtm/"
    "filtered.dtm_edtm_m_30m_s_20060101_20151231_go_epsg.4326.3855_v20250619.tif"
)
# Buffered area around the candidate Ahun route, WGS84.
BOUNDS = (39.802, 43.537, 39.868, 43.553)  # west, south, east, north; ~300–400 m route buffer
OUT = Path("locations/ahun/generated")
OUT.mkdir(parents=True, exist_ok=True)


def main() -> None:
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
        with rasterio.open("/vsicurl/" + SOURCE) as ds:
            window = from_bounds(*BOUNDS, transform=ds.transform).round_offsets().round_lengths()
            raw = ds.read(1, window=window, masked=True).astype("float32")
            transform = ds.window_transform(window)
            scale = ds.scales[0] if ds.scales else 1.0
            offset = ds.offsets[0] if ds.offsets else 0.0
            z = raw.filled(np.nan) * scale + offset
            profile = ds.profile.copy()
            profile.update(
                height=z.shape[0], width=z.shape[1], transform=transform,
                driver="GTiff", compress="deflate", predictor=3, dtype="float32",
                count=1, nodata=-9999.0,
            )
            src_info = {
                "source": SOURCE,
                "source_crs": str(ds.crs),
                "source_resolution_degrees": list(ds.res),
                "source_scales": list(ds.scales),
                "source_offsets": list(ds.offsets),
                "source_bounds": list(ds.bounds),
                "source_shape": [ds.height, ds.width],
            }

    if z.size == 0 or not np.isfinite(z).any():
        raise RuntimeError("DEM crop is empty or contains no valid elevations")
    missing = ~np.isfinite(z)
    missing_count = int(missing.sum())
    missing_fraction = float(missing.mean())
    if missing_count:
        if missing_fraction > 0.02:
            raise RuntimeError(
                f"DEM crop has {missing_fraction:.2%} NoData; refusing unsafe interpolation"
            )
        nearest = distance_transform_edt(missing, return_distances=False, return_indices=True)
        z[missing] = z[tuple(axis[missing] for axis in nearest)]
    if not np.isfinite(z).all():
        raise RuntimeError("DEM still contains NoData after bounded nearest-neighbour fill")

    # Raster pixel centres in geographic coordinates -> local metric coordinates.
    rows, cols = np.indices(z.shape)
    lon = transform.c + (cols + 0.5) * transform.a
    lat = transform.f + (rows + 0.5) * transform.e
    transformer = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
    xx, yy = transformer.transform(lon, lat)
    # Local origin keeps GLB coordinates numerically small.
    x0, y0 = float(xx.mean()), float(yy.mean())
    vertices = np.column_stack(((xx - x0).ravel(), (yy - y0).ravel(), z.ravel()))

    h, w = z.shape
    faces = []
    for r in range(h - 1):
        base = r * w
        for c in range(w - 1):
            a = base + c
            b = a + 1
            d = a + w
            e = d + 1
            faces.append((a, d, b))
            faces.append((b, d, e))
    mesh = trimesh.Trimesh(vertices=vertices, faces=np.asarray(faces, dtype=np.int64), process=False)
    mesh.export(OUT / "ahun_terrain_blockout.glb")

    with rasterio.open(OUT / "ahun_terrain_crop.tif", "w", **profile) as dst:
        dst.write(z.astype("float32"), 1)

    fig, ax = plt.subplots(figsize=(10, 7))
    image = ax.imshow(z, cmap="terrain", origin="upper")
    route_path = OUT / "route.geojson"
    if route_path.exists():
        route_data = json.loads(route_path.read_text(encoding="utf-8"))
        route_feature = next(
            (feature for feature in route_data["features"] if feature["geometry"]["type"] == "LineString"),
            None,
        )
        if route_feature:
            route_coords = route_feature["geometry"]["coordinates"]
            route_cols, route_rows = [], []
            for point in route_coords:
                col, row = (~transform) * (float(point[0]), float(point[1]))
                route_cols.append(col - 0.5)
                route_rows.append(row - 0.5)
            ax.plot(route_cols, route_rows, color="#20252b", linewidth=1.1, label="Candidate GPX")
            ax.legend(loc="upper right")
    ax.set_title("Big Akhun — GEDTM30 terrain + candidate GPX (source ~30 m)")
    ax.set_xlabel("Raster columns")
    ax.set_ylabel("Raster rows")
    fig.colorbar(image, ax=ax, label="Elevation (m)")
    fig.tight_layout()
    fig.savefig(OUT / "ahun_terrain_preview.png", dpi=160)
    plt.close(fig)

    report = {
        "status": "prototype",
        "source": src_info,
        "crop_bounds_wgs84": BOUNDS,
        "crop_shape_rows_cols": list(z.shape),
        "elevation_min_m": float(np.min(z)),
        "elevation_max_m": float(np.max(z)),
        "elevation_mean_m": float(np.mean(z)),
        "nodata_cells_filled": missing_count,
        "nodata_fraction_filled": missing_fraction,
        "nodata_fill_method": "nearest valid raster cell; hard stop above 2%",
        "mesh_vertices": int(len(mesh.vertices)),
        "mesh_faces": int(len(mesh.faces)),
        "mesh_watertight": bool(mesh.is_watertight),
        "mesh_bounds_local_m": mesh.bounds.tolist(),
        "local_projection": "EPSG:32637",
        "local_origin_utm_m": [x0, y0],
        "vertical_units": "meters (source scale/offset applied)",
        "caveats": [
            "GEDTM30 is a filtered global DTM at approximately 30 m source spacing.",
            "This is a broad terrain blockout, not a detailed or surveyed road corridor.",
            "The candidate GPX road is exported separately and draped to this surface in the same local UTM frame.",
            "The candidate GPX route still requires visual verification against current road maps and aerial imagery.",
            "No vegetation, barriers, shoulders, or buildings are included.",
        ],
    }
    (OUT / "ahun_terrain_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
