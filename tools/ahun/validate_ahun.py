#!/usr/bin/env python3
"""Validate the generated Big Akhun OSM candidate before Blender import.

This checks data integrity and plausibility only. It does not certify the road
as drivable, surveyed, or production-ready; a human map comparison is required.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "locations" / "ahun" / "generated"
ROUTE_FILE = GEN / "route.geojson"
REPORT_FILE = GEN / "build_report.json"

# Broad source area used by build_ahun.py, in WGS84.
BBOX = (43.535, 39.795, 43.558, 39.850)  # south, west, north, east
MAX_ANCHOR_SNAP_M = 400.0
MIN_ROUTE_LENGTH_M = 5000.0
MAX_ROUTE_LENGTH_M = 20000.0
MAX_SINGLE_SEGMENT_M = 500.0


def haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Coordinates are (longitude, latitude)."""
    lon1, lat1 = map(math.radians, a)
    lon2, lat2 = map(math.radians, b)
    dlon, dlat = lon2 - lon1, lat2 - lat1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(h))


def fail(message: str) -> None:
    raise ValueError(message)


def main() -> int:
    if not ROUTE_FILE.exists() or not REPORT_FILE.exists():
        print("FAIL: generated route/report missing. Run build_ahun.py first.")
        return 2

    route_data = json.loads(ROUTE_FILE.read_text(encoding="utf-8"))
    report = json.loads(REPORT_FILE.read_text(encoding="utf-8"))
    features = route_data.get("features", [])
    if len(features) != 1:
        fail(f"Expected exactly one candidate route feature, got {len(features)}")

    geometry = features[0].get("geometry", {})
    if geometry.get("type") != "LineString":
        fail("Candidate route geometry must be a LineString")

    coords = geometry.get("coordinates", [])
    if len(coords) < 20:
        fail(f"Route has too few vertices ({len(coords)}); inspect OSM extraction")

    for index, coord in enumerate(coords):
        if len(coord) < 2:
            fail(f"Coordinate {index} has fewer than two values")
        lon, lat = float(coord[0]), float(coord[1])
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            fail(f"Coordinate {index} outside WGS84 bounds: {coord}")
        south, west, north, east = BBOX
        if not (west <= lon <= east and south <= lat <= north):
            fail(f"Coordinate {index} outside source BBOX: {coord}")

    points = [(float(c[0]), float(c[1])) for c in coords]
    segment_lengths = [haversine(a, b) for a, b in zip(points, points[1:])]
    if any(length < 0.05 for length in segment_lengths):
        fail("Duplicate or near-duplicate consecutive route vertices found")
    longest = max(segment_lengths)
    if longest > MAX_SINGLE_SEGMENT_M:
        fail(f"Suspicious route gap: {longest:.1f} m between adjacent vertices")

    route_length = sum(segment_lengths)
    if not MIN_ROUTE_LENGTH_M <= route_length <= MAX_ROUTE_LENGTH_M:
        fail(f"Route length {route_length:.1f} m outside plausibility range")

    start_anchor = tuple(report["start_anchor_lat_lon"][::-1])
    finish_anchor = tuple(report["finish_anchor_lat_lon"][::-1])
    start_snap = haversine(points[0], start_anchor)
    finish_snap = haversine(points[-1], finish_anchor)
    if start_snap > MAX_ANCHOR_SNAP_M:
        fail(f"Start snapped {start_snap:.1f} m from anchor (limit {MAX_ANCHOR_SNAP_M:.0f} m)")
    if finish_snap > MAX_ANCHOR_SNAP_M:
        fail(f"Finish snapped {finish_snap:.1f} m from anchor (limit {MAX_ANCHOR_SNAP_M:.0f} m)")

    declared_length = float(report.get("route_length_m", 0))
    if declared_length and abs(declared_length - route_length) > max(5.0, route_length * 0.005):
        fail(
            f"Length mismatch: GeoJSON={route_length:.1f} m, "
            f"report={declared_length:.1f} m"
        )

    print("PASS: structural and plausibility checks")
    print(f"  vertices: {len(points)}")
    print(f"  route length: {route_length:.1f} m")
    print(f"  longest segment: {longest:.1f} m")
    print(f"  start snap: {start_snap:.1f} m")
    print(f"  finish snap: {finish_snap:.1f} m")
    print("  status: candidate only; visually compare against OSM before use")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        raise SystemExit(1)
