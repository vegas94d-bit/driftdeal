"""Offline tests for broad terrain corridor classification and grouping."""

import unittest

import analyze_ahun_corridor


def sample(index, distance, side="left", offset=30.0, band="moderate"):
    return {
        "type": "Feature",
        "properties": {
            "route_point_index": index,
            "distance_along_route_m": distance,
            "side_of_road": side,
            "sample_offset_m": offset,
            "slope_band": band,
        },
        "geometry": {"type": "Point", "coordinates": [39.8 + index * 0.0001, 43.54]},
    }


class CorridorSlopeTests(unittest.TestCase):
    def test_zero_relief_is_gentle(self):
        self.assertEqual(analyze_ahun_corridor.slope_angle(0.0, 30.0), 0.0)
        self.assertEqual(analyze_ahun_corridor.classify_slope(0.0), "gentle")

    def test_slope_angle_uses_absolute_relief(self):
        self.assertAlmostEqual(analyze_ahun_corridor.slope_angle(30.0, 30.0), 45.0)
        self.assertAlmostEqual(analyze_ahun_corridor.slope_angle(-30.0, 30.0), 45.0)

    def test_slope_bands_are_stable_at_boundaries(self):
        self.assertEqual(analyze_ahun_corridor.classify_slope(14.9), "gentle")
        self.assertEqual(analyze_ahun_corridor.classify_slope(15.0), "moderate")
        self.assertEqual(analyze_ahun_corridor.classify_slope(30.0), "steep")
        self.assertEqual(analyze_ahun_corridor.classify_slope(40.0), "very_steep")

    def test_zero_or_negative_distance_is_rejected(self):
        for distance in (0.0, -1.0):
            with self.assertRaises(ValueError):
                analyze_ahun_corridor.slope_angle(10.0, distance)

    def test_projected_left_normal_orientation(self):
        normal = analyze_ahun_corridor.left_unit_normal([1.0, 0.0])
        self.assertAlmostEqual(normal[0], 0.0)
        self.assertAlmostEqual(normal[1], 1.0)

    def test_zero_length_tangent_is_rejected(self):
        with self.assertRaises(ValueError):
            analyze_ahun_corridor.left_unit_normal([0.0, 0.0])

    def test_grouping_keeps_side_and_offset_separate(self):
        features = [
            sample(0, 0), sample(1, 20), sample(2, 40), sample(3, 60),
            sample(0, 0, side="right"), sample(1, 20, side="right"),
            sample(2, 40, side="right"), sample(3, 60, side="right"),
            sample(0, 0, offset=60), sample(1, 20, offset=60),
            sample(2, 40, offset=60), sample(3, 60, offset=60),
        ]
        zones = analyze_ahun_corridor.group_candidate_runs(features)
        self.assertEqual(len(zones), 3)
        self.assertEqual({z["properties"]["side_of_road"] for z in zones}, {"left", "right"})
        self.assertEqual({z["properties"]["sample_offset_m"] for z in zones}, {30.0, 60.0})

    def test_short_runs_are_omitted(self):
        zones = analyze_ahun_corridor.group_candidate_runs(
            [sample(0, 0), sample(1, 20), sample(2, 40)], min_points=4
        )
        self.assertEqual(zones, [])

    def test_gap_splits_runs(self):
        zones = analyze_ahun_corridor.group_candidate_runs(
            [sample(0, 0), sample(1, 20), sample(2, 40), sample(10, 400),
             sample(11, 420), sample(12, 440), sample(13, 460)],
            min_points=3,
        )
        self.assertEqual(len(zones), 2)
        self.assertEqual(zones[0]["properties"]["route_point_start"], 0)
        self.assertEqual(zones[1]["properties"]["route_point_start"], 10)


if __name__ == "__main__":
    unittest.main()
