#!/usr/bin/env python3
"""Engine-neutral procedural road surface mesh with a parametric cross-section.

Input centerline coordinates are local metric XYZ. Width and banking may be
constants or one value per station. The mesh is a closed slab; visual roughness
is deliberately optional and defaults to zero so gameplay collision can use a
stable surface.
"""
from __future__ import annotations

import math
import numpy as np
import trimesh


def _station_values(value, count: int, name: str) -> np.ndarray:
    values = np.asarray(value, dtype=float)
    if values.ndim == 0:
        values = np.full(count, float(values))
    if values.shape != (count,) or not np.isfinite(values).all():
        raise ValueError(f"{name} must be a finite scalar or one value per centerline point")
    return values



def resample_centerline(centerline, max_segment_length_m: float = 12.0) -> np.ndarray:
    """Subdivide long plan-view segments while preserving the source polyline."""
    path = np.asarray(centerline, dtype=float)
    if path.ndim != 2 or path.shape[1] != 3 or len(path) < 2:
        raise ValueError("centerline must be an Nx3 array with at least two stations")
    if not np.isfinite(path).all():
        raise ValueError("centerline contains non-finite coordinates")
    if not np.isfinite(max_segment_length_m) or max_segment_length_m <= 0:
        raise ValueError("max_segment_length_m must be finite and positive")
    lengths = np.linalg.norm(np.diff(path[:, :2], axis=0), axis=1)
    if np.any(lengths < 1e-7):
        bad = int(np.flatnonzero(lengths < 1e-7)[0])
        raise ValueError(f"duplicate consecutive centerline stations at segment {bad}")
    pieces = [path[0]]
    for start, end, length in zip(path[:-1], path[1:], lengths):
        divisions = max(1, int(math.ceil(float(length) / max_segment_length_m)))
        for step in range(1, divisions + 1):
            pieces.append(start + (end - start) * (step / divisions))
    return np.asarray(pieces, dtype=float)


def _segments_intersect_2d(a, b, c, d, eps=1e-9) -> bool:
    """Return True for a proper 2D segment crossing or non-adjacent touch."""
    def orient(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])

    def on_segment(p, q, r):
        return (min(p[0], r[0]) - eps <= q[0] <= max(p[0], r[0]) + eps and
                min(p[1], r[1]) - eps <= q[1] <= max(p[1], r[1]) + eps)

    o1, o2 = orient(a, b, c), orient(a, b, d)
    o3, o4 = orient(c, d, a), orient(c, d, b)
    if ((o1 > eps and o2 < -eps) or (o1 < -eps and o2 > eps)) and (
        (o3 > eps and o4 < -eps) or (o3 < -eps and o4 > eps)
    ):
        return True
    return ((abs(o1) <= eps and on_segment(a, c, b)) or
            (abs(o2) <= eps and on_segment(a, d, b)) or
            (abs(o3) <= eps and on_segment(c, a, d)) or
            (abs(o4) <= eps and on_segment(c, b, d)))


def _first_self_intersection(points: np.ndarray, closed: bool = False):
    """Return the first non-adjacent crossing using an X-axis sweep.

    Bounding boxes reject distant segment pairs before the exact orientation
    test. Candidate pairs are sorted by original indices to preserve the
    deterministic first-crossing result of the former nested-loop check.
    """
    segment_count = len(points) if closed else len(points) - 1
    if segment_count < 2:
        return None
    starts = points
    ends = np.roll(points, -1, axis=0) if closed else points[1:]
    min_x = np.minimum(starts[:segment_count, 0], ends[:segment_count, 0])
    max_x = np.maximum(starts[:segment_count, 0], ends[:segment_count, 0])
    min_y = np.minimum(starts[:segment_count, 1], ends[:segment_count, 1])
    max_y = np.maximum(starts[:segment_count, 1], ends[:segment_count, 1])

    order = sorted(range(segment_count), key=lambda idx: (min_x[idx], idx))
    active: list[int] = []
    candidates = []
    for current in order:
        low_x = min_x[current] - 1e-9
        active = [idx for idx in active if max_x[idx] >= low_x]
        for other in active:
            if max_y[other] < min_y[current] - 1e-9 or max_y[current] < min_y[other] - 1e-9:
                continue
            i, j = (other, current) if other < current else (current, other)
            if j == i + 1 or (closed and i == 0 and j == segment_count - 1):
                continue
            candidates.append((i, j))
        active.append(current)

    for i, j in sorted(candidates):
        a, b = points[i], points[(i + 1) % len(points)]
        c, d = points[j], points[(j + 1) % len(points)]
        if _segments_intersect_2d(a, b, c, d):
            return i, j
    return None

