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
    assert data["schema_version"] == 3
    assert len(data["sources"]) >= 25, "expected official and expanded paper sources"
    assert not data["failures"], f"source failures: {data['failures']}"
    assert len(data["records"]) >= 1300
    benchmark_ids = {item["id"] for item in data["benchmarks"]}
    assert {"calvin", "libero", "simpler", "robomme", "rmbench", "robotwin2", "worldarena", "pi07_xembodiment"} <= benchmark_ids
    source_types = {source["source_type"] for source in data["sources"]}
    assert source_types == {"official-live", "paper-reported"}
    assert all(source.get("year") for source in data["sources"] if source["source_type"] == "paper-reported")
    keys = set()
    for record in data["records"]:
        assert 0 <= record["score_100"] <= 100
        assert 0 <= record["rank_percentile"] <= 100
        assert record["score_formula"]
        assert record["rank"] >= 1
        assert record["official_url"].startswith("http")
        assert record["evidence_type"] in source_types
        assert record["ranking_scope"]
        if record["evidence_type"] == "paper-reported":
            assert record["paper"]["arxiv_id"]
            assert record["paper"]["location"]
            assert record["paper"]["extraction_status"] == "visually-verified"
            assert record["protocol"]
            assert record["comparability_note"]
        key = (record["ranking_scope"], record["benchmark"], record["track"], record["model"])
        assert key not in keys, f"duplicate record: {key}"
        keys.add(key)
    print(f"validated {len(data['records'])} records and {len(data['meta_leaderboard'])} canonical models")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
