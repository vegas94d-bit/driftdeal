#!/usr/bin/env python3
"""Build an unplaced, engine-neutral Ahun roadside art blockout kit.

All dimensions and shapes are provisional art assumptions. This kit is not a
survey of existing roadside infrastructure and is intentionally not placed
along the candidate road.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations/ahun/generated"
GLB = OUT / "ahun_roadside_kit_blockout.glb"
REPORT = OUT / "ahun_roadside_kit_report.json"
PREVIEW = OUT / "ahun_roadside_kit_preview.png"

ASSET_SPECS = {
    "guardrail_proxy_4m": {
        "evidence_class": "art_assumption",
        "description": "Simplified galvanized roadside rail proxy; not a standards-accurate W-beam.",
        "dimensions_m": [4.0, 0.20, 0.78],
        "components": ["three posts", "stepped corrugated rail proxy", "reflector tabs"],
    },
    "concrete_retaining_wall_4m": {
        "evidence_class": "art_assumption",
        "description": "Plain concrete retaining-wall blockout module; no real placement implied.",
        "dimensions_m": [4.3, 0.55, 1.23],
        "components": ["wall panel", "base footing", "panel joints", "top coping"],
    },
    "dry_stone_wall_4m": {
        "evidence_class": "art_assumption",
        "description": "Low dry-stone wall visual proxy built from staggered block courses.",
        "dimensions_m": [4.0, 0.55, 0.8],
        "components": ["staggered irregular stone block courses"],
    },
    "drainage_channel_4m": {
        "evidence_class": "art_assumption",
        "description": "Open U-channel drainage proxy; not mapped or measured at Ahun.",
        "dimensions_m": [4.0, 0.55, 0.32],
        "components": ["channel base", "left side", "right side", "inner bed"],
    },
    "fractured_rock_outcrop_3m": {
        "evidence_class": "art_assumption",
        "description": "Faceted fractured rock mass for optional cut-slope composition; not a detected Ahun feature.",
        "dimensions_m": [3.2, 2.4, 2.1],
        "components": ["single closed irregular low-poly rock mass", "fractured planes", "weathered silhouette"],
    },
    "rock_boulder_2m": {
        "evidence_class": "art_assumption",
        "description": "Standalone angular boulder proxy for art direction review; no real placement implied.",
        "dimensions_m": [2.0, 1.6, 1.35],
        "components": ["single closed irregular low-poly boulder"],
    },
}


def build_rock_outcrop(seed: int = 1, width: float = 3.2,
                       depth: float = 2.4, height: float = 2.1):
    """Create a closed, fractured low-poly rock mass for art-kit review."""
    import numpy as np
    import trimesh

    if min(width, depth, height) <= 0:
        raise ValueError("Rock dimensions must be positive")
    rng = np.random.default_rng(seed)
    mesh = trimesh.creation.icosphere(subdivisions=2, radius=1.0)
    vertices = mesh.vertices.copy()
    direction = vertices / np.maximum(np.linalg.norm(vertices, axis=1)[:, None], 1e-8)
    noise = rng.uniform(0.84, 1.16, size=len(vertices))
    vertices = direction * noise[:, None]
    vertices *= np.array([width / 2, depth / 2, height / 2])
    # Flatten the base slightly while retaining a closed mesh.
    vertices[:, 2] = np.maximum(vertices[:, 2], -height * 0.39)
    mesh.vertices = vertices
    mesh.apply_translation((0.0, 0.0, height * 0.39))
    mesh.visual.face_colors = [105, 101, 91, 255]
    return mesh


def validate_asset_specs(specs: dict = ASSET_SPECS) -> bool:
    """Validate that every provisional asset has positive dimensions and provenance."""
    for name, spec in specs.items():
        dims = spec.get("dimensions_m", [])
        if len(dims) != 3 or any(float(value) <= 0 for value in dims):
            raise ValueError(f"{name}: dimensions_m must contain three positive values")
        if spec.get("evidence_class") != "art_assumption":
            raise ValueError(f"{name}: unplaced kit assets must remain art_assumption")
    return True


def main() -> None:
    import trimesh

    validate_asset_specs()
    OUT.mkdir(parents=True, exist_ok=True)
    scene = trimesh.Scene()
    palette = {
        "steel": [105, 112, 116, 255],
        "concrete": [112, 112, 106, 255],
        "stone": [104, 101, 92, 255],
        "drainage": [92, 96, 94, 255],
    }

    def add_box(name, extents, translation, color):
        mesh = trimesh.creation.box(extents=extents)
        mesh.apply_translation(translation)
        mesh.visual.face_colors = color
        scene.add_geometry(mesh, node_name=name, geom_name=name)

    # Asset display stands are separated along X; coordinates are preview-only.
    x0 = 0.0
    # 1) Guardrail silhouette proxy: stepped strips suggest corrugation but do
    # not reproduce a standards-accurate W-beam section.
    for index, x in enumerate((x0 - 1.6, x0, x0 + 1.6)):
        add_box(f"guardrail_post_{index+1}", [0.12, 0.14, 0.72],
                [x, 0.0, 0.36], palette["steel"])
    for index, (z, y, depth) in enumerate((
        (0.57, -0.055, 0.10), (0.63, 0.0, 0.16), (0.69, 0.055, 0.10)
    )):
        add_box(f"guardrail_corrugation_strip_{index+1}", [4.0, depth, 0.055],
                [x0, y, z], palette["steel"])
    for index, x in enumerate((x0 - 1.6, x0, x0 + 1.6)):
        add_box(f"guardrail_reflector_tab_{index+1}", [0.10, 0.025, 0.10],
                [x, -0.095, 0.71], [190, 178, 130, 255])

    # 2) Concrete wall, footing, panel joints and cap.
    x0 = 7.0
    add_box("concrete_wall_panel", [4.0, 0.34, 1.0],
            [x0, 0.0, 0.65], palette["concrete"])
    add_box("concrete_wall_footing", [4.3, 0.55, 0.30],
            [x0, 0.0, 0.15], palette["concrete"])
    for index, x in enumerate((x0 - 1.0, x0, x0 + 1.0)):
        add_box(f"concrete_wall_joint_{index+1}", [0.025, 0.012, 0.92],
                [x, -0.177, 0.66], [76, 78, 75, 255])
    add_box("concrete_wall_coping", [4.15, 0.42, 0.08],
            [x0, 0.0, 1.19], [132, 130, 121, 255])

    # 3) Staggered stone courses with varied block widths.
    x0 = 14.0
    for course in range(4):
        z = 0.10 + course * 0.19
        pattern = ([0.0, 0.85, 1.75, 2.65, 3.55] if course % 2 == 0
                   else [-0.35, 0.55, 1.45, 2.35, 3.25])
        widths = [0.78, 0.92, 0.82, 0.88, 0.75]
        for block, (offset, width) in enumerate(zip(pattern, widths)):
            x = x0 - 2.0 + offset
            if x + width > x0 + 2.0:
                width = x0 + 2.0 - x
            if width <= 0:
                continue
            height = 0.15 if (course + block) % 3 == 0 else 0.18
            add_box(f"stone_course_{course+1}_block_{block+1}",
                    [width, 0.52, height], [x + width / 2, 0.0, z],
                    palette["stone"])

    # 5) Fractured rock outcrop and separate boulder review modules.
    rock = build_rock_outcrop(seed=41, width=3.2, depth=2.4, height=2.1)
    rock.apply_translation([28.0, 0.0, 0.0])
    scene.add_geometry(rock, node_name="fractured_rock_outcrop_3m", geom_name="fractured_rock_outcrop_3m")
    boulder = build_rock_outcrop(seed=73, width=2.0, depth=1.6, height=1.35)
    boulder.apply_translation([33.0, 0.0, 0.0])
    scene.add_geometry(boulder, node_name="rock_boulder_2m", geom_name="rock_boulder_2m")

    # 4) Open U-channel with an inset darker bed.
    x0 = 21.0
    add_box("drainage_channel_base", [4.0, 0.55, 0.10],
            [x0, 0.0, 0.05], palette["drainage"])
    add_box("drainage_channel_left", [4.0, 0.10, 0.32],
            [x0, -0.225, 0.16], palette["drainage"])
    add_box("drainage_channel_right", [4.0, 0.10, 0.32],
            [x0, 0.225, 0.16], palette["drainage"])
    add_box("drainage_channel_inner_bed", [3.85, 0.28, 0.015],
            [x0, 0.0, 0.108], [62, 70, 72, 255])

    scene.export(GLB)

    # Render the same exported geometry for quick visual review.
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection

    fig = plt.figure(figsize=(13, 8))
    ax = fig.add_subplot(111, projection="3d")
    for node_name in scene.graph.nodes_geometry:
        transform, geometry_name = scene.graph[node_name]
        mesh = scene.geometry[geometry_name].copy()
        mesh.apply_transform(transform)
        faces = mesh.vertices[mesh.faces]
        rgba = mesh.visual.face_colors
        # Trimesh may expose a single RGBA row or a per-face color array.
        # Normalize the shape explicitly before handing it to Matplotlib.
        import numpy as np
        rgba = np.asarray(rgba, dtype=float).reshape((-1, 4))[0] / 255.0
        face_color = tuple(rgba.tolist())
        ax.add_collection3d(Poly3DCollection(
            faces, facecolors=face_color,
            edgecolors=(0.16, 0.16, 0.16, 0.35), linewidths=0.25
        ))
    ax.set_xlim(-2.5, 35.0)
    ax.set_ylim(-1.5, 1.5)
    ax.set_zlim(0, 1.7)
    ax.set_box_aspect((38, 3, 2))
    ax.view_init(elev=24, azim=-58)
    ax.set_xlabel("Kit display axis (m)")
    ax.set_ylabel("Depth (m)")
    ax.set_zlabel("Height (m)")
    ax.set_title("AHUN ROADSIDE KIT / ART ASSUMPTIONS ONLY / NOT PLACED")
    fig.tight_layout()
    fig.savefig(PREVIEW, dpi=160)
    plt.close(fig)

    report = {
        "status": "unplaced modular art blockout",
        "evidence_class": "art_assumption",
        "glb": GLB.name,
        "glb_bytes": GLB.stat().st_size,
        "preview": PREVIEW.name,
        "preview_bytes": PREVIEW.stat().st_size,
        "coordinate_units": "meters",
        "assets": ASSET_SPECS,
        "placement": "none; display positions only",
        "limitations": [
            "No asset is asserted to exist at the real Ahun road.",
            "Guardrail proxy is not a standards-accurate W-beam or collision-rated barrier.",
            "Wall and drainage dimensions are provisional art controls, not measurements.",
            "Review materials, silhouettes, scale and module seams before production use.",
        ],
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