def build_roadside_shoulder_meshes(
    centerline,
    road_width_m: float = 6.5,
    shoulder_width_m: float = 1.25,
    outer_drop_m: float = 0.12,
    thickness_m: float = 0.12,
    outer_elevation_sampler=None,
) -> dict[str, trimesh.Trimesh | None]:
    """Build independent shoulder strips, omitting only local folded sections.

    The route may bring opposite sides of a shoulder close together at tight
    hairpins. Instead of rejecting the entire side, split the strip around
    crossing stations and keep the watertight, non-overlapping sections.
    """
    path = np.asarray(centerline, dtype=float)
    values = np.asarray([road_width_m, shoulder_width_m, outer_drop_m, thickness_m], dtype=float)
    if not np.isfinite(values).all() or np.any(values <= 0):
        raise ValueError("road and shoulder dimensions must be finite and positive")
    if path.ndim != 2 or path.shape[1] != 3 or len(path) < 2 or not np.isfinite(path).all():
        raise ValueError("centerline must be a finite Nx3 array with at least two stations")

    result = {}
    candidates = []
    width = float(shoulder_width_m)
    while width >= max(0.30, outer_drop_m / math.tan(math.radians(25.0))):
        candidates.append(round(width, 4))
        width -= 0.15
    if not candidates or candidates[-1] > 0.30:
        candidates.append(0.30)

    for side, sign in (("left", 1.0), ("right", -1.0)):
        last_error = None
        selected_mesh = None
        selected_width = None
        selected_excluded: set[int] = set()

        for effective_width in candidates:
            excluded: set[int] = set()

            def build_chunk(chunk: np.ndarray, source_indices: np.ndarray, depth: int = 0):
                count = len(chunk)
                if count < 2 or depth > 16:
                    excluded.update(int(v) for v in source_indices)
                    return []
                tangents = np.empty((count, 2), dtype=float)
                for i in range(count):
                    delta = chunk[1, :2] - chunk[0, :2] if i == 0 else (
                        chunk[-1, :2] - chunk[-2, :2] if i == count - 1 else
                        chunk[i + 1, :2] - chunk[i - 1, :2]
                    )
                    length = float(np.linalg.norm(delta))
                    if length < 1e-7:
                        excluded.add(int(source_indices[i]))
                        return []
                    tangents[i] = delta / length
                laterals = np.column_stack((-tangents[:, 1], tangents[:, 0]))
                inner_xy = chunk[:, :2] + laterals * (sign * road_width_m * 0.5)
                outer_xy = chunk[:, :2] + laterals * (
                    sign * (road_width_m * 0.5 + effective_width)
                )
                inner_z = chunk[:, 2].copy()
                if outer_elevation_sampler is None:
                    outer_z = inner_z - outer_drop_m
                    terrain_conformed = False
                else:
                    outer_z = np.asarray(outer_elevation_sampler(outer_xy), dtype=float)
                    if outer_z.shape != (count,) or not np.isfinite(outer_z).all():
                        raise ValueError(
                            f"{side} outer_elevation_sampler must return {count} finite elevations"
                        )
                    terrain_conformed = True
                crossfall = sign * (outer_z - inner_z) / effective_width
                banks = np.arctan(crossfall)
                if np.any(np.abs(banks) > math.radians(25.0)):
                    station = int(np.argmax(np.abs(banks)))
                    angle = math.degrees(float(banks[station]))
                    raise ValueError(
                        f"{side} shoulder terrain crossfall exceeds 25 degrees at "
                        f"station {int(source_indices[station])} ({angle:.2f} deg); "
                        "needs a cut/fill transition"
                    )
                shoulder_path = np.column_stack((
                    (inner_xy + outer_xy) * 0.5,
                    (inner_z + outer_z) * 0.5,
                ))
                try:
                    mesh = build_road_surface_mesh(
                        shoulder_path,
                        width_m=effective_width,
                        bank_rad=banks,
                        crown_m=0.0,
                        thickness_m=thickness_m,
                        roughness_m=0.0,
                        cross_samples=3,
                    )
                    mesh.metadata.update({
                        "geometry_role": "separate_graded_roadside_shoulder",
                        "shoulder_side": side,
                        "road_width_m": float(road_width_m),
                        "requested_shoulder_width_m": float(shoulder_width_m),
                        "shoulder_width_m": float(effective_width),
                        "outer_drop_m": float(np.max(np.abs(outer_z - inner_z))),
                        "terrain_conformed": terrain_conformed,
                        "maximum_crossfall_deg": float(np.max(np.abs(np.rad2deg(banks)))),
                        "dimensions_status": "art_blockout_assumption",
                    })
                    return [mesh]
                except RoadFootprintIntersectionError as exc:
                    last_error = exc
                    def segment_station(segment: int) -> int:
                        if segment < count - 1:
                            return segment
                        if segment == count - 1:
                            return count - 1
                        if segment < 2 * count - 1:
                            return 2 * count - 2 - segment
                        return 0
                    conflict_stations = (
                        segment_station(exc.segment_a),
                        segment_station(exc.segment_b),
                    )
                    keep = np.ones(count, dtype=bool)
                    for station in conflict_stations:
                        lo = max(0, station - 2)
                        hi = min(count, station + 3)
                        keep[lo:hi] = False
                        excluded.update(int(v) for v in source_indices[lo:hi])
                    kept = np.flatnonzero(keep)
                    if len(kept) < 2:
                        excluded.update(int(v) for v in source_indices)
                        return []
                    runs = np.split(kept, np.where(np.diff(kept) != 1)[0] + 1)
                    pieces = []
                    for run in runs:
                        if len(run) >= 2:
                            pieces.extend(build_chunk(chunk[run], source_indices[run], depth + 1))
                    return pieces

            pieces = build_chunk(path, np.arange(len(path), dtype=int))
            if pieces:
                selected_mesh = pieces[0] if len(pieces) == 1 else trimesh.util.concatenate(pieces)
                selected_width = effective_width
                selected_excluded = excluded
                break

        if selected_mesh is not None:
            ranges = []
            for value in sorted(selected_excluded):
                if not ranges or value > ranges[-1][1] + 1:
                    ranges.append([value, value])
                else:
                    ranges[-1][1] = value
            selected_mesh.metadata.update({
                "geometry_role": "separate_graded_roadside_shoulder",
                "shoulder_side": side,
                "road_width_m": float(road_width_m),
                "requested_shoulder_width_m": float(shoulder_width_m),
                "shoulder_width_m": float(selected_width),
                "outer_drop_m": max(float(piece.metadata.get("outer_drop_m", 0.0)) for piece in pieces),
                "terrain_conformed": all(bool(piece.metadata.get("terrain_conformed", False)) for piece in pieces),
                "maximum_crossfall_deg": max(float(piece.metadata.get("maximum_crossfall_deg", 0.0)) for piece in pieces),
                "dimensions_status": "art_blockout_assumption",
                "omitted_station_count": len(selected_excluded),
                "omitted_station_ranges": ranges,
                "mesh_piece_count": len(pieces),
                "width_adapted_for_clearance": bool(selected_width < shoulder_width_m),
            })
            result[side] = selected_mesh
        else:
            result[side] = None
    return result

