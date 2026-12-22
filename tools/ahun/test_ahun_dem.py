"""Tests for the high-resolution DEM intake validator."""
import tempfile
import unittest
from pathlib import Path
import numpy as np
import rasterio
from rasterio.transform import from_origin
from validate_ahun_dem import inspect_dem

class DemIntakeTests(unittest.TestCase):
    def write_dem(self, path, *, crs="EPSG:32637", pixel=2.0, nodata=None, fill=350.0):
        data = np.full((20, 30), fill, dtype=np.float32)
        if nodata is not None:
            data[0, 0] = nodata
        with rasterio.open(path, "w", driver="GTiff", height=20, width=30,
                           count=1, dtype="float32", crs=crs,
                           transform=from_origin(500000, 4820000, pixel, pixel),
                           nodata=nodata) as ds:
            ds.write(data, 1)

    def test_accepts_metric_dem_and_reports_native_gsd(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "local_dem.tif"
            self.write_dem(path, pixel=1.5)
            report = inspect_dem(path)
        self.assertEqual(report["status"], "accepted_for_review")
        self.assertAlmostEqual(report["ground_sampling_distance_m"], 1.5)
        self.assertFalse(report["pixel_data_modified"])
        self.assertFalse(report["resampled_or_upsampled"])
        self.assertEqual(report["crs"], "EPSG:32637")

    def test_rejects_geographic_crs(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "degrees.tif"
            self.write_dem(path, crs="EPSG:4326")
            with self.assertRaisesRegex(ValueError, "must be projected"):
                inspect_dem(path)

    def test_rejects_coarse_dem(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "coarse.tif"
            self.write_dem(path, pixel=30.0)
            with self.assertRaisesRegex(ValueError, "outside the accepted"):
                inspect_dem(path)

    def test_rejects_excessive_nodata(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "nodata.tif"
            data = np.full((20, 30), -9999, dtype=np.float32)
            data[5:, :] = 300.0
            with rasterio.open(path, "w", driver="GTiff", height=20, width=30,
                               count=1, dtype="float32", crs="EPSG:32637",
                               transform=from_origin(500000, 4820000, 2, 2),
                               nodata=-9999) as ds:
                ds.write(data, 1)
            with self.assertRaisesRegex(ValueError, "valid coverage"):
                inspect_dem(path)

    def test_rejects_implausible_elevation_range(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bad_elevation.tif"
            self.write_dem(path, fill=12000.0)
            with self.assertRaisesRegex(ValueError, "Elevation range"):
                inspect_dem(path)

    def test_rejects_missing_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError):
                inspect_dem(Path(tmp) / "missing.tif")

if __name__ == "__main__":
    unittest.main()
