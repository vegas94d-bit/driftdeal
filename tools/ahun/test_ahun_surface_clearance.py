import unittest
import numpy as np
from validate_ahun_surface_clearance import sample_piecewise_triangles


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

    def test_rejects_samples_outside_complete_cells(self):
        z = np.zeros((3, 3))
        values, valid = sample_piecewise_triangles(z, np.array([-0.1, 2.0]), np.array([0.5, 1.0]))
        self.assertFalse(valid.any())
        self.assertTrue(np.isnan(values).all())


if __name__ == "__main__":
    unittest.main()