class RoadFootprintIntersectionError(ValueError):
    """Raised when the closed plan-view road/shoulder footprint folds over itself."""

    def __init__(self, segment_a: int, segment_b: int):
        self.segment_a = int(segment_a)
        self.segment_b = int(segment_b)
        super().__init__(
            f"road footprint self-intersects between boundary segments "
            f"{self.segment_a} and {self.segment_b}; increase centerline radius, "
            "add stations, or reduce road width"
        )


def build_road_surface_mesh(
    centerline,
    width_m=6.5,
    thickness_m=0.16,
    bank_rad=0.0,
    crown_m=0.025,
    roughness_m=0.0,
    cross_samples=5,
    seed=20261215,
) -> trimesh.Trimesh:
    """Build a watertight road slab with variable width, bank and crown.

    bank_rad rotates the crossfall about the route tangent (positive raises
    the left edge). crown_m raises the center relative to both edges. A small
    deterministic roughness term may be enabled for render-only geometry.
    """
    path = np.asarray(centerline, dtype=float)
    if path.ndim != 2 or path.shape[1] != 3 or len(path) < 2:
        raise ValueError("centerline must be an Nx3 array with at least two stations")
    if not np.isfinite(path).all():
        raise ValueError("centerline contains non-finite coordinates")
    dimensions = np.asarray([thickness_m, crown_m, roughness_m], dtype=float)
    if not np.isfinite(dimensions).all():
        raise ValueError("thickness, crown and roughness must be finite")
    if thickness_m <= 0 or crown_m < 0 or roughness_m < 0:
        raise ValueError("thickness must be positive; crown and roughness cannot be negative")
    if not isinstance(cross_samples, (int, np.integer)) or cross_samples < 3 or cross_samples % 2 == 0:
        raise ValueError("cross_samples must be an odd integer >= 3")

    count = len(path)
    segment_lengths = np.linalg.norm(np.diff(path[:, :2], axis=0), axis=1)
    if np.any(segment_lengths < 1e-7):
        bad_segment = int(np.flatnonzero(segment_lengths < 1e-7)[0])
        raise ValueError(f"duplicate consecutive centerline stations at segment {bad_segment}")
    widths = _station_values(width_m, count, "width_m")
    banks = _station_values(bank_rad, count, "bank_rad")
    if np.any(widths <= 0) or np.any(widths > 40):
        raise ValueError("road widths must be in (0, 40] metres")
    if np.any(np.abs(banks) > math.radians(25)):
        raise ValueError("bank angle exceeds the supported +/-25 degree range")

    tangents = np.empty((count, 2), dtype=float)
    for i in range(count):
        delta = path[1, :2] - path[0, :2] if i == 0 else (
            path[-1, :2] - path[-2, :2] if i == count - 1 else
            path[i + 1, :2] - path[i - 1, :2]
        )
        length = float(np.linalg.norm(delta))
        if length < 1e-7:
            raise ValueError(f"degenerate centerline tangent at station {i}")
        tangents[i] = delta / length

    laterals = np.column_stack((-tangents[:, 1], tangents[:, 0]))
    # Tight hairpins can fold the inside offset through itself even when
    # the centerline is valid. Catch this before emitting invalid triangles.
    left_edge = path[:, :2] + laterals * (widths[:, None] * 0.5)
    right_edge = path[:, :2] - laterals * (widths[:, None] * 0.5)
    # Test the complete plan-view footprint, not just each offset edge:
    # a tight U-turn can make the two sides overlap while neither side alone
    # has a self-crossing.
    footprint = np.vstack((left_edge, right_edge[::-1]))
    crossing = _first_self_intersection(footprint, closed=True)
    if crossing is not None:
        i, j = crossing
        raise RoadFootprintIntersectionError(i, j)

    lateral_t = np.linspace(-0.5, 0.5, cross_samples)
    rng = np.random.default_rng(seed)
    top = np.empty((count, cross_samples, 3), dtype=float)
    for i in range(count):
        for j, t in enumerate(lateral_t):
            offset = t * widths[i]
            bank_height = math.tan(banks[i]) * offset
            crown_height = crown_m * (1.0 - (2.0 * t) ** 2)
            micro = float(rng.uniform(-roughness_m, roughness_m)) if roughness_m else 0.0
            top[i, j, :2] = path[i, :2] + laterals[i] * offset
            top[i, j, 2] = path[i, 2] + bank_height + crown_height + micro

    vertices = np.vstack((top.reshape(-1, 3),
                          (top - np.array([0.0, 0.0, thickness_m])).reshape(-1, 3)))
    layer = count * cross_samples
    faces = []

    def add_quad(a, b, c, d):
        # Trimesh consumes triangles; split each cross-section quad explicitly.
        faces.append((a, b, c))
        faces.append((a, c, d))

    # Top and bottom strips.
    for i in range(count - 1):
        for j in range(cross_samples - 1):
            a = i * cross_samples + j
            b = (i + 1) * cross_samples + j
            add_quad(a, b, b + 1, a + 1)
            add_quad(layer + a + 1, layer + b + 1, layer + b, layer + a)

    # Outer side walls along both road edges.
    for i in range(count - 1):
        for j in (0, cross_samples - 1):
            a = i * cross_samples + j
            b = (i + 1) * cross_samples + j
            if j == 0:
                add_quad(a, layer + a, layer + b, b)
            else:
                add_quad(a, b, layer + b, layer + a)

    # End caps.
    for j in range(cross_samples - 1):
        a, b = j, j + 1
        add_quad(a, b, layer + b, layer + a)
        a = (count - 1) * cross_samples + j
        b = a + 1
        add_quad(a, layer + a, layer + b, b)

    mesh = trimesh.Trimesh(vertices=vertices, faces=np.asarray(faces), process=True)
    if mesh.volume < 0:
        mesh.invert()
    if not mesh.is_watertight:
        raise ValueError("generated road surface is not watertight")
    triangles = mesh.vertices[mesh.faces]
    twice_area = np.linalg.norm(
        np.cross(triangles[:, 1] - triangles[:, 0],
                 triangles[:, 2] - triangles[:, 0]), axis=1
    )
    triangle_areas = twice_area * 0.5
    if not np.isfinite(triangle_areas).all() or np.any(triangle_areas <= 1e-10):
        bad = int(np.flatnonzero(~np.isfinite(triangle_areas) | (triangle_areas <= 1e-10))[0])
        raise ValueError(f"road mesh contains a degenerate triangle at face {bad}")
    edges = np.stack((
        np.linalg.norm(triangles[:, 1] - triangles[:, 0], axis=1),
        np.linalg.norm(triangles[:, 2] - triangles[:, 1], axis=1),
        np.linalg.norm(triangles[:, 0] - triangles[:, 2], axis=1),
    ), axis=1)
    # Dimensionless quality indicator: 1 is equilateral; larger is skinnier.
    quality = edges.max(axis=1) ** 2 / (4.0 * np.sqrt(3.0) * triangle_areas)
    if not np.isfinite(quality).all():
        raise ValueError("road mesh triangle quality contains non-finite values")
    mesh.metadata.update({
        "minimum_triangle_area_m2": float(triangle_areas.min()),
        "maximum_triangle_aspect_indicator": float(quality.max()),
    })
    mesh.metadata.update({
        "geometry_role": "procedural_road_surface",
        "cross_samples": cross_samples,
        "crown_m": float(crown_m),
        "thickness_m": float(thickness_m),
        "banking_profile_rad": banks.tolist(),
        "width_profile_m": widths.tolist(),
        "roughness_m": float(roughness_m),
    })
    return mesh
