#!/usr/bin/env python3
"""Discover the Copernicus GLO-30 tile covering the Big Akhun route.

OpenTopography documents a public S3-compatible bucket at:
  s3://raster/COP30/
This script lists keys and reports tiles intersecting the route's 1-degree cells.
It intentionally does not download or silently substitute elevation data.
"""
from __future__ import annotations

import json
import sys
from botocore import UNSIGNED
from botocore.config import Config
import boto3

ENDPOINT = "https://opentopography.s3.sdsc.edu"
BUCKET = "raster"
PREFIX = "COP30/"
TARGET_TOKENS = ("N43", "E039")


def main() -> int:
    client = boto3.client(
        "s3",
        endpoint_url=ENDPOINT,
        config=Config(signature_version=UNSIGNED, retries={"max_attempts": 5}),
        region_name="us-west-2",
    )
    paginator = client.get_paginator("list_objects_v2")
    matches: list[dict[str, object]] = []
    pages = 0
    for page in paginator.paginate(Bucket=BUCKET, Prefix=PREFIX):
        pages += 1
        for item in page.get("Contents", []):
            key = item["Key"]
            upper = key.upper()
            if all(token in upper for token in TARGET_TOKENS):
                matches.append({"key": key, "size_bytes": item["Size"]})

    report = {
        "dataset": "Copernicus GLO-30 DGED via OpenTopography",
        "bucket": f"s3://{BUCKET}/{PREFIX}",
        "pages_scanned": pages,
        "target_cells": ["N43", "E039"],
        "matches": matches,
        "status": "found" if matches else "not_found",
        "caveat": "Tile key discovery only; no DEM has been downloaded or validated yet.",
    }
    print(json.dumps(report, indent=2))
    if not matches:
        print("No matching N43/E039 tile found under COP30/. Inspect bucket layout before proceeding.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
