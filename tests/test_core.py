import importlib.util
import unittest
from pathlib import Path


MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "update_data.py"
SPEC = importlib.util.spec_from_file_location("update_data", MODULE_PATH)
module = importlib.util.module_from_spec(SPEC)
assert SPEC.loader
SPEC.loader.exec_module(module)


class CoreTests(unittest.TestCase):
    def test_parse_number(self):
        self.assertEqual(module.parse_number("55.24%"), 55.24)
        self.assertIsNone(module.parse_number("-"))

    def test_alias_normalization(self):
        aliases = {module.normalize_key("pi0"): "π0"}
        self.assertEqual(module.canonical_model("Pi-0", aliases), "π0")

    def test_worldarena_perception_score(self):
        record = module.worldarena_record(
            {"Model": "Example", "Metrics": {"A": 0.5, "B": 0.7}},
            "perception",
            "worldarena-results/Example.json",
        )
        self.assertEqual(record["primary_value"], 60.0)

    def test_semantic_snapshot_ignores_timestamps(self):
        left = {"generated_at": "one", "sources": [{"id": "x", "fetched_at": "one"}], "records": [1]}
        right = {"generated_at": "two", "sources": [{"id": "x", "fetched_at": "two"}], "records": [1]}
        self.assertEqual(module.semantic_snapshot(left), module.semantic_snapshot(right))

    def test_local_paper_manifests(self):
        records, sources = module.load_paper_sources()
        self.assertEqual(len(sources), 3)
        self.assertGreaterEqual(len(records), 80)
        self.assertEqual({record["benchmark"] for record in records}, {"libero", "simpler", "robotwin2"})
        self.assertTrue(all(record["evidence_type"] == "paper-reported" for record in records))

    def test_paper_and_live_ranking_scopes_are_separate(self):
        records = [
            {"benchmark": "x", "track": "same", "model": "A", "primary_value": 1, "ranking_scope": "live"},
            {"benchmark": "x", "track": "same", "model": "B", "primary_value": 2, "ranking_scope": "paper"},
        ]
        module.add_ranks(records)
        self.assertEqual([record["rank"] for record in records], [1, 1])


if __name__ == "__main__":
    unittest.main()
