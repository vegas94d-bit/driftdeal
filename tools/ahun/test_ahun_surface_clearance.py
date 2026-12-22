import unittest
import numpy as np
from validate_ahun_surface_clearance import (
    attribute_generated_stations,
    sample_piecewise_triangles,
    summarize_clearance_by_station,
)


class PiecewiseTriangleSamplerTests(unittest.TestCase):
    def test_first_triangle_plane(self):
        z = np.array([[0.0, 2.0], [4.0, 99.0]])
        values, valid = sample_piecewise_triangles(z, np.array([0.2]), np.array([0.3]))
        self.assertTrue(valid[0])
        self.assertAlmostEqual(values[0], 1.4)

    def test_second_triangle_plane(self):
        z = np.array([[0.0, 2.0], [4.0, 6.0]])
        values, valid = sample_piecewise_triangles(z, np.array([0.8]), np.array([0.7]))
        self.assertTrue(valid[0])
        self.assertAlmostEqual(values[0], 4.6)

    def test_attributes_samples_to_nearest_generated_station(self):
        profile = np.array([[0.0, 0.0], [10.0, 0.0], [20.0, 0.0]])
        samples = np.array([[8.0, 1.0], [18.0, -2.0]])
        distances, indices = attribute_generated_stations(samples, profile)
        np.testing.assert_array_equal(indices, np.array([1, 2]))
        np.testing.assert_allclose(distances, np.array([np.sqrt(5.0), np.sqrt(8.0)]))

    def test_summarizes_clearance_by_station_and_side(self):
        profile = np.array([[0.0, 0.0], [10.0, 0.0], [20.0, 0.0]])
        station_profile = [
            {"station_index": i, "chainage_m": i * 10.0,
             "raw_dtm_crossfall_deg": 15.0 if i == 0 else 0.0,
             "applied_bank_deg": 12.0 if i == 0 else 0.0,
             "banking_clamped": i == 0}
            for i in range(3)
        ]
        points = np.array([[2.0, 2.0, 1.0], [2.0, -1.0, 2.0]])
        result = summarize_clearance_by_station(
            points, np.array([-0.2, 0.1]), profile, station_profile
        )
        self.assertEqual(len(result), 2)
        self.assertEqual({item["side"] for item in result}, {"left", "right"})
        left = next(item for item in result if item["side"] == "left")
        self.assertEqual(left["station_index"], 0)
        self.assertEqual(left["samples_below_minus_1cm"], 1)
        self.assertTrue(left["banking_clamped"])
        self.assertAlmostEqual(left["clearance_min_m"], -0.2)

    def test_rejects_invalid_station_profile(self):
        with self.assertRaisesRegex(ValueError, "at least two stations"):
            attribute_generated_stations(np.array([[0.0, 0.0]]), np.array([[0.0, 0.0]]))

    def test_rejects_samples_outside_complete_cells(self):
        z = np.zeros((3, 3))
        values, valid = sample_piecewise_triangles(z, np.array([-0.1, 2.0]), np.array([0.5, 1.0]))
        self.assertFalse(valid.any())
        self.assertTrue(np.isnan(values).all())


if __name__ == "__main__":
    unittest.main()
