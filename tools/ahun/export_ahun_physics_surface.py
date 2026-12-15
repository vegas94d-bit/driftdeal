#!/usr/bin/env python3
"""Export a lightweight deterministic physics surface from the Ahun road GLB.

The render mesh remains untouched. Only upward-facing road-top triangles are
exported, with a uniform-grid broad-phase index for runtime point queries.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations/ahun/generated"
SOURCE = OUT / "ahun_road_blockout.glb"
TRIANGLES_FILE = OUT / "ahun_physics_surface.npz"
REPORT_FILE = OUT / "ahun_physics_surface_report.json"
GRID_CELL_M = 8.0
UPWARD_NORMAL_Z_MIN = 0.5
DEFAULT_MATERIAL_ID = "asphalt_dry"


def load_scene_meshes(path: Path) -> list[trimesh.Trimesh]:
    loaded = trimesh.load(path, force="scene", process=False)
    if isinstance(loaded, trimesh.Trimesh):
        return [loaded]
    meshes = []
    for node_name in loaded.graph.nodes_geometry:
        transform, geometry_name = loaded.graph.get(node_name)
        geometry = loaded.geometry[geometry_name]
        if not isinstance(geometry, trimesh.Trimesh):
            continue
        mesh = geometry.copy()
        mesh.apply_transform(transform)
        meshes.append(mesh)
    if not meshes:
        raise ValueError("Road GLB contains no triangle meshes")
    return meshes


def extract_top_triangles(meshes: list[trimesh.Trimesh]) -> tuple[np.ndarray, np.ndarray]:
    triangle_parts = []
    normal_parts = []
    for mesh in meshes:
        if len(mesh.faces) == 0:
            continue
        face_normals = mesh.face_normals
        keep = face_normals[:, 2] >= UPWARD_NORMAL_Z_MIN
        if not np.any(keep):
            continue
        triangles = mesh.vertices[mesh.faces[keep]].astype(np.float64)
        normals = face_normals[keep].astype(np.float64)
        areas2 = np.linalg.norm(
            np.cross(triangles[:, 1] - triangles[:, 0],
                     triangles[:, 2] - triangles[:, 0]), axis=1
        )
        valid = np.isfinite(triangles).all(axis=(1, 2)) & (areas2 > 1e-10)
        if np.any(valid):
            triangle_parts.append(triangles[valid])
            normal_parts.append(normals[valid])
    if not triangle_parts:
        raise ValueError("No valid upward-facing road surface triangles found")
    triangles = np.concatenate(triangle_parts, axis=0)
    normals = np.concatenate(normal_parts, axis=0)
    if not np.isfinite(triangles).all() or not np.isfinite(normals).all():
        raise ValueError("Physics surface contains non-finite geometry")
    return triangles, normals


def build_uniform_grid(triangles: np.ndarray, cell_size_m: float = GRID_CELL_M):
    if not np.isfinite(cell_size_m) or cell_size_m <= 0:
        raise ValueError("Grid cell size must be finite and positive")
    cells: dict[tuple[int, int], list[int]] = {}
    for triangle_id, triangle in enumerate(triangles):
        lo = np.floor(triangle[:, :2].min(axis=0) / cell_size_m).astype(int)
        hi = np.floor(triangle[:, :2].max(axis=0) / cell_size_m).astype(int)
        for ix in range(int(lo[0]), int(hi[0]) + 1):
            for iy in range(int(lo[1]), int(hi[1]) + 1):
                cells.setdefault((ix, iy), []).append(triangle_id)
    keys = sorted(cells)
    cell_keys = np.asarray(keys, dtype=np.int32).reshape((-1, 2))
    offsets = [0]
    indices = []
    for key in keys:
        indices.extend(cells[key])
        offsets.append(len(indices))
    return (
        cell_keys,
        np.asarray(offsets, dtype=np.int64),
        np.asarray(indices, dtype=np.int32),
    )


def export_surface(source: Path = SOURCE, out_dir: Path = OUT):
    if not source.exists():
        raise FileNotFoundError(source)
    out_dir.mkdir(parents=True, exist_ok=True)
    meshes = load_scene_meshes(source)
    triangles, normals = extract_top_triangles(meshes)
    cell_keys, cell_offsets, triangle_indices = build_uniform_grid(triangles)
    bounds = np.stack((triangles.reshape(-1, 3).min(axis=0),
                       triangles.reshape(-1, 3).max(axis=0)))
    np.savez_compressed(
        out_dir / TRIANGLES_FILE.name,
        triangles=triangles.astype(np.float32),
        normals=normals.astype(np.float32),
        grid_cell_keys=cell_keys,
        grid_cell_offsets=cell_offsets,
        grid_triangle_indices=triangle_indices,\n        grid_cell_size_m=np.asarray(GRID_CELL_M, dtype=np.float32),
    )
    report = {
        "status": "candidate_physics_surface_export",
        "source_mesh": source.name,
        "triangle_count": int(len(triangles)),
        "grid_cell_size_m": GRID_CELL_M,
        "grid_cell_count": int(len(cell_keys)),
        "grid_triangle_reference_count": int(len(triangle_indices)),
        "bounds_local_m": bounds.tolist(),
        "coordinate_frame": "EPSG:32637, shared terrain local origin",
        "default_material_id": DEFAULT_MATERIAL_ID,
        "material_status": "provisional_blockout_assignment",
        "query_contract": {
            "input": "local XY in metres",
            "broad_phase": "floor(XY / grid_cell_size_m), binary search grid_cell_keys",
            "candidate_range": "grid_cell_offsets[cell]:grid_cell_offsets[cell+1]",
            "narrow_phase": "project candidate triangles to XY and perform barycentric containment",
            "outputs": ["height_m", "normal_xyz", "material_id", "inside_road"],
        },
        "limitations": [
            "This is a candidate surface exported from the current road blockout, not an accepted final track collision mesh.",
            "Upward-facing triangles are selected by normal; no runtime sampler is included yet.",
            "Material assignment is provisional and uniform across the road.",
            "Road clearance and terrain grading remain separate validation gates.",
        ],
    }
    (out_dir / REPORT_FILE.name).write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return report


if __name__ == "__main__":
    export_surface()
