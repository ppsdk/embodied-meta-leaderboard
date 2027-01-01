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
        self.assertEqual(len(sources), 22)
        self.assertGreaterEqual(len(records), 980)
        self.assertEqual({record["benchmark"] for record in records}, {"calvin", "libero", "simpler", "rmbench", "robotwin2", "pi07_xembodiment"})
        self.assertTrue(all(record["evidence_type"] == "paper-reported" for record in records))
        models = {record["model"] for record in records}
        for model in {"OpenVLA", "π0", "π0.5", "π0.7", "π0-FAST", "Fast-WAM", "LingBot-VA", "LingBot-VA 2.0", "Motus", "ST-WAM", "DSWAM", "OA-WAM", "Light-WAM", "HiMem-WAM", "SmolVLA", "GR00T N1", "VLA-Thinker"}:
            self.assertIn(model, models)
        self.assertTrue(any(record["model"] == "Fast-WAM" and record["category"] == "WAM" for record in records))
        self.assertTrue(any(record["model"] == "LingBot-VA 2.0" and record["source_id"] == "arxiv-2607.08639v2" for record in records))
        self.assertTrue(any(record["model"] == "π0.7" and record["benchmark"] == "pi07_xembodiment" for record in records))
        self.assertTrue(any(source.get("reporting_role") == "secondary-survey" for source in sources))
        self.assertTrue(any(record.get("is_summary") for record in records))
        self.assertIn("Mem-0", models)
        for model in {"ChainVLA", "Chronos", "DiM-WAM", "Goal2Skill", "WLA-0"}:
            self.assertIn(model, models)
        self.assertTrue(any(record["model"] == "HiMem-WAM" and record["benchmark"] == "rmbench" for record in records))
        self.assertTrue(any(record["model"] == "ChainVLA" and record.get("exclude_from_ranking") for record in records))

    def test_airdive_libero_base(self):
        records, _ = module.load_paper_sources()
        rows = [r for r in records if r["source_id"] == "arxiv-2612.47757v1"]
        self.assertEqual(len(rows), 5)
        self.assertTrue(all(r["benchmark"] == "libero" and r["category"] == "Policy" for r in rows))
        self.assertEqual([r["primary_value"] for r in rows], [99.2, 99.2, 95.0, 87.6, 95.25])
        self.assertEqual([r["track"] for r in rows if r["is_summary"]], ["airdive_average"])

    def test_robomme_parser_and_suite_aggregation(self):
        html = '''<script>var RESULTS = {
          "task_suites": {
            "Counting": ["count"],
            "Permanence": ["stay"],
            "Reference": ["refer"],
            "Imitation": ["imitate"]
          },
          "models": [{
            "name": "Example",
            "organization": "Lab",
            "memory": "External",
            "baseline": false,
            "tasks": {"count": 0.2, "stay": 0.4, "refer": 0.6, "imitate": 0.8}
          }]
        };</script>'''
        payload = module.parse_robomme_results(html)
        records = module.robomme_records(payload)
        self.assertEqual(len(records), 5)
        by_track = {record["track"]: record for record in records}
        self.assertAlmostEqual(by_track["overall"]["primary_value"], 0.5)
        self.assertAlmostEqual(by_track["counting"]["primary_value"], 0.2)
        self.assertFalse(by_track["overall"]["exclude_from_ranking"])

    def test_paper_and_live_ranking_scopes_are_separate(self):
        records = [
            {"benchmark": "x", "track": "same", "model": "A", "primary_value": 1, "primary_unit": "%", "ranking_scope": "live"},
            {"benchmark": "x", "track": "same", "model": "B", "primary_value": 2, "primary_unit": "%", "ranking_scope": "paper"},
        ]
        module.add_ranks(records)
        self.assertEqual([record["rank"] for record in records], [1, 1])

    def test_score_mapping(self):
        score, _ = module.score_record({"benchmark": "libero", "primary_value": 0.75, "primary_unit": "0-1", "primary_metric": "AUC"})
        self.assertEqual(score, 75.0)
        score, _ = module.score_record({"benchmark": "calvin", "primary_value": 4.5, "primary_unit": "steps", "primary_metric": "Average length"})
        self.assertEqual(score, 90.0)
        with self.assertRaises(module.SourceError):
            module.score_record({"benchmark": "libero", "primary_value": 101, "primary_unit": "%", "primary_metric": "Success rate"})


if __name__ == "__main__":
    unittest.main()
