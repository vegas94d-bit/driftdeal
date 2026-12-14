#!/usr/bin/env python3
"""Flag broad terrain-slope candidates beside the Ahun GPX route.

This is a screening layer from a ~30 m DTM, not a roadside-object detector.
It never creates walls, guardrails, cuts, or changes the road geometry.
"""
from __future__ import annotations

import json
import math
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations/ahun/generated"
ROUTE = OUT / "route.geojson"
RASTER = OUT / "ahun_terrain_crop.tif"
REPORT = OUT / "ahun_corridor_analysis.json"
GEOJSON = OUT / "ahun_terrain_candidates.geojson"
PREVIEW = OUT / "ahun_terrain_candidates.png"
ZONES = OUT / "ahun_terrain_candidate_zones.geojson"
SAMPLE_OFFSETS_M = (30.0, 60.0, 90.0)
MIN_SLOPE_DEG = 15.0


def slope_angle(delta_elevation_m: float, horizontal_distance_m: float) -> float:
    """Return the absolute broad slope angle in degrees."""
    if horizontal_distance_m <= 0:
        raise ValueError("horizontal_distance_m must be positive")
    return math.degrees(math.atan(abs(delta_elevation_m) / horizontal_distance_m))


def classify_slope(angle_deg: float) -> str:
    """Classify a broad terrain constraint candidate, not an engineered feature."""
    if angle_deg < 15.0:
        return "gentle"
    if angle_deg < 30.0:
        return "moderate"
    if angle_deg < 40.0:
        return "steep"
    return "very_steep"


def left_unit_normal(tangent_xy):
    """Return the unit left normal for an east/north projected tangent."""
    import numpy as np

    tangent = np.asarray(tangent_xy, dtype=float)
    length = float(np.linalg.norm(tangent))
    if length <= 1e-9:
        raise ValueError("tangent must have non-zero length")
    return np.array([-tangent[1], tangent[0]]) / length


def group_candidate_runs(features: list[dict], max_gap_m: float = 100.0, min_points: int = 4) -> list[dict]:
    """Aggregate point samples into review zones without asserting real objects."""
    grouped: dict[tuple[str, float, str], list[dict]] = {}
    for feature in features:
        props = feature["properties"]
        key = (props["side_of_road"], float(props["sample_offset_m"]), props["slope_band"])
        grouped.setdefault(key, []).append(feature)

    zones = []
    for (side, offset, band), samples in grouped.items():
        samples.sort(key=lambda item: item["properties"]["route_point_index"])
        run = []

        def emit(items: list[dict]) -> None:
            if len(items) < min_points:
                return
            first = items[0]["properties"]
            last = items[-1]["properties"]
            coords = [item["geometry"]["coordinates"] for item in items]
            zones.append({
                "type": "Feature",
                "properties": {
                    "evidence_class": "terrain_candidate",
                    "candidate_type": "broad_slope_review_zone",
                    "side_of_road": side,
                    "sample_offset_m": offset,
                    "slope_band": band,
                    "route_point_start": first["route_point_index"],
                    "route_point_end": last["route_point_index"],
                    "distance_along_start_m": first["distance_along_route_m"],
                    "distance_along_end_m": last["distance_along_route_m"],
                    "sample_count": len(items),
                    "confidence": "low",
                    "source_resolution_m": 30,
                    "limitations": "Aggregated broad DTM samples; not a mapped cliff, wall, guardrail, or road edge.",
                },
                "geometry": {"type": "LineString", "coordinates": coords},
            })

        for sample in samples:
            if run:
                prev = run[-1]["properties"]
                current = sample["properties"]
                consecutive = current["route_point_index"] == prev["route_point_index"] + 1
                distance_ok = current["distance_along_route_m"] - prev["distance_along_route_m"] <= max_gap_m
                if not (consecutive and distance_ok):
                    emit(run)
                    run = []
            run.append(sample)
        emit(run)
    return sorted(
        zones,
        key=lambda item: (
            item["properties"]["side_of_road"],
            item["properties"]["sample_offset_m"],
            item["properties"]["route_point_start"],
        ),
    )


