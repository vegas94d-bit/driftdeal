#!/usr/bin/env python3
"""Compare the published Ahun GPX candidate against current OSM road geometry.

This is a proximity cross-check, not an automatic route replacement: OSM may
contain parallel access roads, incomplete mapping, or generalized centerlines.
"""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations/ahun/generated"
GPX_ROUTE = OUT / "route.geojson"
REPORT = OUT / "ahun_osm_comparison.json"
PREVIEW = OUT / "ahun_osm_comparison.png"


def load_osm_builder():
    path = Path(__file__).with_name("build_ahun.py")
    spec = importlib.util.spec_from_file_location("ahun_osm_builder", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def point_segment_distances(points: np.ndarray, starts: np.ndarray, ends: np.ndarray) -> np.ndarray:
    """Return each point's minimum planar distance to any segment."""
    delta = ends - starts
    denom = np.einsum("ij,ij->i", delta, delta)
    denom[denom == 0] = 1e-12
    best = np.full(len(points), np.inf)
    for offset in range(0, len(points), 64):
        batch = points[offset:offset + 64]
        rel = batch[:, None, :] - starts[None, :, :]
        t = np.clip(np.einsum("bsi,si->bs", rel, delta) / denom[None, :], 0.0, 1.0)
        nearest = starts[None, :, :] + t[:, :, None] * delta[None, :, :]
        dist = np.linalg.norm(batch[:, None, :] - nearest, axis=2)
        best[offset:offset + len(batch)] = dist.min(axis=1)
    return best


def main() -> None:
    if not GPX_ROUTE.exists():
        raise FileNotFoundError("Build the published GPX route before the OSM comparison")
    route_data = json.loads(GPX_ROUTE.read_text(encoding="utf-8"))
    route_feature = next(f for f in route_data["features"] if f["geometry"]["type"] == "LineString")
    route_ll = np.asarray(route_feature["geometry"]["coordinates"], dtype=float)[:, :2]

    osm_builder = load_osm_builder()
    osm = osm_builder.fetch_osm()
    nodes, graph, ways = osm_builder.build_graph(osm)
    allowed_ids = set(graph)
    segments_ll = []
    for way in ways:
        refs = [node_id for node_id in way.get("nodes", []) if node_id in nodes]
        for a, b in zip(refs, refs[1:]):
            segments_ll.append((nodes[a][1], nodes[a][0], nodes[b][1], nodes[b][0]))
    if not segments_ll:
        raise RuntimeError("OSM returned no usable drivable road segments")

    transformer = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
    route_x, route_y = transformer.transform(route_ll[:, 0], route_ll[:, 1])
    seg = np.asarray(segments_ll, dtype=float)
    ax, ay = transformer.transform(seg[:, 0], seg[:, 1])
    bx, by = transformer.transform(seg[:, 2], seg[:, 3])
    route_xy = np.column_stack((route_x, route_y))
    starts = np.column_stack((ax, ay))
    ends = np.column_stack((bx, by))
    distances = point_segment_distances(route_xy, starts, ends)

    # Sampled GPX points are not uniformly spaced; report the distribution and
    # retain the original track rather than snapping it to OSM.
    report = {
        "status": "reference comparison only; GPX route is unchanged",
        "osm_source": "OpenStreetMap via Overpass API",
        "osm_license": "ODbL 1.0; attribution required",
        "osm_usable_ways": len(ways),
        "osm_drivable_graph_nodes": len(allowed_ids),
        "osm_segments_compared": len(segments_ll),
        "gpx_points_compared": len(route_xy),
        "distance_to_nearest_osm_road_m": {
            "min": round(float(np.min(distances)), 1),
            "median": round(float(np.median(distances)), 1),
            "p90": round(float(np.percentile(distances, 90)), 1),
            "p95": round(float(np.percentile(distances, 95)), 1),
            "max": round(float(np.max(distances)), 1),
        },
        "points_over_25m": int(np.sum(distances > 25)),
        "points_over_50m": int(np.sum(distances > 50)),
        "worst_point_indices": [
            {"index": int(i), "distance_m": round(float(distances[i]), 1)}
            for i in np.argsort(distances)[-10:][::-1]
        ],
        "interpretation": (
            "Nearest-road distance is a screening metric only. Review the overlay; "
            "parallel roads, access spurs, OSM omissions and centerline generalization "
            "can create both false matches and false outliers."
        ),
    }
    REPORT.write_text(json.dumps(report, indent=2), encoding="utf-8")

    fig, axp = plt.subplots(figsize=(11, 9), dpi=160)
    for s, e in zip(starts, ends):
        axp.plot((s[0], e[0]), (s[1], e[1]), color="#8a969e", linewidth=0.65, alpha=0.65)
    scatter = axp.scatter(route_xy[:, 0], route_xy[:, 1], c=distances, cmap="magma_r",
                          s=11, vmin=0, vmax=max(50, float(np.percentile(distances, 95))))
    axp.plot(route_xy[:, 0], route_xy[:, 1], color="#20252b", linewidth=0.7, alpha=0.7)
    axp.set_aspect("equal", adjustable="datalim")
    axp.set_title("BIG AKHUN — GPX CANDIDATE vs OSM ROAD NETWORK")
    axp.set_xlabel("UTM 37N easting (m)")
    axp.set_ylabel("UTM 37N northing (m)")
    axp.grid(alpha=0.18)
    fig.colorbar(scatter, ax=axp, label="Distance to nearest OSM road (m)")
    fig.tight_layout()
    fig.savefig(PREVIEW, bbox_inches="tight")
    plt.close(fig)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
