#!/usr/bin/env python3
"""Build a candidate Big Akhun road centerline from OpenStreetMap."""
from __future__ import annotations

import heapq
import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations" / "ahun" / "generated"
BBOX = (43.535, 39.795, 43.558, 39.860)  # south, west, north, east
START = (43.540444, 39.804925)  # lat, lon; approximate Sputnik access reference
FINISH = (43.550395, 39.843507)  # lat, lon; approximate summit road reference
MAX_ANCHOR_SNAP_M = 400.0
ALLOWED = {
    "primary", "secondary", "tertiary", "unclassified",
    "residential", "service", "track", "living_street",
}
OVERPASS_ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.vk.com/osm/tools/overpass/api/",
)


def haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Coordinates are (latitude, longitude)."""
    radius = 6371008.8
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp = math.radians(b[0] - a[0])
    dl = math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(h))


def fetch_osm() -> dict:
    south, west, north, east = BBOX
    query = (
        f'[out:json][timeout:90];way["highway"]'
        f'({south},{west},{north},{east});(._;>;);out body;'
    )
    payload = urllib.parse.urlencode({"data": query}).encode()
    errors = []
    for endpoint in OVERPASS_ENDPOINTS:
        request = urllib.request.Request(
            endpoint,
            data=payload,
            headers={
                "User-Agent": "Driftdeal-Ahun-LevelBuilder/1.2",
                "Content-Type": "application/x-www-form-urlencoded",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                data = json.loads(response.read())
            if not isinstance(data.get("elements"), list):
                raise ValueError(f"Unexpected Overpass response from {endpoint}")
            print(f"OSM data source: {endpoint}")
            return data
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError) as exc:
            errors.append(f"{endpoint}: {exc}")

    raise RuntimeError(
        "All configured Overpass endpoints failed:\\n  " + "\\n  ".join(errors)
    )


def build_graph(osm: dict):
    nodes = {
        element["id"]: (element["lat"], element["lon"])
        for element in osm["elements"]
        if element["type"] == "node"
    }
    graph: dict[int, list[tuple[int, float]]] = {}
    ways = []

    for way in (e for e in osm["elements"] if e["type"] == "way"):
        tags = way.get("tags", {})
        highway = tags.get("highway", "")
        refs = way.get("nodes", [])
        if highway not in ALLOWED or len(refs) < 2:
            continue
        if any(node_id not in nodes for node_id in refs):
            continue

        ways.append(way)
        penalty = 1.0 if highway in {
            "primary", "secondary", "tertiary", "unclassified", "residential"
        } else 1.12
        oneway = tags.get("oneway", "").lower()
        if tags.get("junction") == "roundabout":
            oneway = "yes"

        for a, b in zip(refs, refs[1:]):
            # Keep sink-only nodes in the graph too, so a one-way road endpoint
            # can still be selected as a route destination.
            graph.setdefault(a, [])
            graph.setdefault(b, [])
            cost = haversine(nodes[a], nodes[b]) * penalty
            if oneway == "-1":
                graph.setdefault(b, []).append((a, cost))
            elif oneway in {"yes", "1", "true"}:
                graph.setdefault(a, []).append((b, cost))
            else:
                graph.setdefault(a, []).append((b, cost))
                graph.setdefault(b, []).append((a, cost))

    return nodes, graph, ways


def nearest(nodes: dict, graph: dict, anchor: tuple[float, float]) -> tuple[int, float]:
    """Snap only to nodes that belong to the usable drivable graph."""
    node_id = min(graph, key=lambda key: haversine(nodes[key], anchor))
    return node_id, haversine(nodes[node_id], anchor)


def shortest(graph: dict, start: int, finish: int) -> list[int]:
    distances = {start: 0.0}
    previous = {}
    queue = [(0.0, start)]

    while queue:
        cost, current = heapq.heappop(queue)
        if current == finish:
            break
        if cost != distances.get(current):
            continue
        for neighbor, edge_cost in graph.get(current, []):
            candidate = cost + edge_cost
            if candidate < distances.get(neighbor, float("inf")):
                distances[neighbor] = candidate
                previous[neighbor] = current
                heapq.heappush(queue, (candidate, neighbor))

    if finish not in distances:
        raise RuntimeError("No directed drivable OSM route connects the snapped anchors.")

    path = [finish]
    current = finish
    while current != start:
        current = previous[current]
        path.append(current)
    return path[::-1]


def feature(coords: list, properties: dict) -> dict:
    return {
        "type": "Feature",
        "properties": properties,
        "geometry": {"type": "LineString", "coordinates": coords},
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    osm = fetch_osm()
    nodes, graph, ways = build_graph(osm)
    if not graph:
        raise RuntimeError("OSM query returned no usable drivable road graph.")

    start_node, start_snap_m = nearest(nodes, graph, START)
    finish_node, finish_snap_m = nearest(nodes, graph, FINISH)
    if start_snap_m > MAX_ANCHOR_SNAP_M:
        raise RuntimeError(
            f"Start anchor snapped {start_snap_m:.1f} m away "
            f"(limit {MAX_ANCHOR_SNAP_M:.0f} m); review BBOX/anchor."
        )
    if finish_snap_m > MAX_ANCHOR_SNAP_M:
        raise RuntimeError(
            f"Finish anchor snapped {finish_snap_m:.1f} m away "
            f"(limit {MAX_ANCHOR_SNAP_M:.0f} m); review BBOX/anchor."
        )

    path = shortest(graph, start_node, finish_node)
    coordinates = [[nodes[node_id][1], nodes[node_id][0]] for node_id in path]
    route_length = sum(
        haversine(
            (coordinates[i][1], coordinates[i][0]),
            (coordinates[i + 1][1], coordinates[i + 1][0]),
        )
        for i in range(len(coordinates) - 1)
    )

    route = {
        "type": "FeatureCollection",
        "name": "Big Akhun candidate route",
        "features": [feature(coordinates, {
            "kind": "candidate_centerline",
            "source": "OpenStreetMap",
            "start_node": start_node,
            "finish_node": finish_node,
            "length_m": round(route_length, 1),
        })],
    }

    network_features = []
    for way in ways:
        line = [[nodes[node_id][1], nodes[node_id][0]] for node_id in way["nodes"]]
        if len(line) >= 2:
            tags = way.get("tags", {})
            network_features.append(feature(line, {
                "osm_way_id": way["id"],
                "highway": tags.get("highway"),
                "name": tags.get("name", ""),
                "oneway": tags.get("oneway", ""),
            }))

    (OUT / "route.geojson").write_text(
        json.dumps(route, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (OUT / "network.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": network_features},
                   ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    report = {
        "source": "OpenStreetMap via Overpass API",
        "license": "ODbL 1.0; attribution required",
        "retrieved_unix": int(time.time()),
        "bbox_south_west_north_east": BBOX,
        "start_anchor_lat_lon": START,
        "finish_anchor_lat_lon": FINISH,
        "snapped_start_node": start_node,
        "snapped_finish_node": finish_node,
        "start_snap_distance_m": round(start_snap_m, 1),
        "finish_snap_distance_m": round(finish_snap_m, 1),
        "route_nodes": len(path),
        "network_ways": len(ways),
        "route_length_m": round(route_length, 1),
        "validation": "candidate only; visually inspect against OSM before production use",
    }
    (OUT / "build_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
