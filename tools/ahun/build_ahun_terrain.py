#!/usr/bin/env python3
"""Build a first Big Akhun terrain blockout from the public GEDTM30 DTM.

Source: OpenTopography-hosted GEDTM30 filtered global 1-arc-second DTM.
The crop is a prototype window around the candidate GPX route, not a surveyed
or final game terrain. The source is ~30 m and should not be described as
higher-resolution data after mesh densification.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from rasterio.warp import transform_bounds
from validate_ahun_dem import inspect_dem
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--dem", type=Path,
        help="Optional local projected metre-based GeoTIFF/COG DEM. "
             "When omitted, the broad GEDTM30 remote blockout is built.",
    )
    args = parser.parse_args()
    if args.dem:
        validation = inspect_dem(args.dem)
        source_path = str(args.dem)
        source_mode = "local_dem"
    else:
        validation = None
        source_path = "/vsicurl/" + SOURCE
        source_mode = "gedtm30_blockout"

    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
        with rasterio.open(source_path) as ds:
            if args.dem:
                crop_bounds = transform_bounds("EPSG:4326", ds.crs, *BOUNDS, densify_pts=21)
            else:
                crop_bounds = BOUNDS
            window = from_bounds(*crop_bounds, transform=ds.transform).round_offsets().round_lengths()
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
                "source": SOURCE if not args.dem else str(args.dem),
                "source_crs": str(ds.crs),
                "source_mode": source_mode,
                "validation": validation,
                "source_pixel_size_native_units": list(ds.res),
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
    transformer = Transformer.from_crs(src_info["source_crs"], "EPSG:32637", always_xy=True)
    xx, yy = transformer.transform(lon, lat)
    # Local origin keeps GLB coordinates numerically small.
    x0, y0 = float(xx.mean()), float(yy.mean())
    vertices = np.column_stack(((xx - x0).ravel(), (yy - y0).ravel(), z.ravel()))

    # Keep the source raster at native resolution, but avoid turning a 1 m
    # DTM into a multi-million-face preview mesh. The GLB is a review LOD;
    # the native GeoTIFF remains the authoritative elevation source.
    spacing_x = float(np.median(np.hypot(np.diff(xx, axis=1), np.diff(yy, axis=1))))
    spacing_y = float(np.median(np.hypot(np.diff(xx, axis=0), np.diff(yy, axis=0))))
    native_spacing = max(min(spacing_x, spacing_y), 1e-6)
    mesh_stride = max(1, int(np.ceil(5.0 / native_spacing)))
    row_ids = np.unique(np.append(np.arange(0, z.shape[0], mesh_stride), z.shape[0] - 1))
    col_ids = np.unique(np.append(np.arange(0, z.shape[1], mesh_stride), z.shape[1] - 1))
    mesh_xx = xx[np.ix_(row_ids, col_ids)]
    mesh_yy = yy[np.ix_(row_ids, col_ids)]
    mesh_z = z[np.ix_(row_ids, col_ids)]
    mesh_vertices = np.column_stack(
        ((mesh_xx - x0).ravel(), (mesh_yy - y0).ravel(), mesh_z.ravel())
    )
    h, w = mesh_z.shape
    faces = []
    for r in range(h - 1):
        base = r * w
        for col in range(w - 1):
            a = base + col
            b = a + 1
            d = a + w
            e = d + 1
            faces.append((a, d, b))
            faces.append((b, d, e))
    mesh = trimesh.Trimesh(vertices=mesh_vertices, faces=np.asarray(faces, dtype=np.int64), process=False)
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
                route_source_x, route_source_y = Transformer.from_crs("EPSG:4326", src_info["source_crs"], always_xy=True).transform(float(point[0]), float(point[1]))
                col, row = (~transform) * (route_source_x, route_source_y)
                route_cols.append(col - 0.5)
                route_rows.append(row - 0.5)
            ax.plot(route_cols, route_rows, color="#20252b", linewidth=1.1, label="Candidate GPX")
            ax.legend(loc="upper right")
    ax.set_title("Big Akhun — local DEM terrain + candidate GPX" if args.dem else "Big Akhun — GEDTM30 terrain + candidate GPX (source ~30 m)")
    ax.set_xlabel("Raster columns")
    ax.set_ylabel("Raster rows")
    fig.colorbar(image, ax=ax, label="Elevation (m)")
    fig.tight_layout()
    fig.savefig(OUT / "ahun_terrain_preview.png", dpi=160)
    plt.close(fig)

    # 3D review image: terrain surface with the candidate route sampled onto it.
    from mpl_toolkits.mplot3d import Axes3D  # noqa: F401
    fig = plt.figure(figsize=(13, 8), dpi=150)
    ax3 = fig.add_subplot(111, projection="3d")
    stride = max(1, int(max(z.shape) / 180))
    ax3.plot_surface(
        (xx - x0)[::stride, ::stride],
        (yy - y0)[::stride, ::stride],
        z[::stride, ::stride],
        cmap="terrain", linewidth=0, antialiased=True, alpha=0.52,
    )
    if route_path.exists():
        route_data = json.loads(route_path.read_text(encoding="utf-8"))
        route_feature = next(
            (feature for feature in route_data["features"] if feature["geometry"]["type"] == "LineString"),
            None,
        )
        if route_feature:
            route_coords = np.asarray(route_feature["geometry"]["coordinates"], dtype=float)
            route_to_project = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
            route_east, route_north = route_to_project.transform(route_coords[:, 0], route_coords[:, 1])
            route_x = np.asarray(route_east) - x0
            route_y = np.asarray(route_north) - y0
            route_z = []
            for i, point in enumerate(route_coords):
                route_source_x, route_source_y = Transformer.from_crs("EPSG:4326", src_info["source_crs"], always_xy=True).transform(float(point[0]), float(point[1]))
                col, row = (~transform) * (route_source_x, route_source_y)
                ci = int(np.clip(round(col - 0.5), 0, w - 1))
                ri = int(np.clip(round(row - 0.5), 0, h - 1))
                route_z.append(float(z[ri, ci]) + 8.0)  # small display lift; not a geometry change
            ax3.plot(route_x, route_y, route_z, color="#d7191c", linewidth=3.2, label="Candidate GPX (display offset +8 m)", zorder=20)
            ax3.scatter(route_x[::3], route_y[::3], np.asarray(route_z)[::3], color="#d7191c", s=5, depthshade=False, zorder=21)
            ax3.legend(loc="upper left")
    ax3.set_title("BIG AKHUN — 3D TERRAIN BLOCKOUT + CANDIDATE ROAD")
    ax3.set_xlabel("Local east-west (m)")
    ax3.set_ylabel("Local north-south (m)")
    ax3.set_zlabel("Elevation (m)")
    ax3.view_init(elev=48, azim=-58)
    ax3.set_box_aspect((float(np.ptp(xx)), float(np.ptp(yy)), max(float(np.ptp(z)), 1.0)))
    fig.tight_layout()
    fig.savefig(OUT / "ahun_terrain_3d_preview.png", bbox_inches="tight")
    plt.close(fig)

    report = {
        "status": "prototype",
        "source": src_info,
        "source_mode": source_mode,
        "crop_bounds_wgs84": BOUNDS,
        "crop_shape_rows_cols": list(z.shape),
        "elevation_min_m": float(np.min(z)),
        "elevation_max_m": float(np.max(z)),
        "elevation_mean_m": float(np.mean(z)),
        "nodata_cells_filled": missing_count,
        "nodata_fraction_filled": missing_fraction,
        "nodata_fill_method": "nearest valid raster cell; hard stop above 2%",
        "mesh_vertices": int(len(mesh.vertices)),
        "mesh_native_spacing_m": native_spacing,
        "mesh_stride_pixels": mesh_stride,
        "mesh_lod_target_spacing_m": 5.0,
        "source_raster_native_shape": [int(z.shape[0]), int(z.shape[1])],
        "mesh_faces": int(len(mesh.faces)),
        "mesh_watertight": bool(mesh.is_watertight),
        "mesh_bounds_local_m": mesh.bounds.tolist(),
        "local_projection": "EPSG:32637",
        "local_origin_utm_m": [x0, y0],
        "vertical_units": "meters (source scale/offset applied)",
        "caveats": [
            "GEDTM30 is a filtered global DTM at approximately 30 m source spacing when used as the default blockout.",
            "Local DEM mode preserves the input raster CRS for cropping and explicitly transforms coordinates to the metric project frame.",
            "Local DEM mode is an intake path only; vertical datum compatibility and source licensing require manual review.",
            "This is a broad terrain blockout, not a detailed or surveyed road corridor.",
            "The candidate GPX road is exported separately and draped to this surface in the same local UTM frame.",
            "The 3D review preview uses a semi-transparent terrain surface and a small display-only route lift; neither changes exported geometry.",
            "The candidate GPX route still requires visual verification against current road maps and aerial imagery.",
            "No vegetation, barriers, shoulders, or buildings are included.",
        ],
    }
    (OUT / "ahun_terrain_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
