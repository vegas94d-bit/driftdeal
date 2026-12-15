#!/usr/bin/env python3
"""Assemble a first engine-neutral Ahun environment blockout.

Terrain and candidate road retain their source geometry. Tree placements are
procedural art assumptions for composition review only: they are not botanical
observations, surveyed vegetation, or claims about actual forest boundaries.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
import numpy as np
import rasterio
import trimesh
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations/ahun/generated"
TERRAIN_GLB = OUT / "ahun_terrain_blockout.glb"
ROAD_GLB = OUT / "ahun_road_blockout.glb"
SHOULDER_GLB = OUT / "ahun_shoulder_blockout.glb"
RASTER = OUT / "ahun_terrain_crop.tif"
TERRAIN_REPORT = OUT / "ahun_terrain_report.json"
ROUTE = OUT / "route.geojson"
SCENE_GLB = OUT / "ahun_environment_blockout.glb"
PREVIEW = OUT / "ahun_environment_preview.png"
PREVIEW_3D = OUT / "ahun_environment_3d_preview.png"
REPORT = OUT / "ahun_environment_report.json"
SEED = 20261215
TREE_SPACING_M = 38.0
ROAD_CLEARANCE_M = 16.0
MAX_OFFSET_M = 145.0


def _tree_mesh(kind: str, height: float, seed: int) -> trimesh.Trimesh:
    """Build a layered, irregular low-poly tree instead of a primitive cone."""
    rng = np.random.default_rng(seed)
    parts = []
    trunk_h = height * (0.37 if kind == "conifer" else 0.43)
    trunk = trimesh.creation.cylinder(radius=height * 0.017, height=trunk_h, sections=7)
    trunk.apply_translation((0, 0, trunk_h / 2))
    trunk.visual.face_colors = [76, 64, 51, 255]
    parts.append(trunk)

    dark = ([39, 59, 48, 255], [48, 70, 55, 255], [58, 79, 60, 255])
    light = ([62, 82, 61, 255], [74, 91, 66, 255], [83, 99, 70, 255])

    if kind == "conifer":
        # Four irregular branch whorls. Ellipsoidal boughs create a broken,
        # layered silhouette without a single smooth cone profile.
        for tier in range(4):
            z = height * (0.38 + tier * 0.13)
            tier_reach = height * (0.235 - tier * 0.038)
            branch_count = int(rng.integers(5, 8))
            for branch in range(branch_count):
                angle = (2 * math.pi * branch / branch_count
                         + float(rng.uniform(-0.22, 0.22)) + tier * 0.31)
                reach = tier_reach * float(rng.uniform(0.78, 1.12))
                width = height * float(rng.uniform(0.055, 0.085))
                depth = height * float(rng.uniform(0.045, 0.075))
                bough = trimesh.creation.icosphere(subdivisions=1, radius=1.0)
                bough.vertices *= np.array([reach * 0.78, width, depth])
                bough.apply_transform(trimesh.transformations.rotation_matrix(angle, [0, 0, 1]))
                bough.apply_translation((math.cos(angle) * reach * 0.48,
                                         math.sin(angle) * reach * 0.48,
                                         z - height * float(rng.uniform(0.015, 0.055))))
                bough.visual.face_colors = list(rng.choice(dark))
                parts.append(bough)
            crown = trimesh.creation.icosphere(subdivisions=1, radius=1.0)
            crown.vertices *= np.array([tier_reach * 0.58, tier_reach * 0.54,
                                        height * 0.105])
            crown.apply_translation((0, 0, z + height * 0.015))
            crown.visual.face_colors = list(rng.choice(light))
            parts.append(crown)
    else:
        # Broadleaf crown: asymmetric lobes with varied size and height.
        for cluster in range(9):
            angle = float(rng.uniform(0, 2 * math.pi))
            radial = float(rng.uniform(0.0, height * 0.19))
            radius = height * float(rng.uniform(0.105, 0.17))
            lobe = trimesh.creation.icosphere(subdivisions=1, radius=1.0)
            lobe.vertices *= np.array([
                radius * float(rng.uniform(0.9, 1.35)),
                radius * float(rng.uniform(0.75, 1.15)),
                radius * float(rng.uniform(0.72, 1.18)),
            ])
            lobe.apply_translation((
                math.cos(angle) * radial,
                math.sin(angle) * radial,
                trunk_h + height * float(rng.uniform(0.19, 0.43)),
            ))
            lobe.visual.face_colors = list(rng.choice(light if cluster % 3 else dark))
            parts.append(lobe)

    return trimesh.util.concatenate(parts)


def _mesh_face_polygons(meshes: list[trimesh.Trimesh]) -> np.ndarray:
    """Return actual triangular faces for the oblique geometry preview."""
    polygons = [mesh.vertices[mesh.faces] for mesh in meshes if len(mesh.faces)]
    if not polygons:
        return np.empty((0, 3, 3), dtype=float)
    return np.concatenate(polygons, axis=0)


def _load_mesh(path: Path) -> trimesh.Trimesh:
    loaded = trimesh.load(path, force="scene")
    if isinstance(loaded, trimesh.Scene):
        meshes = []
        for node in loaded.graph.nodes_geometry:
            transform, geom_name = loaded.graph[node]
            mesh = loaded.geometry[geom_name].copy()
            mesh.apply_transform(transform)
            meshes.append(mesh)
        if not meshes:
            raise RuntimeError(f"No mesh geometry in {path}")
        return trimesh.util.concatenate(meshes)
    return loaded


def generate_tree_placements(coords: np.ndarray, seed: int = SEED) -> list[dict]:
    """Create deterministic, patchy two-sided forest composition placeholders."""
    rng = np.random.default_rng(seed)
    transformer = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
    east, north = transformer.transform(coords[:, 0], coords[:, 1])
    xy = np.column_stack((east, north))
    distances = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    placements: list[dict] = []

    def sample_route(distance: float):
        idx = int(np.clip(np.searchsorted(distances, distance), 1, len(xy) - 1))
        span = max(distances[idx] - distances[idx - 1], 1e-6)
        t = float(np.clip((distance - distances[idx - 1]) / span, 0.0, 1.0))
        center = xy[idx - 1] * (1.0 - t) + xy[idx] * t
        tangent = xy[idx] - xy[idx - 1]
        norm = float(np.linalg.norm(tangent))
        if norm < 1e-6:
            return None
        return center, np.array([-tangent[1], tangent[0]]) / norm

    patch_counter = 0
    for side_name, side_sign in (("left", 1.0), ("right", -1.0)):
        cursor = float(rng.uniform(0.0, 65.0))
        while cursor < distances[-1] - 35.0:
            patch_length = float(rng.uniform(115.0, 285.0))
            patch_id = f"{side_name}_{patch_counter:03d}"
            patch_counter += 1
            rows = 2 if rng.random() < 0.68 else 1
            for row in range(rows):
                row_distance = cursor + float(rng.uniform(-8.0, 8.0))
                spacing = float(rng.uniform(23.0, 34.0))
                while row_distance < min(cursor + patch_length, distances[-1] - 12.0):
                    sampled = sample_route(max(0.0, row_distance))
                    if sampled is not None and rng.random() > 0.12:
                        center, normal = sampled
                        offset = float(rng.uniform(22.0, 56.0) if row == 0
                                       else rng.uniform(68.0, 132.0))
                        offset = float(np.clip(offset + rng.uniform(-5.0, 5.0),
                                               ROAD_CLEARANCE_M, MAX_OFFSET_M))
                        tangent = np.array([normal[1], -normal[0]])
                        pos = center + normal * side_sign * offset + tangent * rng.uniform(-7.0, 7.0)
                        kind = "broadleaf" if rng.random() < 0.27 else "conifer"
                        height = float(rng.uniform(5.2, 9.4) if kind == "conifer"
                                       else rng.uniform(4.8, 7.2))
                        placements.append({
                            "x_utm": float(pos[0]), "y_utm": float(pos[1]),
                            "height_m": round(height, 2), "kind": kind,
                            "route_distance_m": round(float(row_distance), 1),
                            "road_offset_m": round(offset, 1), "side": side_name,
                            "row": row + 1, "patch_id": patch_id,
                            "evidence_class": "art_assumption",
                        })
                    row_distance += spacing * float(rng.uniform(0.82, 1.18))
            cursor += patch_length + float(rng.uniform(48.0, 118.0))
    return placements

def generate_rock_placements(coords: np.ndarray, seed: int = SEED) -> list[dict]:
    """Create sparse rock-dressing placeholders, not geological observations."""
    rng = np.random.default_rng(seed + 901)
    transformer = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
    east, north = transformer.transform(coords[:, 0], coords[:, 1])
    xy = np.column_stack((east, north))
    distances = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    result = []
    for side, sign in (("left", 1.0), ("right", -1.0)):
        cursor = float(rng.uniform(35.0, 110.0))
        patch = 0
        while cursor < distances[-1] - 80.0:
            length = float(rng.uniform(45.0, 105.0))
            patch_id = f"rock_{side}_{patch:03d}"
            for _ in range(int(rng.integers(1, 4))):
                along = float(np.clip(cursor + rng.uniform(0.0, length), 0, distances[-1]))
                idx = int(np.clip(np.searchsorted(distances, along), 1, len(xy)-1))
                span = max(distances[idx] - distances[idx-1], 1e-6)
                t = float(np.clip((along-distances[idx-1])/span, 0, 1))
                center = xy[idx-1]*(1-t) + xy[idx]*t
                tangent = xy[idx]-xy[idx-1]
                norm = float(np.linalg.norm(tangent))
                if norm < 1e-6:
                    continue
                normal = np.array([-tangent[1], tangent[0]]) / norm
                offset = float(rng.uniform(34.0, 118.0))
                pos = center + normal*sign*offset + tangent/norm*rng.uniform(-10.0, 10.0)
                kind = "outcrop" if rng.random() < 0.38 else "boulder"
                scale = float(rng.uniform(0.72, 1.35) if kind == "outcrop" else rng.uniform(0.65, 1.55))
                result.append({"x_utm": float(pos[0]), "y_utm": float(pos[1]),
                    "route_distance_m": round(along, 1), "road_offset_m": round(offset, 1),
                    "side": side, "patch_id": patch_id, "kind": kind, "scale": round(scale, 3),
                    "yaw_rad": round(float(rng.uniform(0, 2*math.pi)), 4),
                    "evidence_class": "art_assumption"})
            cursor += length + float(rng.uniform(180.0, 360.0))
            patch += 1
    return result

def generate_slope_placements(coords: np.ndarray, seed: int = SEED) -> list[dict]:
    """Place distant rock-slope backdrop modules as composition-only art assumptions."""
    rng = np.random.default_rng(seed + 1907)
    transformer = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True)
    east, north = transformer.transform(coords[:, 0], coords[:, 1])
    xy = np.column_stack((east, north))
    distances = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    placements = []
    for side, sign in (("left", 1.0), ("right", -1.0)):
        cursor = float(rng.uniform(140.0, 260.0))
        patch_index = 0
        while cursor < distances[-1] - 160.0:
            patch_id = f"slope_{side}_{patch_index:03d}"
            count = int(rng.integers(2, 6))
            patch_offset = float(rng.uniform(145.0, 185.0))
            for segment in range(count):
                # Adjacent 12 m modules overlap slightly to read as one
                # continuous distant rock formation rather than isolated blocks.
                along = float(np.clip(cursor + segment * 10.5, 0, distances[-1]))
                idx = int(np.clip(np.searchsorted(distances, along), 1, len(xy)-1))
                span = max(distances[idx] - distances[idx-1], 1e-6)
                t = float(np.clip((along-distances[idx-1])/span, 0, 1))
                center = xy[idx-1]*(1-t) + xy[idx]*t
                tangent = xy[idx]-xy[idx-1]
                norm = float(np.linalg.norm(tangent))
                if norm < 1e-6:
                    continue
                normal = np.array([-tangent[1], tangent[0]]) / norm
                offset = float(patch_offset + rng.uniform(-2.0, 2.0))
                pos = center + normal*sign*offset + tangent/norm*rng.uniform(-1.5, 1.5)
                placements.append({"x_utm": float(pos[0]), "y_utm": float(pos[1]),
                    "route_distance_m": round(along, 1), "road_offset_m": round(offset, 1),
                    "side": side, "patch_id": patch_id, "segment": segment,
                    "scale": round(float(rng.uniform(0.78, 1.22)), 3),
                    "yaw_rad": round(float(math.atan2(tangent[1], tangent[0]) + rng.uniform(-0.05, 0.05)), 4),
                    "evidence_class": "art_assumption"})
            cursor += float(rng.uniform(520.0, 880.0))
            patch_index += 1
    return placements


def main() -> None:
    for path in (TERRAIN_GLB, ROAD_GLB, SHOULDER_GLB, RASTER, TERRAIN_REPORT, ROUTE):
        if not path.exists():
            raise FileNotFoundError(f"Required upstream output missing: {path}")
    terrain_meta = json.loads(TERRAIN_REPORT.read_text(encoding="utf-8"))
    origin = terrain_meta["local_origin_utm_m"]
    route_data = json.loads(ROUTE.read_text(encoding="utf-8"))
    feature = next(f for f in route_data["features"] if f["geometry"]["type"] == "LineString")
    coords = np.asarray(feature["geometry"]["coordinates"], dtype=float)
    placements = generate_tree_placements(coords)
    rock_placements = generate_rock_placements(coords)
    slope_placements = generate_slope_placements(coords)

    scene = trimesh.Scene()
    terrain = _load_mesh(TERRAIN_GLB)
    road = _load_mesh(ROAD_GLB)
    shoulders = _load_mesh(SHOULDER_GLB)
    terrain.visual.face_colors = [104, 108, 101, 255]
    road.visual.face_colors = [45, 48, 51, 255]
    shoulders.visual.face_colors = [104, 101, 91, 255]
    scene.add_geometry(terrain, node_name="terrain_dtm30_blockout")
    scene.add_geometry(road, node_name="candidate_road_ribbon")
    scene.add_geometry(shoulders, node_name="separate_graded_shoulder_slabs")

    inverse_transformer = Transformer.from_crs("EPSG:32637", "EPSG:4326", always_xy=True)
    trees = []
    rocks = []
    slopes = []
    with rasterio.open(RASTER) as ds:
        inv = ~ds.transform
        for i, item in enumerate(placements):
            lon, lat = inverse_transformer.transform(item["x_utm"], item["y_utm"])
            col, row = inv * (lon, lat)
            col -= .5
            row -= .5
            if not (0 <= col < ds.width-1 and 0 <= row < ds.height-1):
                continue
            r0, c0 = int(math.floor(row)), int(math.floor(col))
            fr, fc = row-r0, col-c0
            z = ds.read(1, window=((r0,r0+2),(c0,c0+2))).astype(float)
            ground = float((z[0,0]*(1-fr)*(1-fc) + z[0,1]*(1-fr)*fc +
                            z[1,0]*fr*(1-fc) + z[1,1]*fr*fc))
            mesh = _tree_mesh(item["kind"], item["height_m"], SEED+i)
            mesh.apply_translation((item["x_utm"]-origin[0], item["y_utm"]-origin[1], ground))
            trees.append(mesh)
            item["z_m"] = round(ground, 2)
        from build_ahun_roadside_kit import build_rock_outcrop, build_rock_slope_segment
        for i, item in enumerate(rock_placements):
            lon, lat = inverse_transformer.transform(item["x_utm"], item["y_utm"])
            col, row = inv * (lon, lat)
            col -= .5
            row -= .5
            if not (0 <= col < ds.width-1 and 0 <= row < ds.height-1):
                continue
            r0, c0 = int(math.floor(row)), int(math.floor(col))
            fr, fc = row-r0, col-c0
            z = ds.read(1, window=((r0,r0+2),(c0,c0+2))).astype(float)
            ground = float(z[0,0]*(1-fr)*(1-fc) + z[0,1]*(1-fr)*fc + z[1,0]*fr*(1-fc) + z[1,1]*fr*fc)
            dims = (3.2, 2.4, 2.1) if item["kind"] == "outcrop" else (2.0, 1.6, 1.35)
            mesh = build_rock_outcrop(seed=SEED+5000+i, width=dims[0]*item["scale"], depth=dims[1]*item["scale"], height=dims[2]*item["scale"])
            mesh.apply_transform(trimesh.transformations.rotation_matrix(item["yaw_rad"], [0,0,1]))
            mesh.apply_translation((item["x_utm"]-origin[0], item["y_utm"]-origin[1], ground))
            mesh.visual.face_colors = [105, 101, 91, 255]
            rocks.append(mesh)
            item["z_m"] = round(ground, 2)
        for i, item in enumerate(slope_placements):
            lon, lat = inverse_transformer.transform(item["x_utm"], item["y_utm"])
            col, row = inv * (lon, lat)
            col -= .5
            row -= .5
            if not (0 <= col < ds.width-1 and 0 <= row < ds.height-1):
                continue
            r0, c0 = int(math.floor(row)), int(math.floor(col))
            fr, fc = row-r0, col-c0
            z = ds.read(1, window=((r0,r0+2),(c0,c0+2))).astype(float)
            ground = float(z[0,0]*(1-fr)*(1-fc) + z[0,1]*(1-fr)*fc + z[1,0]*fr*(1-fc) + z[1,1]*fr*fc)
            scale = item["scale"]
            mesh = build_rock_slope_segment(seed=SEED+8000+i, length=12.0*scale, depth=5.0*scale, height=6.0*scale)
            mesh.apply_transform(trimesh.transformations.rotation_matrix(item["yaw_rad"], [0,0,1]))
            mesh.apply_translation((item["x_utm"]-origin[0], item["y_utm"]-origin[1], ground))
            mesh.visual.face_colors = [105, 101, 91, 255]
            slopes.append(mesh)
            item["z_m"] = round(ground, 2)
    if trees:
        forest = trimesh.util.concatenate(trees)
        scene.add_geometry(forest, node_name="procedural_forest_art_assumptions")
    if rocks:
        scene.add_geometry(trimesh.util.concatenate(rocks), node_name="procedural_rock_scatter_art_assumptions")
    if slopes:
        scene.add_geometry(trimesh.util.concatenate(slopes), node_name="distant_rock_slope_art_assumptions")

    scene.metadata.update({
        "name": "Driftdeal Big Akhun first environment blockout",
        "coordinate_frame": "EPSG:32637 local origin shared with terrain and road",
        "tree_placement_seed": SEED,
        "tree_placement_status": "procedural art assumptions; not surveyed vegetation",
    })
    scene.export(SCENE_GLB)

    east, north = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True).transform(coords[:,0], coords[:,1])
    rx, ry = np.asarray(east)-origin[0], np.asarray(north)-origin[1]
    fig, ax = plt.subplots(figsize=(12, 8), dpi=170)
    with rasterio.open(RASTER) as ds:
        dem = ds.read(1)
        rows, cols = np.indices(dem.shape)
        lon_grid = ds.transform.c + (cols + .5) * ds.transform.a
        lat_grid = ds.transform.f + (rows + .5) * ds.transform.e
        grid_e, grid_n = Transformer.from_crs("EPSG:4326", "EPSG:32637", always_xy=True).transform(lon_grid, lat_grid)
        ax.scatter(np.asarray(grid_e).ravel()-origin[0], np.asarray(grid_n).ravel()-origin[1],
                   c=dem.ravel(), s=3, cmap="terrain", alpha=.72, linewidths=0)
    ax.plot(rx, ry, color="#282d32", linewidth=1.5, label="candidate road ribbon")
    colors = ["#466447" if p["kind"] == "conifer" else "#87936c" for p in placements if "z_m" in p]
    px = [p["x_utm"]-origin[0] for p in placements if "z_m" in p]
    py = [p["y_utm"]-origin[1] for p in placements if "z_m" in p]
    ax.scatter(px, py, c=colors, s=9, alpha=.78, linewidths=0, label="procedural tree placeholders")
    valid_rocks = [p for p in rock_placements if "z_m" in p]
    valid_slopes = [p for p in slope_placements if "z_m" in p]
    if valid_slopes:
        ax.scatter([p["x_utm"]-origin[0] for p in valid_slopes], [p["y_utm"]-origin[1] for p in valid_slopes], c="#625e56", marker="^", s=32, alpha=.85, label="distant slope placeholders")
    if valid_rocks:
        ax.scatter([p["x_utm"]-origin[0] for p in valid_rocks], [p["y_utm"]-origin[1] for p in valid_rocks], c="#77736a", marker="D", s=18, alpha=.9, label="rock placeholders")
    ax.set_aspect("equal", adjustable="datalim")
    ax.set_title("BIG AKHUN — FIRST ENVIRONMENT ASSEMBLY\\nDTM30 terrain + candidate road + provisional forest scatter")
    ax.set_xlabel("Local east (m)")
    ax.set_ylabel("Local north (m)")
    ax.legend(loc="best")
    ax.grid(alpha=.15)
    fig.tight_layout()
    fig.savefig(PREVIEW, bbox_inches="tight")
    plt.close(fig)

    # A second, oblique review image makes the relationship between the DTM,
    # candidate road and tree scale visible without pretending to be a final render.
    fig3 = plt.figure(figsize=(13, 8), dpi=150)
    ax3 = fig3.add_subplot(111, projection="3d")
    stride = 2
    ax3.plot_surface(
        (np.asarray(grid_e)-origin[0])[::stride, ::stride],
        (np.asarray(grid_n)-origin[1])[::stride, ::stride],
        dem[::stride, ::stride],
        cmap="terrain", linewidth=0, antialiased=True, alpha=.58
    )
    route_z = []
    with rasterio.open(RASTER) as ds:
        inv = ~ds.transform
        for point in coords:
            col, row = inv * (float(point[0]), float(point[1]))
            ci = int(np.clip(round(col-.5), 0, ds.width-1))
            ri = int(np.clip(round(row-.5), 0, ds.height-1))
            route_z.append(float(dem[ri, ci]) + 2.0)
    ax3.plot(rx, ry, route_z, color="#292d31", linewidth=2.0, label="candidate road (display lift)")
    valid = [p for p in placements if "z_m" in p]
    if valid:
        ax3.scatter(
            [p["x_utm"]-origin[0] for p in valid],
            [p["y_utm"]-origin[1] for p in valid],
            [p["z_m"] + p["height_m"]*.48 for p in valid],
            c=["#466447" if p["kind"] == "conifer" else "#87936c" for p in valid],
            s=[max(5, p["height_m"]*1.3) for p in valid],
            alpha=.88, depthshade=True, label="provisional tree crowns"
        )
    def add_faceted_meshes(meshes, color, label, alpha=.92):
        # Render actual low-poly faces in the review image, not just placement markers.
        polygons = _mesh_face_polygons(meshes)
        if len(polygons):
            collection = Poly3DCollection(
                polygons,
                facecolors=color, edgecolors="#494841",
                linewidths=.10, alpha=alpha
            )
            collection.set_label(label)
            ax3.add_collection3d(collection)

    if slopes:
        add_faceted_meshes(slopes, "#777267", "rock-slope mesh geometry", alpha=.94)
    if rocks:
        add_faceted_meshes(rocks, "#8a8376", "outcrop / boulder mesh geometry", alpha=.96)
    ax3.set_title("BIG AKHUN — ENVIRONMENT BLOCKOUT / OBLIQUE REVIEW")
    ax3.set_xlabel("Local east (m)")
    ax3.set_ylabel("Local north (m)")
    ax3.set_zlabel("Elevation (m)")
    ax3.view_init(elev=43, azim=-61)
    ax3.set_box_aspect((float(np.ptp(grid_e)), float(np.ptp(grid_n)), max(float(np.ptp(dem)), 1.0)))
    ax3.legend(loc="upper left")
    fig3.tight_layout()
    fig3.savefig(PREVIEW_3D, bbox_inches="tight")
    plt.close(fig3)

    report = {
        "status": "first assembled environment blockout",
        "glb": SCENE_GLB.name, "glb_bytes": SCENE_GLB.stat().st_size,
        "preview": PREVIEW.name, "preview_bytes": PREVIEW.stat().st_size,
        "preview_3d": PREVIEW_3D.name, "preview_3d_bytes": PREVIEW_3D.stat().st_size,
        "coordinate_frame": "EPSG:32637 local origin shared with terrain and road",
        "terrain_source": "GEDTM30 filtered DTM, approximately 30 m source spacing",
        "road_source": "published quaeldich GPX candidate; not yet final route survey",
        "shoulder_source": "separate graded shoulder slabs, up to 1.25 m wide with 0.12 m outer drop; width narrows globally per side if the full footprint self-intersects; art blockout assumptions, not terrain-conformed",
        "tree_count": len(trees), "tree_placement_candidates": len(placements), "tree_seed": SEED,
        "rock_mesh_count": len(rocks), "rock_placement_candidates": len(rock_placements),
        "slope_mesh_count": len(slopes), "slope_placement_candidates": len(slope_placements),
        "slope_patches": len({p["patch_id"] for p in slope_placements}),
        "slopes_by_side": {side: sum(1 for p in slope_placements if p["side"] == side) for side in ("left", "right")},
        "slope_evidence_class": "art_assumption",
        "rock_patches": len({p["patch_id"] for p in rock_placements}),
        "rocks_by_side": {side: sum(1 for p in rock_placements if p["side"] == side) for side in ("left", "right")},
        "rocks_by_kind": {kind: sum(1 for p in rock_placements if p["kind"] == kind) for kind in ("outcrop", "boulder")},
        "rock_evidence_class": "art_assumption",
        "forest_patches": len({p["patch_id"] for p in placements}),
        "trees_by_side": {side: sum(1 for p in placements if p["side"] == side) for side in ("left", "right")},
        "trees_by_row": {str(row): sum(1 for p in placements if p["row"] == row) for row in (1, 2)},
        "trees_by_species": {kind: sum(1 for p in placements if p["kind"] == kind) for kind in ("conifer", "broadleaf")},
        "tree_placement": "irregular two-sided patch scatter, 16–145 m from candidate centerline",
        "tree_evidence_class": "art_assumption",
        "limitations": [
            "Tree species, silhouettes, density, clearings and every individual placement are art assumptions.",
            "The coarse DTM is not suitable for individual tree placement or forest-boundary detection.",
            "Rock clusters and distant slope masses are composition placeholders, not mapped geology or verified roadside features.",
            "No roadside barriers, walls, buildings or drainage have been placed.",
            "This is a composition and scale blockout, not a finished game environment.",
        ],
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
