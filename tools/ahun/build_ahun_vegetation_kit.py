#!/usr/bin/env python3
"""Build a reusable, unplaced Ahun vegetation art-prototype library.

Tree silhouettes and dimensions are art assumptions, not botanical surveys or
real-world placement data. Instances are kept as separate named GLB objects.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "locations/ahun/generated"
GLB = OUT / "ahun_vegetation_kit_blockout.glb"
REPORT = OUT / "ahun_vegetation_kit_report.json"
PREVIEW = OUT / "ahun_vegetation_kit_preview.png"

ASSET_SPECS = {
    "mountain_conifer_tall": {
        "evidence_class": "art_assumption",
        "height_m": 9.0,
        "canopy": "layered tapered evergreen",
        "use": "background forest silhouette",
    },
    "mountain_conifer_small": {
        "evidence_class": "art_assumption",
        "height_m": 5.7,
        "canopy": "compact layered evergreen",
        "use": "midground forest variation",
    },
    "broadleaf_tree": {
        "evidence_class": "art_assumption",
        "height_m": 6.1,
        "canopy": "irregular clustered crown",
        "use": "mixed forest variation",
    },
    "roadside_shrub": {
        "evidence_class": "art_assumption",
        "height_m": 1.25,
        "canopy": "low irregular foliage mass",
        "use": "verge dressing after placement review",
    },
}


def validate_specs(specs: dict = ASSET_SPECS) -> bool:
    for name, spec in specs.items():
        if float(spec.get("height_m", 0)) <= 0:
            raise ValueError(f"{name}: height_m must be positive")
        if spec.get("evidence_class") != "art_assumption":
            raise ValueError(f"{name}: vegetation prototypes must remain art_assumption")
    return True


def main() -> None:
    import trimesh

    validate_specs()
    OUT.mkdir(parents=True, exist_ok=True)
    scene = trimesh.Scene()
    foliage = [62, 83, 67, 255]
    foliage_light = [83, 105, 80, 255]
    bark = [83, 68, 54, 255]
    shrub_color = [72, 91, 66, 255]

    def add(name: str, mesh, offset_x: float, color):
        mesh.visual.face_colors = color
        mesh.apply_translation([offset_x, 0.0, 0.0])
        scene.add_geometry(mesh, node_name=name, geom_name=name)

    # 1) Tall mountain conifer: straight trunk with three overlapping tiers.
    x = 0.0
    trunk = trimesh.creation.cylinder(radius=0.19, height=3.2, sections=8)
    trunk.apply_translation([0, 0, 1.6])
    add("tall_conifer_trunk", trunk, x, bark)
    for i, (z, radius, height) in enumerate(((2.6, 1.65, 3.8), (4.4, 1.35, 3.2), (6.0, 0.95, 2.7))):
        crown = trimesh.creation.cone(radius=radius, height=height, sections=9)
        crown.apply_translation([0, 0, z + height / 2])
        add(f"tall_conifer_crown_tier_{i+1}", crown, x, foliage if i != 1 else foliage_light)

    # 2) Smaller conifer, intentionally a different proportion.
    x = 5.0
    trunk = trimesh.creation.cylinder(radius=0.13, height=2.0, sections=8)
    trunk.apply_translation([0, 0, 1.0])
    add("small_conifer_trunk", trunk, x, bark)
    for i, (z, radius, height) in enumerate(((1.6, 1.15, 2.6), (2.8, 0.9, 2.2), (3.9, 0.62, 1.8))):
        crown = trimesh.creation.cone(radius=radius, height=height, sections=9)
        crown.apply_translation([0, 0, z + height / 2])
        add(f"small_conifer_crown_tier_{i+1}", crown, x, foliage_light if i == 1 else foliage)

    # 3) Broadleaf: irregular, clustered low-poly crown.
    x = 10.0
    trunk = trimesh.creation.cylinder(radius=0.18, height=3.3, sections=8)
    trunk.apply_translation([0, 0, 1.65])
    add("broadleaf_trunk", trunk, x, bark)
    for i, (cx, cy, cz, radius) in enumerate((
        (-0.48, 0.0, 4.0, 1.25), (0.45, 0.05, 4.35, 1.35),
        (0.0, -0.42, 4.9, 1.15), (0.0, 0.42, 4.45, 1.20),
    )):
        crown = trimesh.creation.icosphere(subdivisions=1, radius=radius)
        crown.apply_translation([cx, cy, cz])
        add(f"broadleaf_crown_cluster_{i+1}", crown, x, foliage if i % 2 == 0 else foliage_light)

    # 4) Low shrub, made of several joined foliage lobes.
    x = 15.0
    for i, (cx, cy, cz, radius) in enumerate((
        (-0.35, 0.0, 0.48, 0.55), (0.28, 0.05, 0.58, 0.62),
        (0.0, -0.22, 0.78, 0.48),
    )):
        lobe = trimesh.creation.icosphere(subdivisions=1, radius=radius)
        lobe.apply_translation([cx, cy, cz])
        add(f"shrub_lobe_{i+1}", lobe, x, shrub_color)

    scene.export(GLB)

    # Review render of the actual prototype geometry.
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
        import numpy as np
        rgba = np.asarray(mesh.visual.face_colors, dtype=float).reshape((-1, 4))[0] / 255.0
        color = tuple(rgba.tolist())
        ax.add_collection3d(Poly3DCollection(
            faces, facecolors=color,
            edgecolors=(0.12, 0.12, 0.12, 0.25), linewidths=0.18
        ))
    ax.set_xlim(-2.2, 17.0)
    ax.set_ylim(-2.2, 2.2)
    ax.set_zlim(0, 10)
    ax.set_box_aspect((19.2, 4.4, 10))
    ax.view_init(elev=20, azim=-58)
    ax.set_xlabel("Kit display axis (m)")
    ax.set_ylabel("Depth (m)")
    ax.set_zlabel("Height (m)")
    ax.set_title("AHUN VEGETATION KIT / ART ASSUMPTIONS ONLY / NOT PLACED")
    fig.tight_layout()
    fig.savefig(PREVIEW, dpi=160)
    plt.close(fig)

    report = {
        "status": "unplaced vegetation prototype library",
        "evidence_class": "art_assumption",
        "glb": GLB.name,
        "glb_bytes": GLB.stat().st_size,
        "preview": PREVIEW.name,
        "preview_bytes": PREVIEW.stat().st_size,
        "coordinate_units": "meters",
        "assets": ASSET_SPECS,
        "placement": "none; display positions only",
        "limitations": [
            "These are stylized low-poly prototypes, not botanically accurate species.",
            "No tree or shrub is asserted to exist at a specific Ahun location.",
            "No scatter points are generated from the coarse 30 m DTM.",
            "Review silhouettes, scale, materials and species references before production use.",
        ],
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
