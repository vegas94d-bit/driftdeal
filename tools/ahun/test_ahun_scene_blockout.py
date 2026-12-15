"""Offline tests for the assembled Ahun environment placement logic."""
import unittest

import numpy as np

from build_ahun_scene_blockout import generate_tree_placements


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


if __name__ == "__main__":
    unittest.main()
