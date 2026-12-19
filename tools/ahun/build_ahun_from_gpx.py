#!/usr/bin/env python3
"""Import the published Big Akhun ascent GPX as a candidate road centerline.

The GPX is downloaded at build time and is not committed to this repository.
Compare it with current OSM/aerial imagery before production use.
"""
from __future__ import annotations

import json
import math
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations" / "ahun" / "generated"
GPX_URL = "https://www.quaeldich.de/qdtp/anfahrten/78246_8602.gpx"
SOURCE_PAGE = "https://www.quaeldich.de/paesse/achun/befahrungen/suedwestauffahrt-von-sotschi/"
START = (43.540444, 39.804925)  # lat, lon; approximate Sputnik access reference
FINISH = (43.550395, 39.843507)  # lat, lon; approximate summit road reference
BBOX = (43.535, 39.795, 43.560, 39.900)  # south, west, north, east
MAX_ANCHOR_SNAP_M = 400.0
MIN_ROUTE_LENGTH_M = 5000.0
MAX_ROUTE_LENGTH_M = 20000.0
GPX_CACHE = ROOT / ".cache" / "ahun" / "source.gpx"


def haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    radius = 6371008.8
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp = math.radians(b[0] - a[0])
    dl = math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(h))


def parse_gpx(xml_bytes: bytes) -> list[list[float]]:
    root = ET.fromstring(xml_bytes)
    points: list[list[float]] = []
    for node in root.iter():
        if node.tag.rsplit("}", 1)[-1] != "trkpt":
            continue
        lat, lon = float(node.attrib["lat"]), float(node.attrib["lon"])
        point = [lon, lat]
        elevation = next(
            (child.text for child in node
             if child.tag.rsplit("}", 1)[-1] == "ele" and child.text),
            None,
        )
        if elevation is not None:
            point.append(float(elevation))
        points.append(point)
    if len(points) < 20:
        raise ValueError(f"GPX contains too few track points: {len(points)}")
    return points


def download_gpx(url: str = GPX_URL, attempts: int = 3, timeout: float = 45.0) -> bytes:
    """Download the source track with bounded retries for transient network errors."""
    if attempts < 1:
        raise ValueError("attempts must be at least 1")
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "Driftdeal-Ahun-LevelBuilder/1.0"},
    )
    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                payload = response.read()
            if not payload:
                raise ValueError("GPX source returned an empty response")
            return payload
        except urllib.error.HTTPError as error:
            if error.code not in (408, 425, 429, 500, 502, 503, 504):
                raise
            last_error = error
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            last_error = error
        if attempt + 1 < attempts:
            delay = min(2 ** attempt, 8)
            print(
                f"GPX download attempt {attempt + 1}/{attempts} failed: "
                f"{last_error}; retrying in {delay}s",
                flush=True,
            )
            time.sleep(delay)
    raise RuntimeError(
        f"Could not download candidate GPX after {attempts} attempts: {last_error}"
    ) from last_error


def load_gpx_source(cache_path: Path = GPX_CACHE) -> tuple[bytes, str]:
    """Prefer the live source; use a previously validated cache if it is offline."""
    try:
        payload = download_gpx()
        parse_gpx(payload)
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_bytes(payload)
        return payload, "live_download"
    except (RuntimeError, urllib.error.URLError, TimeoutError, OSError) as error:
        if not cache_path.is_file():
            raise RuntimeError(
                f"GPX source unavailable and no cached source exists at {cache_path}"
            ) from error
        payload = cache_path.read_bytes()
        parse_gpx(payload)
        print(f"Using cached GPX source after download failure: {error}", flush=True)
        return payload, "cached_source"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    gpx_bytes, acquisition_method = load_gpx_source()
    coordinates = parse_gpx(gpx_bytes)

    south, west, north, east = BBOX
    for index, (lon, lat, *_) in enumerate(coordinates):
        if not (west <= lon <= east and south <= lat <= north):
            raise ValueError(f"GPX point {index} outside Ahun source bounds: {lon}, {lat}")

    start_snap = haversine((coordinates[0][1], coordinates[0][0]), START)
    finish_snap = haversine((coordinates[-1][1], coordinates[-1][0]), FINISH)
    if start_snap > MAX_ANCHOR_SNAP_M or finish_snap > MAX_ANCHOR_SNAP_M:
        raise ValueError(
            f"GPX endpoints do not match the intended ascent: "
            f"start={start_snap:.1f} m, finish={finish_snap:.1f} m"
        )

    length = sum(
        haversine((a[1], a[0]), (b[1], b[0]))
        for a, b in zip(coordinates, coordinates[1:])
    )
    if not MIN_ROUTE_LENGTH_M <= length <= MAX_ROUTE_LENGTH_M:
        raise ValueError(f"GPX route length outside plausibility range: {length:.1f} m")

    has_elevation = all(len(point) >= 3 for point in coordinates)
    route = {
        "type": "FeatureCollection",
        "name": "Big Akhun ascent GPX candidate",
        "features": [{
            "type": "Feature",
            "properties": {
                "kind": "candidate_centerline",
                "source": "quaeldich.de published GPX track",
                "source_page": SOURCE_PAGE,
                "source_gpx": GPX_URL,
                "elevation_available": has_elevation,
                "length_m": round(length, 1),
            },
            "geometry": {"type": "LineString", "coordinates": coordinates},
        }],
    }
    report = {
        "source": "quaeldich.de published GPX",
        "acquisition_method": acquisition_method,
        "source_page": SOURCE_PAGE,
        "source_gpx": GPX_URL,
        "retrieved_utc": datetime.now(timezone.utc).isoformat(),
        "start_anchor_lat_lon": START,
        "finish_anchor_lat_lon": FINISH,
        "start_snap_distance_m": round(start_snap, 1),
        "finish_snap_distance_m": round(finish_snap, 1),
        "route_nodes": len(coordinates),
        "route_bounds_lon_lat": {
            "min_lon": round(min(point[0] for point in coordinates), 7),
            "min_lat": round(min(point[1] for point in coordinates), 7),
            "max_lon": round(max(point[0] for point in coordinates), 7),
            "max_lat": round(max(point[1] for point in coordinates), 7),
        },
        "route_length_m": round(length, 1),
        "elevation_available": has_elevation,
        "validation": "candidate only; compare track with current OSM and aerial imagery",
    }
    (OUT / "route.geojson").write_text(
        json.dumps(route, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (OUT / "build_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
