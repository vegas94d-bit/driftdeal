import tempfile
import unittest
from pathlib import Path

import numpy as np

from ahun_surface_query import TriangleSurface


class TriangleSurfaceQueryTests(unittest.TestCase):
    def make_surface(self, path: Path):
        np.savez_compressed(
            path,
            triangles=np.asarray([[[0, 0, 0], [4, 0, 4], [0, 4, 0]]], dtype=np.float32),
            normals=np.asarray([[0, -0.7071068, 0.7071068]], dtype=np.float32),
            grid_cell_keys=np.asarray([[0, 0]], dtype=np.int32),
            grid_cell_offsets=np.asarray([0, 1], dtype=np.int64),
            grid_triangle_indices=np.asarray([0], dtype=np.int32),
            grid_cell_size_m=np.asarray(8.0, dtype=np.float32),
        )

    def test_interpolates_height_and_normal(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "surface.npz"
            self.make_surface(path)
            hit = TriangleSurface(path).sample(1.0, 1.0)
        self.assertIsNotNone(hit)
        self.assertAlmostEqual(hit["height_m"], 1.0, places=6)
        self.assertTrue(hit["inside_road"])
        self.assertEqual(hit["material_id"], "asphalt_dry")
        self.assertAlmostEqual(np.linalg.norm(hit["normal_xyz"]), 1.0, places=6)

    def test_returns_none_outside_triangle_or_grid(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "surface.npz"
            self.make_surface(path)
            surface = TriangleSurface(path)
        self.assertIsNone(surface.sample(7.0, 7.0))
        self.assertIsNone(surface.sample(9.0, 1.0))

    def test_rejects_non_finite_query(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "surface.npz"
            self.make_surface(path)
            surface = TriangleSurface(path)
        with self.assertRaisesRegex(ValueError, "must be finite"):
            surface.sample(float("nan"), 0.0)


if __name__ == "__main__":
    unittest.main()
