"""Offline tests for the Ahun v2 package intake validator."""
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

import trimesh

from validate_ahun_package import REQUIRED_FILES, validate_package


def _glb(mesh_name="mesh"):
    scene = trimesh.Scene()
    scene.add_geometry(trimesh.creation.box(), geom_name=mesh_name, node_name=mesh_name)
    return scene.export(file_type="glb")


def _environment_glb():
    scene = trimesh.Scene()
    for name in (
        "terrain_dtm30_blockout",
        "candidate_road_ribbon",
        "separate_graded_shoulder_slabs",
        "procedural_forest_art_assumptions",
        "procedural_rock_scatter_art_assumptions",
        "distant_rock_slope_art_assumptions",
    ):
        scene.add_geometry(trimesh.creation.box(), geom_name=name, node_name=name)
    return scene.export(file_type="glb")


class AhunPackageTests(unittest.TestCase):
    def make_archive(self, root: Path, *, omit=None, bad_geojson=False):
        path = root / "sample.zip"
        payloads = {
            "ahun_environment_v2.glb": _environment_glb(),
            "ahun_road_v2.glb": _glb("road"),
            "ahun_shoulder_v2.glb": _glb("shoulder"),
            "ahun_terrain_v2.glb": _glb("terrain"),
            "centerline_v2.geojson": (
                b"{bad json" if bad_geojson else json.dumps({
                    "type": "FeatureCollection",
                    "features": [{
                        "type": "Feature",
                        "properties": {},
                        "geometry": {"type": "LineString", "coordinates": [[0, 0], [1, 1]]},
                    }],
                }).encode(),
            ),
        }
        with zipfile.ZipFile(path, "w") as archive:
            for name, data in payloads.items():
                if name != omit:
                    archive.writestr(name, data)
        return path

    def test_accepts_structurally_valid_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = validate_package(self.make_archive(Path(tmp)))
        self.assertEqual(report["status"], "accepted_for_structural_review")
        self.assertEqual(report["centerline"]["coordinate_count"], 2)
        self.assertTrue(report["checks"]["road_meshes_watertight"])
        self.assertEqual(set(report["assets"]), set(REQUIRED_FILES))

    def test_rejects_missing_required_asset(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self.make_archive(Path(tmp), omit="ahun_road_v2.glb")
            with self.assertRaisesRegex(ValueError, "missing required files"):
                validate_package(path)

    def test_rejects_invalid_geojson(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self.make_archive(Path(tmp), bad_geojson=True)
            with self.assertRaises(json.JSONDecodeError):
                validate_package(path)

    def test_rejects_non_zip(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "not.zip"
            path.write_text("not a zip")
            with self.assertRaisesRegex(ValueError, "not a ZIP"):
                validate_package(path)


if __name__ == "__main__":
    unittest.main()
