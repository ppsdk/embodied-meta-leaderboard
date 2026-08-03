#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("path", nargs="?", type=Path, default=ROOT / "web" / "data" / "leaderboard.json")
    args = parser.parse_args()
    data = json.loads(args.path.read_text(encoding="utf-8"))
    assert data["schema_version"] == 1
    assert len(data["sources"]) >= 3, "expected all three official sources"
    assert not data["failures"], f"source failures: {data['failures']}"
    assert len(data["records"]) >= 30
    keys = set()
    for record in data["records"]:
        assert 0 <= record["normalized_score"] <= 100
        assert record["rank"] >= 1
        assert record["official_url"].startswith("http")
        key = (record["benchmark"], record["track"], record["model"])
        assert key not in keys, f"duplicate record: {key}"
        keys.add(key)
    print(f"validated {len(data['records'])} records and {len(data['meta_leaderboard'])} canonical models")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
