#!/usr/bin/env python3
"""Validate the structure and mesh integrity of a supplied Ahun v2 ZIP package.

This is an intake gate, not a terrain-intersection, survey-accuracy, or gameplay test.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
import zipfile
from typing import Any

import trimesh

REQUIRED_FILES = (
    "ahun_environment_v2.glb",
    "ahun_road_v2.glb",
    "ahun_shoulder_v2.glb",
    "ahun_terrain_v2.glb",
    "centerline_v2.geojson",
)
EXPECTED_ENVIRONMENT_LAYERS = (
    "terrain_dtm30_blockout",
    "candidate_road_ribbon",
    "separate_graded_shoulder_slabs",
    "procedural_forest_art_assumptions",
    "procedural_rock_scatter_art_assumptions",
    "distant_rock_slope_art_assumptions",
)


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _load_scene(data: bytes, name: str) -> trimesh.Scene:
    try:
        loaded = trimesh.load(io.BytesIO(data), file_type="glb", force="scene", process=False)
    except Exception as exc:
        raise ValueError(f"{name} is not a readable GLB: {exc}") from exc
    if isinstance(loaded, trimesh.Trimesh):
        scene = trimesh.Scene(loaded)
    elif isinstance(loaded, trimesh.Scene):
        scene = loaded
    else:
        raise ValueError(f"{name} did not load as a mesh or scene")
    if not scene.geometry:
        raise ValueError(f"{name} contains no geometry")
    return scene


def _mesh_summary(scene: trimesh.Scene) -> dict[str, Any]:
    meshes = [g for g in scene.geometry.values() if isinstance(g, trimesh.Trimesh)]
    return {
        "geometry_count": len(scene.geometry),
        "mesh_count": len(meshes),
        "vertex_count": int(sum(len(m.vertices) for m in meshes)),
        "face_count": int(sum(len(m.faces) for m in meshes)),
        "watertight_mesh_count": int(sum(bool(m.is_watertight) for m in meshes)),
        "geometry_names": sorted(str(name) for name in scene.geometry.keys()),
    }


def validate_package(path: str | Path) -> dict[str, Any]:
    source = Path(path)
    if not source.is_file():
        raise FileNotFoundError(f"Package does not exist: {source}")
    if not zipfile.is_zipfile(source):
        raise ValueError("Input is not a ZIP archive")

    with zipfile.ZipFile(source) as archive:
        entries = [n for n in archive.namelist() if not n.endswith("/")]
        by_basename: dict[str, list[str]] = {}
        for entry in entries:
            by_basename.setdefault(Path(entry).name, []).append(entry)
        missing = [name for name in REQUIRED_FILES if name not in by_basename]
        if missing:
            raise ValueError(f"Package is missing required files: {', '.join(missing)}")
        duplicates = [name for name, paths in by_basename.items() if name in REQUIRED_FILES and len(paths) != 1]
        if duplicates:
            raise ValueError(f"Required filenames are ambiguous in archive: {', '.join(duplicates)}")

        payloads = {name: archive.read(by_basename[name][0]) for name in REQUIRED_FILES}

    scenes = {
        name: _load_scene(payloads[name], name)
        for name in REQUIRED_FILES if name.endswith(".glb")
    }
    road = scenes["ahun_road_v2.glb"]
    shoulder = scenes["ahun_shoulder_v2.glb"]
    environment = scenes["ahun_environment_v2.glb"]
    centerline = json.loads(payloads["centerline_v2.geojson"].decode("utf-8"))

    if not isinstance(centerline, dict) or centerline.get("type") != "FeatureCollection":
        raise ValueError("centerline_v2.geojson must be a GeoJSON FeatureCollection")
    features = centerline.get("features")
    if not isinstance(features, list) or not features:
        raise ValueError("centerline GeoJSON contains no features")
    line_features = [
        f for f in features
        if isinstance(f, dict)
        and isinstance(f.get("geometry"), dict)
        and f["geometry"].get("type") in ("LineString", "MultiLineString")
    ]
    if not line_features:
        raise ValueError("centerline GeoJSON contains no LineString or MultiLineString feature")
    coordinate_count = 0
    for feature in line_features:
        geom = feature["geometry"]
        coords = geom.get("coordinates", [])
        if geom["type"] == "LineString":
            coordinate_count += len(coords)
            if len(coords) < 2:
                raise ValueError("A centerline LineString has fewer than two coordinates")
        else:
            if not coords or any(len(line) < 2 for line in coords):
                raise ValueError("A centerline MultiLineString contains an empty/short part")
            coordinate_count += sum(len(line) for line in coords)
    if coordinate_count < 2:
        raise ValueError("Centerline has insufficient coordinates")

    road_meshes = [m for m in road.geometry.values() if isinstance(m, trimesh.Trimesh)]
    shoulder_meshes = [m for m in shoulder.geometry.values() if isinstance(m, trimesh.Trimesh)]
    if not road_meshes or not all(m.is_watertight for m in road_meshes):
        raise ValueError("Road GLB must contain only watertight triangle meshes")
    if not shoulder_meshes or not all(m.is_watertight for m in shoulder_meshes):
        raise ValueError("Shoulder GLB must contain only watertight triangle meshes")

    env_names = set(str(n) for n in environment.geometry.keys())
    missing_layers = [name for name in EXPECTED_ENVIRONMENT_LAYERS if name not in env_names]
    if missing_layers:
        raise ValueError(f"Environment GLB is missing expected named layers: {', '.join(missing_layers)}")

    return {
        "status": "accepted_for_structural_review",
        "package": source.name,
        "archive_file_count": len(entries),
        "assets": {
            name: {
                "archive_path": by_basename[name][0],
                "size_bytes": len(payloads[name]),
                "sha256": _sha256(payloads[name]),
                **(_mesh_summary(scenes[name]) if name in scenes else {}),
            }
            for name in REQUIRED_FILES
        },
        "centerline": {
            "feature_count": len(features),
            "line_feature_count": len(line_features),
            "coordinate_count": coordinate_count,
        },
        "checks": {
            "required_assets_present": True,
            "all_glbs_parse": True,
            "road_meshes_watertight": True,
            "shoulder_meshes_watertight": True,
            "environment_layers_present": True,
            "centerline_geojson_valid_for_intake": True,
        },
        "limitations": [
            "Does not test triangle-triangle intersections or road/terrain clearance.",
            "Does not verify source GPX, survey accuracy, vertical datum, or coordinate-frame metadata.",
            "Does not validate engine import, materials, collision behavior, or gameplay suitability.",
            "Watertightness is a mesh-topology check, not proof of geometric correctness.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path, help="User-supplied Ahun v2 ZIP archive")
    parser.add_argument("--report", type=Path, help="Optional JSON report output path")
    args = parser.parse_args()
    report = validate_package(args.package)
    rendered = json.dumps(report, indent=2, ensure_ascii=False)
    print(rendered)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(rendered + "\n", encoding="utf-8")
        print(f"\nValidation report: {args.report}")


if __name__ == "__main__":
    main()
