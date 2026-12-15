#!/usr/bin/env python3
"""Dense clearance screening of road/shoulder top faces against the exact DTM triangle grid.

This is a geometric consistency diagnostic, not a survey-accuracy or collision test.
It samples upward-facing mesh triangles at vertices and centroids against the same
piecewise-planar triangulation used by build_ahun_terrain.py.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import rasterio
import trimesh
from pyproj import Transformer
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations/ahun/generated"
RASTER = OUT / "ahun_terrain_crop.tif"
TERRAIN_REPORT = OUT / "ahun_terrain_report.json"
MESHES = {
    "road": OUT / "ahun_road_blockout.glb",
    "shoulder": OUT / "ahun_shoulder_blockout.glb",
}
REPORT = OUT / "ahun_surface_clearance_report.json"
ROUTE = OUT / "route.geojson"
STATION_PROFILE = OUT / "ahun_road_station_profile.json"
NEGATIVE_TOLERANCE_M = -0.01


def sample_piecewise_triangles(z: np.ndarray, rows: np.ndarray, cols: np.ndarray):
    """Sample a regular raster triangulated as (a,d,b) and (b,d,e) per cell."""
    rows = np.asarray(rows, dtype=float)
    cols = np.asarray(cols, dtype=float)
    valid = ((rows >= 0) & (cols >= 0) &
             (rows < z.shape[0] - 1) & (cols < z.shape[1] - 1))
    out = np.full(rows.shape, np.nan, dtype=float)
    if not np.any(valid):
        return out, valid
    rv, cv = rows[valid], cols[valid]
    r0, c0 = np.floor(rv).astype(int), np.floor(cv).astype(int)
    fr, fc = rv - r0, cv - c0
    a = z[r0, c0]
    b = z[r0, c0 + 1]
    d = z[r0 + 1, c0]
    e = z[r0 + 1, c0 + 1]
    first = fr + fc <= 1.0
    values = np.empty_like(fr)
    values[first] = a[first] + fr[first] * (d[first] - a[first]) + fc[first] * (b[first] - a[first])
    values[~first] = (
        e[~first] + (1.0 - fr[~first]) * (b[~first] - e[~first]) +
        (1.0 - fc[~first]) * (d[~first] - e[~first])
    )
    out[valid] = values
    return out, valid


def load_meshes(path: Path):
    loaded = trimesh.load(path, force="scene", process=False)
    if isinstance(loaded, trimesh.Trimesh):
        return [loaded]
    meshes = []
    # Apply node world transforms: GLB geometry may not be stored in world space.
    for node_name in loaded.graph.nodes_geometry:
        transform, geometry_name = loaded.graph.get(node_name)
        geometry = loaded.geometry[geometry_name]
        if not isinstance(geometry, trimesh.Trimesh):
            continue
        mesh = geometry.copy()
        mesh.apply_transform(transform)
        meshes.append(mesh)
    return meshes


def attribute_generated_stations(points_xy, profile_xy):
    """Return nearest generated station indices and distances for XY samples."""
    points = np.asarray(points_xy, dtype=float)
    profile = np.asarray(profile_xy, dtype=float)
    if points.ndim != 2 or points.shape[1] != 2 or not np.isfinite(points).all():
        raise ValueError("points_xy must be a finite Nx2 array")
    if profile.ndim != 2 or profile.shape[1] != 2 or len(profile) < 2 or not np.isfinite(profile).all():
        raise ValueError("profile_xy must be a finite Mx2 array with at least two stations")
    distances, indices = cKDTree(profile).query(points, k=1)
    return np.asarray(distances, dtype=float), np.asarray(indices, dtype=int)


def summarize_clearance_by_station(points, clearance, profile_xy, station_profile):
    """Aggregate clearance samples by nearest generated station and road side."""
    points = np.asarray(points, dtype=float)
    clearance = np.asarray(clearance, dtype=float)
    distances, indices = attribute_generated_stations(points[:, :2], profile_xy)
    tangents = np.empty_like(profile_xy)
    tangents[0] = profile_xy[1] - profile_xy[0]
    tangents[-1] = profile_xy[-1] - profile_xy[-2]
    if len(profile_xy) > 2:
        tangents[1:-1] = profile_xy[2:] - profile_xy[:-2]
    lengths = np.linalg.norm(tangents, axis=1)
    if np.any(lengths < 1e-9):
        raise ValueError("Generated station profile contains a degenerate tangent")
    normals = np.column_stack((-tangents[:, 1], tangents[:, 0])) / lengths[:, None]
    lateral = np.einsum("ij,ij->i", points[:, :2] - profile_xy[indices], normals[indices])
    sides = np.where(lateral >= 0.0, "left", "right")

    summaries = []
    for station_index in np.unique(indices):
        for side in ("left", "right"):
            mask = (indices == station_index) & (sides == side)
            if not np.any(mask):
                continue
            gaps = clearance[mask]
            station = station_profile[int(station_index)]
            summaries.append({
                "station_index": int(station_index),
                "chainage_m": float(station["chainage_m"]),
                "side": side,
                "sample_count": int(len(gaps)),
                "samples_below_minus_1cm": int(np.count_nonzero(gaps < NEGATIVE_TOLERANCE_M)),
                "clearance_min_m": float(np.min(gaps)),
                "clearance_p05_m": float(np.percentile(gaps, 5)),
                "clearance_median_m": float(np.median(gaps)),
                "nearest_station_distance_max_m": float(np.max(distances[mask])),
                "raw_dtm_crossfall_deg": float(station["raw_dtm_crossfall_deg"]),
                "applied_bank_deg": float(station["applied_bank_deg"]),
                "banking_clamped": bool(station["banking_clamped"]),
            })
    return summaries


def mesh_top_samples(mesh: trimesh.Trimesh):
    if len(mesh.faces) == 0:
        return np.empty((0, 3), dtype=float)
    normals = mesh.face_normals
    top_faces = mesh.faces[normals[:, 2] > 0.5]
    if len(top_faces) == 0:
        return np.empty((0, 3), dtype=float)
    triangles = mesh.vertices[top_faces]
    return np.vstack((triangles.reshape(-1, 3), triangles.mean(axis=1)))


def main():
    if not RASTER.exists() or not TERRAIN_REPORT.exists():
        raise FileNotFoundError("Build the terrain and road meshes before clearance screening")
    terrain_report = json.loads(TERRAIN_REPORT.read_text(encoding="utf-8"))
    origin = terrain_report["local_origin_utm_m"]
    if not ROUTE.exists():
        raise FileNotFoundError(ROUTE)
    route_data = json.loads(ROUTE.read_text(encoding="utf-8"))
    route_feature = next(
        feature for feature in route_data["features"]
        if feature["geometry"]["type"] == "LineString"
    )
    route_coords = np.asarray(route_feature["geometry"]["coordinates"], dtype=float)
    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
    route_east, route_north = to_utm.transform(route_coords[:, 0], route_coords[:, 1])
    route_local = np.column_stack((
        np.asarray(route_east) - float(origin[0]),
        np.asarray(route_north) - float(origin[1]),
    ))
    route_tree = cKDTree(route_local)
    if not STATION_PROFILE.exists():
        raise FileNotFoundError(STATION_PROFILE)
    station_profile = json.loads(STATION_PROFILE.read_text(encoding="utf-8"))["stations"]
    profile_xy = np.asarray(
        [[station["local_x_m"], station["local_y_m"]] for station in station_profile],
        dtype=float,
    )
    if len(profile_xy) < 2:
        raise ValueError("Road station profile must contain at least two stations")
    if not np.isfinite(profile_xy).all():
        raise ValueError("Road station profile contains non-finite coordinates")
    to_geo = Transformer.from_crs("EPSG:32637", "EPSG:4326", always_xy=True)
    results = {}
    with rasterio.open(RASTER) as ds:
        z = ds.read(1).astype(float)
        if ds.crs is None:
            raise ValueError("Terrain raster has no CRS")
        to_raster_crs = Transformer.from_crs("EPSG:32637", ds.crs, always_xy=True)
        inv = ~ds.transform
        for label, path in MESHES.items():
            if not path.exists():
                raise FileNotFoundError(path)
            samples = []
            for mesh in load_meshes(path):
                samples.append(mesh_top_samples(mesh))
            samples = [s for s in samples if len(s)]
            if not samples:
                results[label] = {"status": "no_upward_faces_found"}
                continue
            points = np.vstack(samples)
            east = points[:, 0] + float(origin[0])
            north = points[:, 1] + float(origin[1])
            raster_x, raster_y = to_raster_crs.transform(east, north)
            pixels = [inv * (float(x), float(y)) for x, y in zip(raster_x, raster_y)]
            cols = np.asarray([p[0] - 0.5 for p in pixels])
            rows = np.asarray([p[1] - 0.5 for p in pixels])
            ground, valid = sample_piecewise_triangles(z, rows, cols)
            if not np.any(valid):
                results[label] = {"status": "all_samples_outside_terrain_grid"}
                continue
            valid_points = points[valid]
            clearance = valid_points[:, 2] - ground[valid]
            # Attribute the worst samples to the nearest source GPX station and
            # signed road side. This is a locator for review, not a surveyed
            # station-chainage measurement.
            worst_count = min(30, len(clearance))
            worst_indices = np.argsort(clearance)[:worst_count]
            worst_points = valid_points[worst_indices]
            _, nearest_stations = route_tree.query(worst_points[:, :2], k=1)
            profile_distances, nearest_profile_stations = attribute_generated_stations(
                worst_points[:, :2], profile_xy
            )
            worst_geo_x, worst_geo_y = to_geo.transform(
                worst_points[:, 0] + float(origin[0]),
                worst_points[:, 1] + float(origin[1]),
            )
            worst_samples = []
            for sample_index, point, gap, station, geo_x, geo_y, profile_distance, profile_station_index in zip(
                worst_indices, worst_points, clearance[worst_indices],
                nearest_stations, worst_geo_x, worst_geo_y,
                profile_distances, nearest_profile_stations
            ):
                station = int(station)
                profile_distance = float(profile_distance)
                profile_station = station_profile[int(profile_station_index)]
                if station == 0:
                    tangent = route_local[1] - route_local[0]
                elif station == len(route_local) - 1:
                    tangent = route_local[-1] - route_local[-2]
                else:
                    tangent = route_local[station + 1] - route_local[station - 1]
                tangent_length = float(np.linalg.norm(tangent))
                normal = (np.asarray([-tangent[1], tangent[0]]) / tangent_length
                          if tangent_length > 1e-9 else np.asarray([0.0, 0.0]))
                lateral_offset = float(np.dot(point[:2] - route_local[station], normal))
                worst_samples.append({
                    "clearance_m": float(gap),
                    "source_gpx_station_index": station,
                    "side": "left" if lateral_offset >= 0 else "right",
                    "lateral_offset_from_nearest_gpx_station_m": lateral_offset,
                    "local_x_m": float(point[0]),
                    "local_y_m": float(point[1]),
                    "mesh_z_m": float(point[2]),
                    "longitude": float(geo_x),
                    "latitude": float(geo_y),
                    "nearest_generated_station_index": int(profile_station["station_index"]),
                    "nearest_generated_station_chainage_m": float(profile_station["chainage_m"]),
                    "distance_to_generated_station_m": float(profile_distance),
                    "raw_dtm_crossfall_deg_at_station": float(profile_station["raw_dtm_crossfall_deg"]),
                    "applied_bank_deg_at_station": float(profile_station["applied_bank_deg"]),
                    "banking_clamped_at_station": bool(profile_station["banking_clamped"]),
                })
            station_summary = summarize_clearance_by_station(
                valid_points, clearance, profile_xy, station_profile
            )
            results[label] = {
                "status": "sampled",
                "station_clearance_summary": station_summary,
                "sample_count": int(len(clearance)),
                "invalid_outside_grid": int((~valid).sum()),
                "clearance_min_m": float(np.min(clearance)),
                "clearance_p01_m": float(np.percentile(clearance, 1)),
                "clearance_p05_m": float(np.percentile(clearance, 5)),
                "clearance_median_m": float(np.median(clearance)),
                "clearance_p95_m": float(np.percentile(clearance, 95)),
                "clearance_max_m": float(np.max(clearance)),
                "samples_below_minus_1cm": int(np.count_nonzero(clearance < NEGATIVE_TOLERANCE_M)),
                "samples_below_zero": int(np.count_nonzero(clearance < 0.0)),
                "worst_samples_with_station_and_side": worst_samples,
                "method": "upward-facing triangle vertices and centroids vs exact piecewise-planar DTM cell triangulation",
            }
    report = {
        "status": "dense_surface_clearance_screening",
        "terrain_source": "same GEDTM30 raster and triangle topology used for terrain GLB",
        "negative_tolerance_m": NEGATIVE_TOLERANCE_M,
        "results": results,
        "limitations": [
            "Sampling is dense at upward-facing triangle vertices and centroids, not a complete triangle-triangle intersection proof.",
            "The terrain itself remains a coarse approximately 30 m DTM blockout.",
            "A positive clearance result does not establish survey accuracy or engine collision correctness.",
            "Road and shoulder geometry are not modified by this diagnostic.",
        ],
    }
    REPORT.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
