"""Offline tests for the unplaced Ahun roadside art kit."""

import unittest

import build_ahun_roadside_kit


class RoadsideKitTests(unittest.TestCase):
    def test_asset_specs_are_valid(self):
        self.assertTrue(build_ahun_roadside_kit.validate_asset_specs())

    def test_every_asset_is_explicitly_an_art_assumption(self):
        for spec in build_ahun_roadside_kit.ASSET_SPECS.values():
            self.assertEqual(spec["evidence_class"], "art_assumption")

    def test_kit_contains_seven_distinct_module_families(self):
        self.assertEqual(len(build_ahun_roadside_kit.ASSET_SPECS), 7)
        self.assertIn("reflector tabs", build_ahun_roadside_kit.ASSET_SPECS["guardrail_proxy_4m"]["components"])
        self.assertIn("panel joints", build_ahun_roadside_kit.ASSET_SPECS["concrete_retaining_wall_4m"]["components"])
        self.assertIn("inner bed", build_ahun_roadside_kit.ASSET_SPECS["drainage_channel_4m"]["components"])

    def test_rock_modules_are_closed_and_have_valid_scale(self):
        for seed, dims in ((41, (3.2, 2.4, 2.1)), (73, (2.0, 1.6, 1.35))):
            mesh = build_ahun_roadside_kit.build_rock_outcrop(
                seed=seed, width=dims[0], depth=dims[1], height=dims[2]
            )
            self.assertTrue(mesh.is_watertight)
            self.assertTrue(mesh.is_winding_consistent)
            self.assertTrue(all(abs(float(mesh.extents[i]) - dims[i]) < dims[i] * 0.35
                                for i in range(3)))

    def test_rock_assets_remain_unplaced_art_assumptions(self):
        for key in ("fractured_rock_outcrop_3m", "rock_boulder_2m"):
            spec = build_ahun_roadside_kit.ASSET_SPECS[key]
            self.assertEqual(spec["evidence_class"], "art_assumption")
            self.assertIn("not", spec["description"])

    def test_large_rock_slope_is_closed_and_bounded(self):
        mesh = build_ahun_roadside_kit.build_rock_slope_segment(seed=109)
        self.assertTrue(mesh.is_watertight)
        self.assertTrue(mesh.is_winding_consistent)
        self.assertGreater(float(mesh.volume), 0.0)
        self.assertAlmostEqual(float(mesh.extents[0]), 12.0, delta=1.0)
        self.assertAlmostEqual(float(mesh.extents[1]), 5.0, delta=0.5)
        self.assertGreater(float(mesh.extents[2]), 4.0)
        self.assertLessEqual(float(mesh.extents[2]), 6.0)

    def test_invalid_dimensions_are_rejected(self):
        invalid = {
            "bad_asset": {
                "evidence_class": "art_assumption",
                "dimensions_m": [4.0, 0.0, 1.0],
            }
        }
        with self.assertRaises(ValueError):
            build_ahun_roadside_kit.validate_asset_specs(invalid)

    def test_unverified_provenance_is_rejected(self):
        invalid = {
            "bad_asset": {
                "evidence_class": "map_reference",
                "dimensions_m": [4.0, 0.5, 1.0],
            }
        }
        with self.assertRaises(ValueError):
            build_ahun_roadside_kit.validate_asset_specs(invalid)


if __name__ == "__main__":
    unittest.main()
