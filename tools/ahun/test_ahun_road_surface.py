"""Tests for the engine-neutral procedural road surface geometry."""
import unittest
import numpy as np

from build_ahun_road_surface import (build_road_surface_mesh, resample_centerline,
                                      build_roadside_shoulder_meshes,
                                      _first_self_intersection)


class RoadSurfaceMeshTests(unittest.TestCase):
    def setUp(self):
        self.path = np.array([
            [0.0, 0.0, 10.0],
            [10.0, 0.0, 11.0],
            [20.0, 5.0, 13.0],
            [30.0, 10.0, 15.0],
        ])

    def test_adaptive_resampling_caps_segment_length_and_preserves_endpoints(self):
        path = np.array([[0.0, 0.0, 1.0], [25.0, 0.0, 6.0], [25.0, 5.0, 7.0]])
        dense = resample_centerline(path, max_segment_length_m=8.0)
        lengths = np.linalg.norm(np.diff(dense[:, :2], axis=0), axis=1)
        self.assertLessEqual(float(np.max(lengths)), 8.0 + 1e-9)
        np.testing.assert_allclose(dense[0], path[0])
        np.testing.assert_allclose(dense[-1], path[-1])
        self.assertGreater(len(dense), len(path))
        with self.assertRaises(ValueError):
            resample_centerline(path, max_segment_length_m=0.0)

    def test_builds_closed_slab_with_parametric_cross_section(self):
        mesh = build_road_surface_mesh(self.path, width_m=6.0, crown_m=0.03)
        self.assertTrue(mesh.is_watertight)
        self.assertGreater(mesh.volume, 0.0)
        self.assertEqual(mesh.metadata["cross_samples"], 5)
        self.assertAlmostEqual(mesh.metadata["width_profile_m"][0], 6.0)

    def test_mesh_reports_positive_triangle_areas_and_finite_quality(self):
        mesh = build_road_surface_mesh(self.path, width_m=6.0, crown_m=0.0)
        self.assertGreater(mesh.metadata["minimum_triangle_area_m2"], 0.0)
        self.assertTrue(np.isfinite(mesh.metadata["maximum_triangle_aspect_indicator"]))
        self.assertGreaterEqual(mesh.metadata["maximum_triangle_aspect_indicator"], 1.0)

    def test_separate_left_and_right_shoulder_slabs_are_watertight(self):
        shoulders = build_roadside_shoulder_meshes(
            self.path, road_width_m=6.5, shoulder_width_m=1.25,
            outer_drop_m=0.12, thickness_m=0.12,
        )
        self.assertEqual(set(shoulders), {"left", "right"})
        for side, mesh in shoulders.items():
            self.assertTrue(mesh.is_watertight)
            self.assertGreater(mesh.volume, 0.0)
            self.assertEqual(mesh.metadata["shoulder_side"], side)
            self.assertAlmostEqual(mesh.metadata["shoulder_width_m"], 1.25)
            self.assertEqual(mesh.metadata["dimensions_status"], "art_blockout_assumption")

    def test_shoulder_omits_only_tight_hairpin_side_when_no_clearance_exists(self):
        tight_hairpin = np.array([
            [0.0, 0.0, 10.0],
            [20.0, 0.0, 10.0],
            [20.0, 2.4, 10.0],
            [0.0, 2.4, 10.0],
        ])
        shoulders = build_roadside_shoulder_meshes(
            tight_hairpin, road_width_m=2.0, shoulder_width_m=0.5,
            outer_drop_m=0.12, thickness_m=0.12,
        )
        self.assertIsNone(shoulders["left"])
        self.assertIsNotNone(shoulders["right"])
        self.assertTrue(shoulders["right"].is_watertight)
        self.assertGreater(shoulders["right"].metadata["mesh_piece_count"], 0)

    def test_shoulder_outer_edge_conforms_to_sampled_terrain(self):
        flat_path = self.path.copy()
        flat_path[:, 2] = 10.0
        shoulders = build_roadside_shoulder_meshes(
            flat_path, road_width_m=6.5, shoulder_width_m=1.25,
            outer_drop_m=0.12, thickness_m=0.12,
            outer_elevation_sampler=lambda xy: np.full(len(xy), 10.4),
        )
        for side, mesh in shoulders.items():
            self.assertTrue(mesh.metadata["terrain_conformed"])
            self.assertAlmostEqual(mesh.metadata["maximum_crossfall_deg"], np.degrees(np.arctan(0.4 / 1.25)))
            top = mesh.vertices[:len(flat_path) * 3].reshape(len(flat_path), 3, 3)
            if side == "left":
                np.testing.assert_allclose(top[:, 0, 2], 10.0, atol=1e-8)
                np.testing.assert_allclose(top[:, -1, 2], 10.4, atol=1e-8)
            else:
                np.testing.assert_allclose(top[:, 0, 2], 10.4, atol=1e-8)
                np.testing.assert_allclose(top[:, -1, 2], 10.0, atol=1e-8)

    def test_shoulder_rejects_terrain_crossfall_above_supported_limit(self):
        flat_path = self.path.copy()
        flat_path[:, 2] = 10.0
        with self.assertRaisesRegex(ValueError, "crossfall exceeds 25 degrees"):
            build_roadside_shoulder_meshes(
                flat_path, outer_elevation_sampler=lambda xy: np.full(len(xy), 11.0)
            )

    def test_variable_width_and_bank_profiles_are_preserved(self):
        widths = np.array([6.0, 6.2, 6.5, 7.0])
        banks = np.deg2rad([0.0, 2.0, 4.0, 1.0])
        mesh = build_road_surface_mesh(self.path, width_m=widths, bank_rad=banks)
        self.assertTrue(mesh.is_watertight)
        np.testing.assert_allclose(mesh.metadata["width_profile_m"], widths)
        np.testing.assert_allclose(mesh.metadata["banking_profile_rad"], banks)

    def test_banking_changes_crossfall_and_rejects_nonfinite_dimensions(self):
        angle = np.deg2rad(4.0)
        mesh = build_road_surface_mesh(
            self.path[:2], width_m=6.0, bank_rad=angle, crown_m=0.0
        )
        top = mesh.vertices[:10].reshape(2, 5, 3)
        expected = np.tan(angle) * 6.0
        np.testing.assert_allclose(top[0, -1, 2] - top[0, 0, 2], expected, atol=1e-8)
        with self.assertRaises(ValueError):
            build_road_surface_mesh(self.path, thickness_m=float("nan"))
        with self.assertRaises(ValueError):
            build_road_surface_mesh(self.path, cross_samples=4.0)

    def test_zero_crown_and_zero_roughness_keep_centerline_height(self):
        mesh = build_road_surface_mesh(self.path, crown_m=0.0, roughness_m=0.0)
        top = mesh.vertices[:len(self.path) * 5].reshape(len(self.path), 5, 3)
        np.testing.assert_allclose(top[:, 2, 2], self.path[:, 2], atol=1e-8)

    def test_closed_footprint_check_does_not_flag_normal_open_road(self):
        mesh = build_road_surface_mesh(self.path, width_m=6.0, crown_m=0.0)
        self.assertTrue(mesh.is_watertight)

    def test_sweep_intersection_check_handles_long_non_crossing_path(self):
        path = np.column_stack((
            np.arange(4000, dtype=float),
            np.zeros(4000, dtype=float),
        ))
        self.assertIsNone(_first_self_intersection(path, closed=False))

    def test_rejects_inner_edge_fold_on_tight_hairpin(self):
        hairpin = np.array([
            [0.0, 0.0, 0.0],
            [10.0, 0.0, 0.0],
            [10.0, 2.0, 0.0],
            [0.0, 2.0, 0.0],
        ])
        with self.assertRaisesRegex(ValueError, "road footprint self-intersects"):
            build_road_surface_mesh(hairpin, width_m=6.0, crown_m=0.0)

    def test_seeded_visual_roughness_is_deterministic(self):
        a = build_road_surface_mesh(self.path, roughness_m=0.004, seed=12)
        b = build_road_surface_mesh(self.path, roughness_m=0.004, seed=12)
        np.testing.assert_allclose(a.vertices, b.vertices)

    def test_rejects_duplicate_consecutive_centerline_stations(self):
        broken = self.path.copy()
        broken[2, :2] = broken[1, :2]
        with self.assertRaisesRegex(ValueError, "duplicate consecutive centerline stations"):
            build_road_surface_mesh(broken)

    def test_rejects_invalid_width_and_degenerate_tangent(self):
        with self.assertRaises(ValueError):
            build_road_surface_mesh(self.path, width_m=0.0)
        broken = self.path.copy()
        broken[1, :2] = broken[0, :2]
        with self.assertRaises(ValueError):
            build_road_surface_mesh(broken)


if __name__ == "__main__":
    unittest.main()
