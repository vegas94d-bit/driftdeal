"""Offline tests for the unplaced Ahun vegetation prototype library."""

import unittest

import build_ahun_vegetation_kit


class VegetationKitTests(unittest.TestCase):
    def test_specs_are_valid(self):
        self.assertTrue(build_ahun_vegetation_kit.validate_specs())

    def test_four_prototype_families_exist(self):
        self.assertEqual(len(build_ahun_vegetation_kit.ASSET_SPECS), 4)
        self.assertIn("mountain_conifer_tall", build_ahun_vegetation_kit.ASSET_SPECS)
        self.assertIn("mountain_conifer_small", build_ahun_vegetation_kit.ASSET_SPECS)
        self.assertIn("broadleaf_tree", build_ahun_vegetation_kit.ASSET_SPECS)
        self.assertIn("roadside_shrub", build_ahun_vegetation_kit.ASSET_SPECS)

    def test_all_prototypes_remain_art_assumptions(self):
        for spec in build_ahun_vegetation_kit.ASSET_SPECS.values():
            self.assertEqual(spec["evidence_class"], "art_assumption")

    def test_invalid_height_is_rejected(self):
        invalid = {"bad_tree": {"height_m": 0, "evidence_class": "art_assumption"}}
        with self.assertRaises(ValueError):
            build_ahun_vegetation_kit.validate_specs(invalid)

    def test_unverified_provenance_is_rejected(self):
        invalid = {"bad_tree": {"height_m": 4, "evidence_class": "map_reference"}}
        with self.assertRaises(ValueError):
            build_ahun_vegetation_kit.validate_specs(invalid)


if __name__ == "__main__":
    unittest.main()