def main() -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import numpy as np
    import rasterio
    from pyproj import Transformer
    from scipy.ndimage import map_coordinates

    if not ROUTE.exists() or not RASTER.exists():
        raise FileNotFoundError("Build route.geojson and the Ahun terrain crop first")

    route_data = json.loads(ROUTE.read_text(encoding="utf-8"))
    route_feature = next(
        f for f in route_data["features"] if f["geometry"]["type"] == "LineString"
    )
    route_ll = np.asarray(route_feature["geometry"]["coordinates"], dtype=float)[:, :2]
    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
    to_ll = Transformer.from_crs("EPSG:32637", "EPSG:4326", always_xy=True)
    east, north = to_utm.transform(route_ll[:, 0], route_ll[:, 1])
    route_xy = np.column_stack((east, north))
    along = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(route_xy, axis=0), axis=1))]

    features = []
    samples_by_side = {"left": 0, "right": 0}
    with rasterio.open(RASTER) as ds:
        inverse = ~ds.transform
        dem = ds.read(1)
        h, w = dem.shape

        def sample_elevation(x: float, y: float) -> float:
            lon, lat = to_ll.transform(x, y)
            col, row = inverse * (lon, lat)
            col -= 0.5
            row -= 0.5
            if row < 0 or col < 0 or row > h - 1 or col > w - 1:
                return float("nan")
            return float(map_coordinates(
                dem, np.asarray([[row], [col]]), order=1, mode="nearest"
            )[0])

        for i, point in enumerate(route_xy):
            if i == 0:
                tangent = route_xy[1] - route_xy[0]
            elif i == len(route_xy) - 1:
                tangent = route_xy[-1] - route_xy[-2]
            else:
                tangent = route_xy[i + 1] - route_xy[i - 1]
            length = float(np.linalg.norm(tangent))
            if length < 1e-6:
                continue
            normal = np.array([-tangent[1], tangent[0]]) / length
            center_z = sample_elevation(float(point[0]), float(point[1]))
            if not math.isfinite(center_z):
                continue

            for side_name, sign in (("left", 1.0), ("right", -1.0)):
                for offset in SAMPLE_OFFSETS_M:
                    sample_xy = point + normal * sign * offset
                    side_z = sample_elevation(float(sample_xy[0]), float(sample_xy[1]))
                    if not math.isfinite(side_z):
                        continue
                    angle = slope_angle(side_z - center_z, offset)
                    samples_by_side[side_name] += 1
                    if angle < MIN_SLOPE_DEG:
                        continue
                    lon, lat = to_ll.transform(float(sample_xy[0]), float(sample_xy[1]))
                    features.append({
                        "type": "Feature",
                        "properties": {
                            "evidence_class": "terrain_candidate",
                            "candidate_type": "broad_slope_constraint",
                            "route_point_index": int(i),
                            "distance_along_route_m": round(float(along[i]), 1),
                            "side_of_road": side_name,
                            "sample_offset_m": offset,
                            "elevation_delta_m": round(float(side_z - center_z), 2),
                            "slope_angle_deg": round(float(angle), 1),
                            "slope_band": classify_slope(angle),
                            "source_resolution_m": 30,
                            "confidence": "low",
                            "limitations": "Broad DTM sample; not evidence of a cliff, wall, guardrail, or road edge.",
                        },
                        "geometry": {"type": "Point", "coordinates": [lon, lat]},
                    })

    collection = {
        "type": "FeatureCollection",
        "name": "Ahun broad terrain-slope candidates",
        "license": "Derived from GEDTM30 terrain and candidate GPX; retain source attribution.",
        "features": features,
    }
    GEOJSON.write_text(json.dumps(collection, ensure_ascii=False, indent=2), encoding="utf-8")

    counts = {}
    for feature in features:
        band = feature["properties"]["slope_band"]
        counts[band] = counts.get(band, 0) + 1
    report = {
        "status": "screening only",
        "evidence_class": "terrain_candidate",
        "route_points": int(len(route_xy)),
        "sample_offsets_m": list(SAMPLE_OFFSETS_M),
        "minimum_reported_slope_deg": MIN_SLOPE_DEG,
        "source_raster": "GEDTM30 filtered DTM; approximately 30 m source spacing",
        "samples_by_side": samples_by_side,
        "candidate_points": len(features),
        "candidate_counts_by_slope_band": counts,
        "outputs": [GEOJSON.name, PREVIEW.name],
        "limitations": [
            "A 30 m DTM cannot resolve road shoulders, retaining walls, guardrails, drainage, or narrow rock cuts.",
            "Slope candidates are broad terrain context only and require current imagery review.",
            "No candidate changes the GPX centerline, terrain mesh, or road mesh.",
            "No roadside object is generated or asserted to exist.",
        ],
    }
    zones = group_candidate_runs(features)
    zone_collection = {\n        "type": "FeatureCollection",\n        "name": "Ahun broad terrain-slope review zones",\n        "features": zones,\n    }\n    ZONES.write_text(json.dumps(zone_collection, ensure_ascii=False, indent=2), encoding="utf-8")\n    report["candidate_zones"] = len(zones)\n    report["zone_grouping"] = {"max_route_gap_m": 100.0, "minimum_samples_per_zone": 4}\n    report["outputs"].append(ZONES.name)\n    REPORT.write_text(json.dumps(report, indent=2), encoding="utf-8")\n
    with rasterio.open(RASTER) as ds:
        dem = ds.read(1)
        fig, ax = plt.subplots(figsize=(12, 8), dpi=160)
        ax.imshow(dem, cmap="terrain", origin="upper")
        route_cols, route_rows = [], []
        for lon, lat in route_ll:
            col, row = (~ds.transform) * (float(lon), float(lat))
            route_cols.append(col - 0.5)
            route_rows.append(row - 0.5)
        ax.plot(route_cols, route_rows, color="#20252b", linewidth=1.4, label="Candidate GPX")
        if features:
            colors = {"moderate": "#e6b84a", "steep": "#e47736", "very_steep": "#bd3434"}
            for band, color in colors.items():
                subset = [f for f in features if f["properties"]["slope_band"] == band]
                if not subset:
                    continue
                cols, rows = [], []
                for feature in subset:
                    lon, lat = feature["geometry"]["coordinates"]
                    col, row = (~ds.transform) * (lon, lat)
                    cols.append(col - 0.5)
                    rows.append(row - 0.5)
                ax.scatter(cols, rows, s=8, c=color, label=f"{band.replace('_', ' ')} candidates")
        ax.set_title("AHUN — BROAD TERRAIN CONSTRAINT CANDIDATES\nGEDTM30 ~30 m · screening layer only")
        ax.set_xlabel("Raster columns")
        ax.set_ylabel("Raster rows")
        ax.legend(loc="upper right")
        fig.tight_layout()
        fig.savefig(PREVIEW, bbox_inches="tight")
        plt.close(fig)

    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
