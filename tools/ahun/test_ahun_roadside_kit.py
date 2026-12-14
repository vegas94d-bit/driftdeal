"""Offline tests for the unplaced Ahun roadside art kit."""

import unittest

import build_ahun_roadside_kit


class RoadsideKitTests(unittest.TestCase):
    def test_asset_specs_are_valid(self):
        self.assertTrue(build_ahun_roadside_kit.validate_asset_specs())

    def test_every_asset_is_explicitly_an_art_assumption(self):
        for spec in build_ahun_roadside_kit.ASSET_SPECS.values():
            self.assertEqual(spec["evidence_class"], "art_assumption")

    def test_kit_contains_four_distinct_module_families(self):
        self.assertEqual(len(build_ahun_roadside_kit.ASSET_SPECS), 4)
        self.assertIn("reflector tabs", build_ahun_roadside_kit.ASSET_SPECS["guardrail_proxy_4m"]["components"])
        self.assertIn("panel joints", build_ahun_roadside_kit.ASSET_SPECS["concrete_retaining_wall_4m"]["components"])
        self.assertIn("inner bed", build_ahun_roadside_kit.ASSET_SPECS["drainage_channel_4m"]["components"])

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
