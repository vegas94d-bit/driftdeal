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

ASSET_SPECS = {
    "guardrail_proxy_4m": {
        "evidence_class": "art_assumption",
        "description": "Simplified galvanized roadside rail proxy; not a standards-accurate W-beam.",
        "dimensions_m": [4.0, 0.16, 0.78],
        "components": ["two posts", "upper rail proxy", "lower rail proxy"],
    },
    "concrete_retaining_wall_4m": {
        "evidence_class": "art_assumption",
        "description": "Plain concrete retaining-wall blockout module; no real placement implied.",
        "dimensions_m": [4.0, 0.45, 1.2],
        "components": ["wall panel", "base footing"],
    },
    "dry_stone_wall_4m": {
        "evidence_class": "art_assumption",
        "description": "Low dry-stone wall visual proxy built from regular block courses.",
        "dimensions_m": [4.0, 0.55, 0.8],
        "components": ["stone block courses"],
    },
    "drainage_channel_4m": {
        "evidence_class": "art_assumption",
        "description": "Open U-channel drainage proxy; not mapped or measured at Ahun.",
        "dimensions_m": [4.0, 0.55, 0.32],
        "components": ["channel base", "left side", "right side"],
    },
}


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

    # Asset display stands are separated along X; each prototype is a discrete
    # named mesh group. Coordinates are for the kit preview only.
    x0 = 0.0
    # 1) Simplified guardrail proxy.
    for index, x in enumerate((x0 - 1.0, x0 + 1.0)):
        add_box(f"guardrail_post_{index+1}", [0.12, 0.12, 0.72],
                [x, 0.0, 0.36], palette["steel"])
    add_box("guardrail_upper_beam_proxy", [4.0, 0.16, 0.16],
            [x0, 0.0, 0.66], palette["steel"])
    add_box("guardrail_lower_beam_proxy", [4.0, 0.12, 0.10],
            [x0, 0.0, 0.43], palette["steel"])

    # 2) Concrete wall and footing.
    x0 = 7.0
    add_box("concrete_wall_panel", [4.0, 0.34, 1.0],
            [x0, 0.0, 0.65], palette["concrete"])
    add_box("concrete_wall_footing", [4.3, 0.55, 0.30],
            [x0, 0.0, 0.15], palette["concrete"])

    # 3) Dry-stone proxy, deliberately regular block courses.
    x0 = 14.0
    for course in range(4):
        z = 0.10 + course * 0.19
        offset = 0.0 if course % 2 == 0 else 0.5
        for block in range(4):
            x = x0 - 1.5 + block + offset
            if x > x0 + 2.0:
                continue
            width = min(1.0, x0 + 2.0 - x)
            if width <= 0:
                continue
            add_box(f"stone_course_{course+1}_block_{block+1}",
                    [width, 0.52, 0.18], [x + width / 2, 0.0, z],
                    palette["stone"])

    # 4) Open drainage channel.
    x0 = 21.0
    add_box("drainage_channel_base", [4.0, 0.55, 0.10],
            [x0, 0.0, 0.05], palette["drainage"])
    add_box("drainage_channel_left", [4.0, 0.10, 0.32],
            [x0, -0.225, 0.16], palette["drainage"])
    add_box("drainage_channel_right", [4.0, 0.10, 0.32],
            [x0, 0.225, 0.16], palette["drainage"])

    scene.export(GLB)
    report = {
        "status": "unplaced modular art blockout",
        "evidence_class": "art_assumption",
        "glb": GLB.name,
        "glb_bytes": GLB.stat().st_size,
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
