import unittest
from unittest import mock
from pathlib import Path
from tempfile import TemporaryDirectory
import urllib.error

from build_ahun_from_gpx import download_gpx, load_gpx_source


class DownloadGpxTests(unittest.TestCase):
    def test_retries_transient_network_error_then_succeeds(self):
        response = mock.MagicMock()
        response.__enter__.return_value.read.return_value = b"<gpx/>"
        with mock.patch(
            "build_ahun_from_gpx.urllib.request.urlopen",
            side_effect=[urllib.error.URLError("temporary timeout"), response],
        ) as urlopen, mock.patch("build_ahun_from_gpx.time.sleep") as sleep:
            payload = download_gpx("https://example.test/track.gpx", attempts=3)
        self.assertEqual(payload, b"<gpx/>")
        self.assertEqual(urlopen.call_count, 2)
        sleep.assert_called_once_with(1)

    def test_raises_clear_error_after_retry_budget(self):
        with mock.patch(
            "build_ahun_from_gpx.urllib.request.urlopen",
            side_effect=TimeoutError("network timeout"),
        ) as urlopen, mock.patch("build_ahun_from_gpx.time.sleep") as sleep:
            with self.assertRaisesRegex(RuntimeError, "after 2 attempts"):
                download_gpx("https://example.test/track.gpx", attempts=2)
        self.assertEqual(urlopen.call_count, 2)
        sleep.assert_called_once_with(1)

    def test_does_not_retry_permanent_http_error(self):
        error = urllib.error.HTTPError(
            "https://example.test/track.gpx", 404, "not found", {}, None
        )
        with mock.patch(
            "build_ahun_from_gpx.urllib.request.urlopen", side_effect=error
        ) as urlopen, mock.patch("build_ahun_from_gpx.time.sleep") as sleep:
            with self.assertRaises(urllib.error.HTTPError):
                download_gpx("https://example.test/track.gpx", attempts=3)
        urlopen.assert_called_once()
        sleep.assert_not_called()

    def test_rejects_zero_attempts(self):
        with self.assertRaisesRegex(ValueError, "at least 1"):
            download_gpx(attempts=0)


    def test_uses_valid_cached_source_when_live_download_fails(self):
        valid_gpx = (
            b'<gpx><trk><trkseg>' +
            b''.join(
                f'<trkpt lat="43.54" lon="{39.80 + i * 0.0001}"><ele>100</ele></trkpt>'.encode()
                for i in range(20)
            ) +
            b'</trkseg></trk></gpx>'
        )
        with TemporaryDirectory() as directory:
            cache = Path(directory) / "source.gpx"
            cache.write_bytes(valid_gpx)
            with mock.patch(
                "build_ahun_from_gpx.download_gpx",
                side_effect=RuntimeError("source offline"),
            ):
                payload, method = load_gpx_source(cache)
        self.assertEqual(payload, valid_gpx)
        self.assertEqual(method, "cached_source")

    def test_live_source_is_validated_and_cached(self):
        valid_gpx = (
            b'<gpx><trk><trkseg>' +
            b''.join(
                f'<trkpt lat="43.54" lon="{39.80 + i * 0.0001}"><ele>100</ele></trkpt>'.encode()
                for i in range(20)
            ) +
            b'</trkseg></trk></gpx>'
        )
        with TemporaryDirectory() as directory:
            cache = Path(directory) / "nested" / "source.gpx"
            with mock.patch("build_ahun_from_gpx.download_gpx", return_value=valid_gpx):
                payload, method = load_gpx_source(cache)
            self.assertEqual(cache.read_bytes(), valid_gpx)
        self.assertEqual(payload, valid_gpx)
        self.assertEqual(method, "live_download")

    def test_fails_when_source_and_cache_are_unavailable(self):
        with TemporaryDirectory() as directory:
            cache = Path(directory) / "missing.gpx"
            with mock.patch(
                "build_ahun_from_gpx.download_gpx",
                side_effect=RuntimeError("source offline"),
            ):
                with self.assertRaisesRegex(RuntimeError, "no cached source exists"):
                    load_gpx_source(cache)


if __name__ == "__main__":
    unittest.main()
