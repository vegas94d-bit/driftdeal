"""Offline tests for broad terrain corridor classification."""

import math
import unittest

import analyze_ahun_corridor


class CorridorSlopeTests(unittest.TestCase):
    def test_zero_relief_is_gentle(self):
        self.assertEqual(analyze_ahun_corridor.slope_angle(0.0, 30.0), 0.0)
        self.assertEqual(analyze_ahun_corridor.classify_slope(0.0), "gentle")

    def test_slope_angle_uses_absolute_relief(self):
        self.assertAlmostEqual(
            analyze_ahun_corridor.slope_angle(30.0, 30.0), 45.0
        )
        self.assertAlmostEqual(
            analyze_ahun_corridor.slope_angle(-30.0, 30.0), 45.0
        )

    def test_slope_bands_are_stable_at_boundaries(self):
        self.assertEqual(analyze_ahun_corridor.classify_slope(14.9), "gentle")
        self.assertEqual(analyze_ahun_corridor.classify_slope(15.0), "moderate")
        self.assertEqual(analyze_ahun_corridor.classify_slope(30.0), "steep")
        self.assertEqual(analyze_ahun_corridor.classify_slope(40.0), "very_steep")

    def test_zero_or_negative_distance_is_rejected(self):
        for distance in (0.0, -1.0):
            with self.assertRaises(ValueError):
                analyze_ahun_corridor.slope_angle(10.0, distance)


if __name__ == "__main__":
    unittest.main()
