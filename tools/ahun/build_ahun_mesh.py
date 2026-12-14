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

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "locations/ahun/generated/route.geojson"
OUT = ROOT / "locations/ahun/generated"
ROAD_WIDTH_M = 6.5       # explicit blockout assumption, not a surveyed width
ROAD_THICKNESS_M = 0.16


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    feature = next(f for f in data["features"] if f["geometry"]["type"] == "LineString")
    coords = np.asarray(feature["geometry"]["coordinates"], dtype=float)
    if len(coords) < 20 or coords.shape[1] < 3:
        raise ValueError("Expected >=20 GPX centerline points with elevation")

    lon, lat, elevation = coords[:, 0], coords[:, 1], coords[:, 2]
    radius = 6378137.0
    lat0, lon0 = float(lat.mean()), float(lon.mean())
    x = radius * np.radians(lon - lon0) * math.cos(math.radians(lat0))
    y = radius * np.radians(lat - lat0)
    z = elevation - elevation[0]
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
        left.append((x[i] + nx * half, y[i] + ny * half, z[i]))
        right.append((x[i] - nx * half, y[i] - ny * half, z[i]))

    left, right = np.asarray(left), np.asarray(right)
    vertices = []
    for lpt, rpt in zip(left, right):
        vertices.extend((lpt, rpt, lpt - (0, 0, ROAD_THICKNESS_M), rpt - (0, 0, ROAD_THICKNESS_M)))
    faces = []
    for i in range(len(coords) - 1):
        a, b = 4 * i, 4 * (i + 1)
        faces.extend(((a,b,b+1,a+1), (a+2,a+3,b+3,b+2),
                      (a,a+2,b+2,b), (a+1,b+1,b+3,a+3)))
    end = 4 * (len(coords) - 1)
    faces.extend(((0,1,3,2), (end,end+2,end+3,end+1)))
    mesh = trimesh.Trimesh(vertices=np.asarray(vertices), faces=np.asarray(faces), process=True)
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
        "elevation_source": "published GPX trackpoint elevations",
        "status": "candidate road slab; terrain and roadside assets not included",
    })
    glb = OUT / "ahun_road_blockout.glb"
    scene = trimesh.Scene(mesh)
    scene.metadata.update(mesh.metadata)
    scene.export(glb)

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
        ax.fill(px, py, color="#45494d", label="6.5 m road slab")
        ax.plot(x[a:b+1], y[a:b+1], color="#c84b45", linewidth=1)
        ax.set_aspect("equal", adjustable="datalim")
        ax.set_title("AHUN — ROAD WIDTH DETAIL\n1.3 km sample · width at model scale")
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
        "centerline_points": len(coords), "mesh_vertices": len(mesh.vertices),
        "mesh_faces": len(mesh.faces), "mesh_watertight": bool(mesh.is_watertight),
        "mesh_volume_m3": round(float(mesh.volume), 2),
        "road_width_m": ROAD_WIDTH_M, "road_thickness_m": ROAD_THICKNESS_M,
        "horizontal_length_m": round(float(distance[-1]), 1),
        "elevation_start_m": float(elevation[0]), "elevation_finish_m": float(elevation[-1]),
        "elevation_gain_m": round(float(elevation[-1]-elevation[0]), 1),
        "status": "road ribbon only; no terrain, shoulders, barriers or collision tuning",
    }
    (OUT / "mesh_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
