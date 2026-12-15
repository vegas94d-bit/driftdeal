#!/usr/bin/env python3
"""Build a watertight, engine-neutral Ahun road ribbon GLB and review previews."""
from __future__ import annotations
import json
import math
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import trimesh
from build_ahun_road_surface import (build_road_surface_mesh, resample_centerline,
                                      build_roadside_shoulder_meshes)
import rasterio
from pyproj import Transformer
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "locations/ahun/generated/route.geojson"
OUT = ROOT / "locations/ahun/generated"
TERRAIN_REPORT = OUT / "ahun_terrain_report.json"
TERRAIN_RASTER = OUT / "ahun_terrain_crop.tif"
ROAD_CLEARANCE_M = 0.15  # visual clearance above the sampled DTM
ROAD_WIDTH_M = 6.5       # explicit blockout assumption, not a surveyed width
ROAD_THICKNESS_M = 0.16
ROAD_MAX_STATION_SPACING_M = 12.0
SHOULDER_WIDTH_M = 1.25
SHOULDER_OUTER_DROP_M = 0.12
SHOULDER_THICKNESS_M = 0.12


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    feature = next(f for f in data["features"] if f["geometry"]["type"] == "LineString")
    coords = np.asarray(feature["geometry"]["coordinates"], dtype=float)
    if len(coords) < 20 or coords.shape[1] < 3:
        raise ValueError("Expected >=20 GPX centerline points with elevation")

    lon, lat, elevation = coords[:, 0], coords[:, 1], coords[:, 2]
    if not TERRAIN_REPORT.exists() or not TERRAIN_RASTER.exists():
        raise FileNotFoundError("Build the terrain blockout before the draped road mesh")
    terrain_report = json.loads(TERRAIN_REPORT.read_text(encoding="utf-8"))
    origin = terrain_report.get("local_origin_utm_m")
    if not origin or len(origin) != 2:
        raise ValueError("Terrain report has no shared UTM origin; rebuild terrain")
    transformer = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
    east, north = transformer.transform(lon, lat)
    x, y = np.asarray(east) - float(origin[0]), np.asarray(north) - float(origin[1])
    with rasterio.open(TERRAIN_RASTER) as ds:
        inverse = ~ds.transform
        pixels = [inverse * (float(lo), float(la)) for lo, la in zip(lon, lat)]
        cols = np.asarray([p[0] - 0.5 for p in pixels], dtype=float)
        rows = np.asarray([p[1] - 0.5 for p in pixels], dtype=float)
        if (np.any(rows < 0) or np.any(cols < 0) or
                np.any(rows > ds.height - 1) or np.any(cols > ds.width - 1)):
            raise ValueError("Candidate GPX leaves the terrain crop")
        dem_raster = ds.read(1)
        dem_transform = ds.transform
        dem_crs = ds.crs
        if dem_crs is None:
            raise ValueError("Terrain raster has no CRS")
        dem_elevation = map_coordinates(
            dem_raster, np.vstack((rows, cols)), order=1, mode="nearest"
        )
    elevation_delta = dem_elevation - elevation
    road_elevation = dem_elevation + ROAD_CLEARANCE_M
    half = ROAD_WIDTH_M / 2
    left, right = [], []
    for i in range(len(coords)):
        if i == 0:
            dx, dy = x[1] - x[0], y[1] - y[0]
        elif i == len(coords) - 1:
            dx, dy = x[i] - x[i - 1], y[i] - y[i - 1]
        else:
            dx, dy = x[i + 1] - x[i - 1], y[i + 1] - y[i - 1]
        length = math.hypot(dx, dy)
        if length < 1e-7:
            raise ValueError(f"Degenerate tangent at centerline point {i}")
        nx, ny = -dy / length, dx / length
        left.append((x[i] + nx * half, y[i] + ny * half, road_elevation[i]))
        right.append((x[i] - nx * half, y[i] - ny * half, road_elevation[i]))
    left, right = np.asarray(left), np.asarray(right)
    lateral = (left[:, :2] - right[:, :2]) / ROAD_WIDTH_M
    source_centerline = np.column_stack((x, y, road_elevation))
    centerline = resample_centerline(
        source_centerline, max_segment_length_m=ROAD_MAX_STATION_SPACING_M
    )

    # Derive a conservative crossfall profile from the same piecewise-planar
    # DTM triangles used by the clearance validator. This keeps the road as an
    # independent mesh while allowing its cross-section to follow broad terrain
    # slope. Steeper sections are clamped and explicitly reported as grading
    # candidates rather than silently forcing the road into the hillside.
    terrain_to_raster = Transformer.from_crs("EPSG:32637", dem_crs, always_xy=True)
    raster_inverse = ~dem_transform

    def sample_dtm_local_xy(local_xy):
        local_xy = np.asarray(local_xy, dtype=float)
        utm_e = local_xy[:, 0] + float(origin[0])
        utm_n = local_xy[:, 1] + float(origin[1])
        raster_x, raster_y = terrain_to_raster.transform(utm_e, utm_n)
        pixel_cols, pixel_rows = [], []
        for px, py in zip(raster_x, raster_y):
            col, row = raster_inverse * (float(px), float(py))
            pixel_cols.append(col - 0.5)
            pixel_rows.append(row - 0.5)
        cols = np.asarray(pixel_cols, dtype=float)
        rows = np.asarray(pixel_rows, dtype=float)
        valid = ((rows >= 0) & (cols >= 0) &
                 (rows < dem_raster.shape[0] - 1) &
                 (cols < dem_raster.shape[1] - 1))
        if not np.all(valid):
            raise ValueError("Road cross-section leaves the available terrain raster")
        r0, c0 = np.floor(rows).astype(int), np.floor(cols).astype(int)
        fr, fc = rows - r0, cols - c0
        a, b = dem_raster[r0, c0], dem_raster[r0, c0 + 1]
        d, e = dem_raster[r0 + 1, c0], dem_raster[r0 + 1, c0 + 1]
        first = fr + fc <= 1.0
        values = np.empty(len(rows), dtype=float)
        values[first] = (a[first] + fr[first] * (d[first] - a[first]) +
                         fc[first] * (b[first] - a[first]))
        values[~first] = (e[~first] +
                          (1.0 - fr[~first]) * (b[~first] - e[~first]) +
                          (1.0 - fc[~first]) * (d[~first] - e[~first]))
        return values

    half_width = ROAD_WIDTH_M * 0.5
    cross_offsets = np.linspace(-half_width, half_width, 9)
    bank_profile = np.zeros(len(centerline), dtype=float)
    raw_crossfall_deg = np.zeros(len(centerline), dtype=float)
    for station in range(len(centerline)):
        if station == 0:
            tangent = centerline[1, :2] - centerline[0, :2]
        elif station == len(centerline) - 1:
            tangent = centerline[-1, :2] - centerline[-2, :2]
        else:
            tangent = centerline[station + 1, :2] - centerline[station - 1, :2]
        tangent_length = float(np.linalg.norm(tangent))
        if tangent_length < 1e-7:
            raise ValueError(f"Degenerate resampled tangent at station {station}")
        normal = np.asarray([-tangent[1], tangent[0]]) / tangent_length
        sample_xy = centerline[station, :2] + cross_offsets[:, None] * normal
        sample_z = sample_dtm_local_xy(sample_xy)
        slope, _intercept = np.polyfit(cross_offsets, sample_z, 1)
        raw_crossfall_deg[station] = math.degrees(math.atan(float(slope)))
        bank_profile[station] = math.radians(float(np.clip(raw_crossfall_deg[station], -12.0, 12.0)))

    station_chainage_m = np.r_[
        0.0,
        np.cumsum(np.linalg.norm(np.diff(centerline[:, :2], axis=0), axis=1))
    ]
    banking_clamp_stations = [
        {
            "station_index": int(i),
            "chainage_m": float(station_chainage_m[i]),
            "local_x_m": float(centerline[i, 0]),
            "local_y_m": float(centerline[i, 1]),
            "raw_dtm_crossfall_deg": float(raw_crossfall_deg[i]),
            "applied_bank_deg": float(np.rad2deg(bank_profile[i])),
            "excess_over_clamp_deg": float(abs(raw_crossfall_deg[i]) - 12.0),
        }
        for i in np.flatnonzero(np.abs(raw_crossfall_deg) > 12.0)
    ]

    # Persist the exact resampled station frame so clearance diagnostics can
    # attribute mesh intersections to the same stations used to build banking.
    to_geo_profile = Transformer.from_crs("EPSG:32637", "EPSG:4326", always_xy=True)
    profile_east = centerline[:, 0] + float(origin[0])
    profile_north = centerline[:, 1] + float(origin[1])
    profile_lon, profile_lat = to_geo_profile.transform(profile_east, profile_north)
    station_profile = {
        "coordinate_frame": "EPSG:32637, shared terrain local origin",
        "station_spacing_max_m": ROAD_MAX_STATION_SPACING_M,
        "stations": [
            {
                "station_index": int(i),
                "chainage_m": float(station_chainage_m[i]),
                "local_x_m": float(centerline[i, 0]),
                "local_y_m": float(centerline[i, 1]),
                "centerline_z_m": float(centerline[i, 2]),
                "longitude": float(profile_lon[i]),
                "latitude": float(profile_lat[i]),
                "raw_dtm_crossfall_deg": float(raw_crossfall_deg[i]),
                "applied_bank_deg": float(np.rad2deg(bank_profile[i])),
                "banking_clamped": bool(abs(raw_crossfall_deg[i]) > 12.0),
            }
            for i in range(len(centerline))
        ],
    }
    (OUT / "ahun_road_station_profile.json").write_text(
        json.dumps(station_profile, indent=2), encoding="utf-8"
    )

    mesh = build_road_surface_mesh(
        centerline,
        width_m=ROAD_WIDTH_M,
        thickness_m=ROAD_THICKNESS_M,
        bank_rad=bank_profile,
        crown_m=0.025,
        roughness_m=0.0,
        cross_samples=9,
    )
    if mesh.volume < 0:
        mesh.invert()
    if not mesh.is_watertight:
        raise ValueError("Road mesh is not watertight")
    mesh.visual.face_colors = np.tile(np.array((48,51,54,255), dtype=np.uint8), (len(mesh.faces),1))
    mesh.metadata.update({
        "name": "Driftdeal Big Akhun road blockout",
        "source": feature.get("properties", {}).get("source"),
        "source_page": feature.get("properties", {}).get("source_page"),
        "road_width_m": ROAD_WIDTH_M,
        "road_thickness_m": ROAD_THICKNESS_M,
        "cross_section_samples": 9,
        "banking_source": "least-squares fit to 9 cross-section samples against the exact piecewise-planar GEDTM30 surface",
        "banking_clamp_deg": 12.0,
        "banking_profile_deg_min": float(np.min(np.rad2deg(bank_profile))),
        "banking_profile_deg_max": float(np.max(np.rad2deg(bank_profile))),
        "crossfall_over_clamp_station_count": int(np.count_nonzero(np.abs(raw_crossfall_deg) > 12.0)),
        "banking_clamp_stations": banking_clamp_stations,
        "source_centerline_points": len(source_centerline),
        "generated_centerline_points": len(centerline),
        "max_station_spacing_m": ROAD_MAX_STATION_SPACING_M,
        "crown_m": 0.025,
        "banking": "per-station terrain-derived crossfall, clamped to +/-12 degrees",
        "elevation_source": "bilinearly sampled GEDTM30 DTM + 0.15 m clearance",
        "coordinate_frame": "EPSG:32637, shared terrain local origin",
        "status": "candidate road slab draped to terrain blockout",
    })
    glb = OUT / "ahun_road_blockout.glb"
    scene = trimesh.Scene(mesh)
    scene.metadata.update(mesh.metadata)
    scene.export(glb)

    # Independent graded shoulders adjoin the road edges but remain separate
    # meshes so terrain blending and final dimensions can be revised separately.
    terrain_to_geo = Transformer.from_crs("EPSG:32637", "EPSG:4326", always_xy=True)
    inverse_raster = ~dem_transform

    def sample_outer_terrain(local_xy):
        utm_e = np.asarray(local_xy[:, 0], dtype=float) + float(origin[0])
        utm_n = np.asarray(local_xy[:, 1], dtype=float) + float(origin[1])
        sample_lon, sample_lat = terrain_to_geo.transform(utm_e, utm_n)
        pixel_cols, pixel_rows = [], []
        for sample_x, sample_y in zip(sample_lon, sample_lat):
            col, row = inverse_raster * (float(sample_x), float(sample_y))
            pixel_cols.append(col - 0.5)
            pixel_rows.append(row - 0.5)
        pixel_cols = np.asarray(pixel_cols, dtype=float)
        pixel_rows = np.asarray(pixel_rows, dtype=float)
        if (np.any(pixel_rows < 0) or np.any(pixel_cols < 0) or
                np.any(pixel_rows > dem_raster.shape[0] - 1) or
                np.any(pixel_cols > dem_raster.shape[1] - 1)):
            raise ValueError("Shoulder outer edge leaves the available terrain raster")
        sampled = map_coordinates(
            dem_raster, np.vstack((pixel_rows, pixel_cols)), order=1, mode="nearest"
        )
        return sampled + ROAD_CLEARANCE_M

    shoulders = build_roadside_shoulder_meshes(
        centerline,
        road_width_m=ROAD_WIDTH_M,
        shoulder_width_m=SHOULDER_WIDTH_M,
        outer_drop_m=SHOULDER_OUTER_DROP_M,
        thickness_m=SHOULDER_THICKNESS_M,
    )
    shoulder_widths = {
        side: float(value.metadata["shoulder_width_m"]) if value is not None else 0.0
        for side, value in shoulders.items()
    }
    left_shoulder_outer = left[:, :2] + lateral * shoulder_widths["left"]
    right_shoulder_outer = right[:, :2] - lateral * shoulder_widths["right"]

    # The 30 m DTM is used here as a mismatch diagnostic only. It is too coarse
    # to drive metre-scale shoulder grades reliably; keep the blockout shoulder
    # profile stable and report where future cut/fill needs better source data.
    shoulder_terrain_diagnostics = {}
    shoulder_station_diagnostics = []
    shoulder_cut_fill_features = []
    for side, sign in (("left", 1.0), ("right", -1.0)):
        if shoulders[side] is None:
            shoulder_terrain_diagnostics[side] = {
                "status": "omitted_due_to_no_safe_non_overlapping_geometry",
                "terrain_usage": "diagnostic_not_available_without_shoulder_mesh",
            }
            continue
        effective_width = float(shoulders[side].metadata["shoulder_width_m"])
        outer_offset = ROAD_WIDTH_M * 0.5 + effective_width
        # Recompute stable plan-view normals from adjacent centerline stations.
        delta = np.empty((len(centerline), 2), dtype=float)
        delta[0] = centerline[1, :2] - centerline[0, :2]
        delta[-1] = centerline[-1, :2] - centerline[-2, :2]
        delta[1:-1] = centerline[2:, :2] - centerline[:-2, :2]
        lengths = np.linalg.norm(delta, axis=1)
        if np.any(lengths < 1e-7):
            raise ValueError("Degenerate centerline tangent while diagnosing shoulder terrain")
        normals = np.column_stack((-delta[:, 1] / lengths, delta[:, 0] / lengths))
        outer_xy = centerline[:, :2] + normals * (sign * outer_offset)
        target_outer_z = sample_outer_terrain(outer_xy)
        provisional_outer_z = centerline[:, 2] - SHOULDER_OUTER_DROP_M
        residual = target_outer_z - provisional_outer_z
        demand = np.degrees(np.arctan2(np.abs(target_outer_z - centerline[:, 2]), effective_width))
        shoulder_terrain_diagnostics[side] = {
            "effective_width_m": effective_width,
            "target_outer_elevation_min_m": float(np.min(target_outer_z)),
            "target_outer_elevation_max_m": float(np.max(target_outer_z)),
            "provisional_to_dtm_residual_mean_abs_m": float(np.mean(np.abs(residual))),
            "provisional_to_dtm_residual_p95_abs_m": float(np.percentile(np.abs(residual), 95)),
            "provisional_to_dtm_residual_max_abs_m": float(np.max(np.abs(residual))),
            "maximum_dtm_implied_crossfall_deg": float(np.max(demand)),
            "stations_over_25deg": int(np.count_nonzero(demand > 25.0)),
            "terrain_usage": "diagnostic_only_coarse_30m_DTM",
        }
        for station, (target_z, residual_z, angle) in enumerate(zip(target_outer_z, residual, demand)):
            shoulder_station_diagnostics.append({
                "station": station,
                "side": side,
                "target_outer_elevation_m": float(target_z),
                "provisional_outer_elevation_m": float(provisional_outer_z[station]),
                "dtm_residual_m": float(residual_z),
                "implied_crossfall_deg": float(angle),
                "needs_higher_resolution_or_cut_fill": bool(angle > 25.0 or abs(residual_z) > 0.25),
            })
            if angle > 25.0 or abs(residual_z) > 0.25:
                point_east = float(outer_xy[station, 0]) + float(origin[0])
                point_north = float(outer_xy[station, 1]) + float(origin[1])
                point_lon, point_lat = terrain_to_geo.transform(point_east, point_north)
                shoulder_cut_fill_features.append({
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [float(point_lon), float(point_lat)]},
                    "properties": {
                        "station": int(station),
                        "side": side,
                        "dtm_residual_m": float(residual_z),
                        "implied_crossfall_deg": float(angle),
                        "target_outer_elevation_m": float(target_z),
                        "provisional_outer_elevation_m": float(provisional_outer_z[station]),
                        "evidence_class": "coarse_dtm_screening_candidate_not_surveyed",
                    },
                })
    shoulder_diagnostics_path = OUT / "ahun_shoulder_terrain_diagnostics.json"
    shoulder_diagnostics_path.write_text(json.dumps({
        "source": "GEDTM30 approximately 30 m DTM",
        "status": "diagnostic_only_not_used_to_deform_shoulder_geometry",
        "road_clearance_m": ROAD_CLEARANCE_M,
        "station_count_per_side": len(centerline),
        "sides": shoulder_terrain_diagnostics,
        "stations": shoulder_station_diagnostics,
    }, indent=2), encoding="utf-8")
    shoulder_cut_fill_path = OUT / "ahun_shoulder_cut_fill_candidates.geojson"
    shoulder_cut_fill_path.write_text(json.dumps({
        "type": "FeatureCollection",
        "name": "Ahun coarse-DTM shoulder cut-fill screening candidates",
        "features": shoulder_cut_fill_features,
    }, indent=2), encoding="utf-8")
    shoulder_scene = trimesh.Scene()
    shoulder_colors = {"left": (104, 101, 91, 255), "right": (104, 101, 91, 255)}
    for side, shoulder in shoulders.items():
        if shoulder is None:
            continue
        shoulder.visual.face_colors = np.tile(
            np.asarray(shoulder_colors[side], dtype=np.uint8), (len(shoulder.faces), 1)
        )
        shoulder_scene.add_geometry(shoulder, node_name=f"{side}_graded_shoulder")
    shoulder_scene.metadata.update({
        "name": "Ahun separate roadside shoulder blockout",
        "road_width_m": ROAD_WIDTH_M,
        "shoulder_width_m_by_side": shoulder_widths,
        "outer_drop_m": SHOULDER_OUTER_DROP_M,
        "thickness_m": SHOULDER_THICKNESS_M,
        "status": "separate provisional graded shoulder slabs; coarse DTM sampled separately for cut-fill screening only",
        "dimensions_status": "art_blockout_assumption",
        "omitted_station_ranges_by_side": {
            side: (value.metadata["omitted_station_ranges"] if value is not None else [])
            for side, value in shoulders.items()
        },
        "mesh_piece_count_by_side": {
            side: (value.metadata["mesh_piece_count"] if value is not None else 0)
            for side, value in shoulders.items()
        },
    })
    shoulder_glb = OUT / "ahun_shoulder_blockout.glb"
    shoulder_scene.export(shoulder_glb)

    distance = np.r_[0.0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]
    fig, ax = plt.subplots(figsize=(10,8), dpi=160)
    scatter = ax.scatter(x, y, c=elevation, s=5, cmap="terrain")
    ax.plot(x, y, color="#303438", linewidth=1.4)
    ax.scatter((x[0],x[-1]), (y[0],y[-1]), c=("#38a169","#d64545"), s=32)
    ax.set_aspect("equal", adjustable="datalim")
    ax.set_title("BIG AKHUN — GPX ROAD CENTERLINE\n10.20 km · 454 points · 10–662 m")
    ax.set_xlabel("Local east-west (m)")
    ax.set_ylabel("Local north-south (m)")
    ax.grid(alpha=.2)
    fig.colorbar(scatter, ax=ax, label="Elevation above sea level (m)")
    fig.tight_layout()
    fig.savefig(OUT / "ahun_route_plan.png", bbox_inches="tight")
    plt.close(fig)

    center = distance[-1] * .58
    ids = np.flatnonzero((distance >= center-650) & (distance <= center+650))
    if len(ids) >= 3:
        a, b = int(ids[0]), int(ids[-1])
        fig, ax = plt.subplots(figsize=(10,7), dpi=160)
        px = np.r_[left[a:b+1,0], right[a:b+1,0][::-1]]
        py = np.r_[left[a:b+1,1], right[a:b+1,1][::-1]]
        lpx = np.r_[left[a:b+1,0], left_shoulder_outer[a:b+1,0][::-1]]
        lpy = np.r_[left[a:b+1,1], left_shoulder_outer[a:b+1,1][::-1]]
        rpx = np.r_[right[a:b+1,0], right_shoulder_outer[a:b+1,0][::-1]]
        rpy = np.r_[right[a:b+1,1], right_shoulder_outer[a:b+1,1][::-1]]
        ax.fill(lpx, lpy, color="#77736a", label="separate shoulders")
        ax.fill(rpx, rpy, color="#77736a")
        ax.fill(px, py, color="#45494d", label="6.5 m road slab")
        ax.plot(x[a:b+1], y[a:b+1], color="#c84b45", linewidth=1)
        ax.set_aspect("equal", adjustable="datalim")
        ax.set_title("AHUN — ROAD + SHOULDER WIDTH DETAIL\n1.3 km sample · provisional dimensions")
        ax.set_xlabel("Local east-west (m)")
        ax.set_ylabel("Local north-south (m)")
        ax.grid(alpha=.2)
        ax.legend()
        fig.tight_layout()
        fig.savefig(OUT / "ahun_road_width_detail.png", bbox_inches="tight")
        plt.close(fig)

    fig, ax = plt.subplots(figsize=(12,4.2), dpi=160)
    ax.fill_between(distance/1000, elevation, 0, alpha=.16)
    ax.plot(distance/1000, elevation, linewidth=1.8)
    ax.set_title("BIG AKHUN — SOURCE GPX ELEVATION PROFILE")
    ax.set_xlabel("Distance along track (km)")
    ax.set_ylabel("Elevation (m)")
    ax.grid(alpha=.25)
    fig.tight_layout()
    fig.savefig(OUT / "ahun_elevation_profile.png", bbox_inches="tight")
    plt.close(fig)

    report = {
        "glb": glb.name, "glb_bytes": glb.stat().st_size,
        "source_centerline_points": len(coords), "generated_centerline_points": len(centerline),
        "max_station_spacing_m": ROAD_MAX_STATION_SPACING_M, "mesh_vertices": len(mesh.vertices),
        "mesh_faces": len(mesh.faces), "mesh_watertight": bool(mesh.is_watertight),
        "mesh_volume_m3": round(float(mesh.volume), 2),
        "road_width_m": ROAD_WIDTH_M, "road_thickness_m": ROAD_THICKNESS_M,
        "shoulder_glb": shoulder_glb.name, "shoulder_glb_bytes": shoulder_glb.stat().st_size,
        "shoulder_width_m_by_side": shoulder_widths, "shoulder_outer_drop_m": SHOULDER_OUTER_DROP_M,
        "shoulder_thickness_m": SHOULDER_THICKNESS_M,
        "shoulder_meshes_watertight": {side: (bool(value.is_watertight) if value is not None else None) for side, value in shoulders.items()},
        "shoulder_dimensions_status": "art_blockout_assumption",
        "shoulder_terrain_conformed": False,
        "shoulder_terrain_diagnostics": shoulder_diagnostics_path.name,
        "shoulder_cut_fill_candidates_geojson": shoulder_cut_fill_path.name,
        "shoulder_terrain_maximum_dtm_implied_crossfall_deg": {side: value.get("maximum_dtm_implied_crossfall_deg") for side, value in shoulder_terrain_diagnostics.items()},
        "shoulder_terrain_stations_over_25deg": {side: value.get("stations_over_25deg", 0) for side, value in shoulder_terrain_diagnostics.items()},
        "shoulder_maximum_crossfall_deg": {side: (value.metadata["maximum_crossfall_deg"] if value is not None else None) for side, value in shoulders.items()},
        "shoulder_omitted_sides": [side for side, value in shoulders.items() if value is None],
        "shoulder_omitted_station_ranges_by_side": {
            side: (value.metadata["omitted_station_ranges"] if value is not None else [])
            for side, value in shoulders.items()
        },
        "shoulder_mesh_piece_count_by_side": {
            side: (value.metadata["mesh_piece_count"] if value is not None else 0)
            for side, value in shoulders.items()
        },
        "cross_section_samples": 9, "crown_m": 0.025,
        "banking": "per-station terrain-derived crossfall, clamped to +/-12 degrees",
        "banking_profile_deg_min": float(np.min(np.rad2deg(bank_profile))),
        "banking_profile_deg_max": float(np.max(np.rad2deg(bank_profile))),
        "crossfall_over_clamp_station_count": int(np.count_nonzero(np.abs(raw_crossfall_deg) > 12.0)),
        "banking_clamp_stations": banking_clamp_stations,
        "road_clearance_above_dtm_m": ROAD_CLEARANCE_M,
        "horizontal_length_m": round(float(distance[-1]), 1),
        "gpx_elevation_min_m": float(np.min(elevation)),
        "gpx_elevation_max_m": float(np.max(elevation)),
        "dtm_elevation_min_m": float(np.min(dem_elevation)),
        "dtm_elevation_max_m": float(np.max(dem_elevation)),
        "gpx_minus_dtm_delta_mean_m": float(np.mean(elevation-dem_elevation)),
        "gpx_minus_dtm_delta_rmse_m": float(np.sqrt(np.mean((elevation-dem_elevation)**2))),
        "gpx_minus_dtm_delta_max_abs_m": float(np.max(np.abs(elevation-dem_elevation))),
        "coordinate_frame": "EPSG:32637, same local origin as terrain GLB",
        "status": "candidate road slab draped to GEDTM30 terrain; verify GPX against current road imagery",
    }
    (OUT / "mesh_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
