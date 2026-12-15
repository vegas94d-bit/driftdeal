import unittest
import numpy as np
from validate_ahun_surface_clearance import (
    attribute_generated_stations,
    sample_piecewise_triangles,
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
