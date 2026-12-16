import unittest
from unittest import mock
import urllib.error

from build_ahun_from_gpx import download_gpx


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


if __name__ == "__main__":
    unittest.main()
