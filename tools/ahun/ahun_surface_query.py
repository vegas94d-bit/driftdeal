#!/usr/bin/env python3
"""Deterministic point queries against an exported Ahun triangle surface."""
from __future__ import annotations

from pathlib import Path
import numpy as np


class TriangleSurface:
    def __init__(self, package_path: str | Path):
        data = np.load(package_path)
        self.triangles = np.asarray(data["triangles"], dtype=np.float64)
        self.normals = np.asarray(data["normals"], dtype=np.float64)
        self.cell_keys = np.asarray(data["grid_cell_keys"], dtype=np.int32)
        self.cell_offsets = np.asarray(data["grid_cell_offsets"], dtype=np.int64)
        self.triangle_indices = np.asarray(data["grid_triangle_indices"], dtype=np.int32)
        self.cell_size_m = 8.0
        if self.triangles.ndim != 3 or self.triangles.shape[1:] != (3, 3):
            raise ValueError("triangles must have shape (N, 3, 3)")
        if self.normals.shape != (len(self.triangles), 3):
            raise ValueError("normals must have shape (N, 3)")
        if self.cell_keys.ndim != 2 or self.cell_keys.shape[1:] != (2,):
            raise ValueError("grid_cell_keys must have shape (M, 2)")
        if self.cell_offsets.shape != (len(self.cell_keys) + 1,):
            raise ValueError("grid_cell_offsets length must be M + 1")
        if self.cell_offsets[0] != 0 or self.cell_offsets[-1] != len(self.triangle_indices):
            raise ValueError("grid offsets do not cover the triangle index array")
        if np.any(np.diff(self.cell_offsets) < 0):
            raise ValueError("grid offsets must be monotonic")
        if not np.isfinite(self.triangles).all() or not np.isfinite(self.normals).all():
            raise ValueError("surface package contains non-finite values")

    def _cell_candidates(self, ix: int, iy: int) -> np.ndarray:
        key = np.asarray([ix, iy], dtype=np.int32)
        pos = int(np.searchsorted(self.cell_keys.view([("x", np.int32), ("y", np.int32)]),
                                  key.view([("x", np.int32), ("y", np.int32)])[0]))
        if pos >= len(self.cell_keys) or not np.array_equal(self.cell_keys[pos], key):
            return np.empty(0, dtype=np.int32)
        return self.triangle_indices[self.cell_offsets[pos]:self.cell_offsets[pos + 1]]

    @staticmethod
    def _barycentric_xy(point: np.ndarray, triangle: np.ndarray):
        a, b, c = triangle[:, :2]
        v0, v1, v2 = b - a, c - a, point - a
        denominator = v0[0] * v1[1] - v1[0] * v0[1]
        if abs(float(denominator)) < 1e-10:
            return None
        v = (v2[0] * v1[1] - v1[0] * v2[1]) / denominator
        w = (v0[0] * v2[1] - v2[0] * v0[1]) / denominator
        u = 1.0 - v - w
        weights = np.asarray([u, v, w], dtype=float)
        if np.min(weights) < -1e-8:
            return None
        return weights

    def sample(self, x: float, y: float):
        """Return the highest containing road surface at local XY, else None."""
        if not np.isfinite([x, y]).all():
            raise ValueError("query coordinates must be finite")
        ix, iy = int(np.floor(x / self.cell_size_m)), int(np.floor(y / self.cell_size_m))
        candidates = self._cell_candidates(ix, iy)
        best = None
        for triangle_id in candidates:
            triangle_id = int(triangle_id)
            triangle = self.triangles[triangle_id]
            weights = self._barycentric_xy(np.asarray([x, y]), triangle)
            if weights is None:
                continue
            height = float(np.dot(weights, triangle[:, 2]))
            if best is None or height > best["height_m"]:
                normal = self.normals[triangle_id]
                normal_length = float(np.linalg.norm(normal))
                if normal_length < 1e-10:
                    continue
                best = {
                    "height_m": height,
                    "normal_xyz": (normal / normal_length).tolist(),
                    "material_id": "asphalt_dry",
                    "inside_road": True,
                    "triangle_id": triangle_id,
                }
        return best
