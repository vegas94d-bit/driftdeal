import unittest

import numpy as np
import trimesh

from export_ahun_physics_surface import (
    build_uniform_grid,
    extract_top_triangles,
)


class PhysicsSurfaceExportTests(unittest.TestCase):
    def test_extracts_only_upward_facing_triangles(self):
        vertices = np.asarray([
            [0, 0, 1], [2, 0, 1], [2, 2, 1], [0, 2, 1],
            [0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0],
        ], dtype=float)
        faces = np.asarray([
            [0, 1, 2], [0, 2, 3],  # upward-facing top
            [4, 6, 5], [4, 7, 6],  # downward-facing bottom
        ])
        mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
        triangles, normals = extract_top_triangles([mesh])
        self.assertEqual(len(triangles), 2)
        self.assertTrue(np.all(normals[:, 2] >= 0.5))
        self.assertTrue(np.allclose(triangles[:, :, 2], 1.0))

    def test_uniform_grid_indexes_triangle_bounds(self):
        triangles = np.asarray([
            [[0, 0, 0], [7, 0, 0], [0, 7, 0]],
            [[16, 0, 0], [17, 0, 0], [16, 1, 0]],
        ], dtype=float)
        keys, offsets, indices = build_uniform_grid(triangles, cell_size_m=8.0)
        self.assertEqual(keys.tolist(), [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]])
        self.assertEqual(offsets[0], 0)
        self.assertEqual(offsets[-1], len(indices))
        first_cell = indices[offsets[0]:offsets[1]]
        self.assertIn(0, first_cell)
        last_cell = indices[offsets[-2]:offsets[-1]]
        self.assertIn(1, last_cell)

    def test_rejects_empty_surface(self):
        empty = trimesh.Trimesh(
            vertices=np.zeros((0, 3)), faces=np.zeros((0, 3), dtype=int),
            process=False,
        )
        with self.assertRaisesRegex(ValueError, "No valid upward-facing"):
            extract_top_triangles([empty])


if __name__ == "__main__":
    unittest.main()
