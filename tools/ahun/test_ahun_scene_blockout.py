"""Offline tests for the assembled Ahun environment placement logic."""
import unittest

import numpy as np
import trimesh

from build_ahun_scene_blockout import generate_tree_placements, generate_rock_placements, generate_slope_placements, _tree_mesh, _mesh_face_polygons


class ScenePlacementTests(unittest.TestCase):
    def setUp(self):
        # A straight 1 km test alignment in the Ahun region.
        self.coords = np.array([
            [39.82, 43.543, 100.0],
            [39.83, 43.543, 120.0],
            [39.84, 43.543, 140.0],
        ], dtype=float)

    def test_placements_are_deterministic(self):
        first = generate_tree_placements(self.coords, seed=77)
        second = generate_tree_placements(self.coords, seed=77)
        self.assertEqual(first, second)
        self.assertGreater(len(first), 5)

    def test_every_tree_is_marked_as_art_assumption(self):
        placements = generate_tree_placements(self.coords, seed=11)
        self.assertTrue(placements)
        self.assertTrue(all(p["evidence_class"] == "art_assumption" for p in placements))

    def test_road_clearance_is_respected(self):
        placements = generate_tree_placements(self.coords, seed=19)
        self.assertTrue(all(p["road_offset_m"] >= 16.0 for p in placements))
        self.assertTrue(all(p["road_offset_m"] <= 145.0 for p in placements))

    def test_tree_types_and_heights_are_bounded(self):
        placements = generate_tree_placements(self.coords, seed=23)
        self.assertTrue(all(p["kind"] in {"conifer", "broadleaf"} for p in placements))
        self.assertTrue(all(4.8 <= p["height_m"] <= 9.4 for p in placements))


    def test_forest_is_patchy_on_both_sides_and_uses_multiple_rows(self):
        placements = generate_tree_placements(self.coords, seed=77)
        self.assertEqual({p["side"] for p in placements}, {"left", "right"})
        self.assertEqual({p["row"] for p in placements}, {1, 2})
        self.assertGreaterEqual(len({p["patch_id"] for p in placements}), 4)
        self.assertTrue(all(p["patch_id"].startswith(p["side"]) for p in placements))

    def test_rock_scatter_is_deterministic_two_sided_and_clear_of_road(self):
        first = generate_rock_placements(self.coords, seed=77)
        self.assertEqual(first, generate_rock_placements(self.coords, seed=77))
        self.assertTrue(first)
        self.assertEqual({p["side"] for p in first}, {"left", "right"})
        self.assertTrue(all(34.0 <= p["road_offset_m"] <= 118.0 for p in first))
        self.assertTrue(all(p["kind"] in {"outcrop", "boulder"} for p in first))
        self.assertTrue(all(p["evidence_class"] == "art_assumption" for p in first))

    def test_slope_scatter_is_deterministic_distant_and_two_sided(self):
        first = generate_slope_placements(self.coords, seed=77)
        self.assertEqual(first, generate_slope_placements(self.coords, seed=77))
        self.assertTrue(first)
        self.assertEqual({p["side"] for p in first}, {"left", "right"})
        self.assertTrue(all(125.0 <= p["road_offset_m"] <= 205.0 for p in first))
        self.assertTrue(all(p["evidence_class"] == "art_assumption" for p in first))
        self.assertTrue(all(p["patch_id"].startswith("slope_") for p in first))
        patches = {}
        for placement in first:
            patches.setdefault(placement["patch_id"], []).append(placement)
        for patch in patches.values():
            patch.sort(key=lambda item: item["segment"])
            self.assertGreaterEqual(len(patch), 2)
            self.assertLessEqual(len(patch), 5)
            along = [item["route_distance_m"] for item in patch]
            for a, b in zip(along, along[1:]):
                self.assertAlmostEqual(b - a, 10.5, delta=0.2)
            offsets = [item["road_offset_m"] for item in patch]
            self.assertLess(max(offsets) - min(offsets), 4.1)

    def test_preview_face_extraction_uses_real_mesh_triangles(self):
        box = trimesh.creation.box(extents=(2.0, 3.0, 4.0))
        faces = _mesh_face_polygons([box])
        self.assertEqual(faces.shape, (len(box.faces), 3, 3))
        np.testing.assert_allclose(faces[0], box.vertices[box.faces[0]])
        self.assertEqual(_mesh_face_polygons([]).shape, (0, 3, 3))

    def test_tree_meshes_have_valid_height_and_closed_geometry(self):
        for kind, height in (("conifer", 9.0), ("broadleaf", 6.5)):
            mesh = _tree_mesh(kind, height, seed=31)
            actual_height = float(mesh.bounds[1, 2] - mesh.bounds[0, 2])
            self.assertGreater(actual_height, height * 0.78)
            self.assertLess(actual_height, height * 1.15)
            self.assertTrue(mesh.is_watertight)
            self.assertTrue(np.isfinite(mesh.vertices).all())


if __name__ == "__main__":
    unittest.main()
