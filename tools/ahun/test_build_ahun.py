"""Offline unit tests for the OSM graph builder; no network access required."""

import json
import unittest
from unittest.mock import MagicMock, patch
import urllib.error

import build_ahun
import build_ahun_from_gpx


class RoadGraphTests(unittest.TestCase):
    def setUp(self):
        self.osm = {
            "elements": [
                {"type": "node", "id": 1, "lat": 43.5400, "lon": 39.8000},
                {"type": "node", "id": 2, "lat": 43.5410, "lon": 39.8010},
                {"type": "node", "id": 3, "lat": 43.5420, "lon": 39.8020},
                {"type": "node", "id": 4, "lat": 43.5430, "lon": 39.8030},
                {"type": "way", "id": 10, "nodes": [1, 2],
                 "tags": {"highway": "tertiary", "oneway": "yes"}},
                {"type": "way", "id": 11, "nodes": [2, 3],
                 "tags": {"highway": "residential"}},
                {"type": "way", "id": 12, "nodes": [4, 3],
                 "tags": {"highway": "secondary", "oneway": "-1"}},
            ]
        }

    def test_haversine_zero_distance(self):
        self.assertAlmostEqual(
            build_ahun.haversine((43.5, 39.8), (43.5, 39.8)), 0.0, places=5
        )

    def test_oneway_forward_is_directed(self):
        _, graph, _ = build_ahun.build_graph(self.osm)
        self.assertEqual([neighbor for neighbor, _ in graph[1]], [2])
        self.assertNotIn(1, [neighbor for neighbor, _ in graph.get(2, [])])

    def test_oneway_minus_one_reverses_direction(self):
        _, graph, _ = build_ahun.build_graph(self.osm)
        # The way's node order is [4, 3]; oneway=-1 reverses it to 3 -> 4.
        self.assertIn(4, [neighbor for neighbor, _ in graph.get(3, [])])
        self.assertNotIn(3, [neighbor for neighbor, _ in graph.get(4, [])])

    def test_bidirectional_residential_link(self):
        _, graph, _ = build_ahun.build_graph(self.osm)
        self.assertIn(3, [neighbor for neighbor, _ in graph.get(2, [])])
        self.assertIn(2, [neighbor for neighbor, _ in graph.get(3, [])])

    def test_shortest_path_obeys_direction(self):
        _, graph, _ = build_ahun.build_graph(self.osm)
        self.assertEqual(build_ahun.shortest(graph, 1, 4), [1, 2, 3, 4])
        with self.assertRaises(RuntimeError):
            build_ahun.shortest(graph, 4, 1)

    def test_nearest_only_uses_graph_nodes(self):
        nodes, graph, _ = build_ahun.build_graph(self.osm)
        node_id, distance = build_ahun.nearest(nodes, graph, nodes[1])
        self.assertEqual(node_id, 1)
        self.assertEqual(distance, 0.0)

    def test_gpx_parser_reads_trackpoints_and_elevation(self):
        trackpoints = "".join(
            f'<trkpt lat="{43.5400 + i * 0.0001:.6f}" '
            f'lon="{39.8000 + i * 0.0001:.6f}"><ele>{120.5 + i}</ele></trkpt>'
            for i in range(20)
        )
        sample = (
            '<?xml version="1.0"?>'
            '<gpx xmlns="http://www.topografix.com/GPX/1/1">'
            f'<trk><trkseg>{trackpoints}</trkseg></trk></gpx>'
        ).encode()
        points = build_ahun_from_gpx.parse_gpx(sample)
        self.assertEqual(len(points), 20)
        self.assertEqual(points[0], [39.8, 43.54, 120.5])
        self.assertAlmostEqual(points[-1][2], 139.5)

    def test_gpx_parser_rejects_too_few_points(self):
        with self.assertRaises(ValueError):
            build_ahun_from_gpx.parse_gpx(
                b'<gpx><trk><trkseg><trkpt lat="1" lon="2"/></trkseg></trk></gpx>'
            )

    @patch("build_ahun.urllib.request.urlopen")
    def test_overpass_falls_back_to_second_endpoint(self, urlopen):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps(
            {"elements": [{"type": "node", "id": 1, "lat": 0, "lon": 0}]}
        ).encode()
        urlopen.side_effect = [urllib.error.URLError("primary unavailable"), response]

        result = build_ahun.fetch_osm()

        self.assertEqual(result["elements"][0]["id"], 1)
        self.assertEqual(urlopen.call_count, 2)
        self.assertIn("overpass.private.coffee", urlopen.call_args_list[1].args[0].full_url)


if __name__ == "__main__":
    unittest.main()
