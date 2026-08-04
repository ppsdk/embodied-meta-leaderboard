#!/usr/bin/env python3
"""Fetch official embodied-AI leaderboards and build one provenance-rich JSON file."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import os
import re
import statistics
import sys
import time
import unicodedata
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import quote

import requests
from bs4 import BeautifulSoup


ROOT = Path(__file__).resolve().parents[1]
ALIASES_PATH = ROOT / "config" / "model_aliases.json"
PAPER_DATA_DIR = ROOT / "data" / "papers"
DEFAULT_OUTPUT = ROOT / "web" / "data" / "leaderboard.json"

CALVIN_URL = "http://calvin.cs.uni-freiburg.de/"
ROBOTWIN_URL = "https://robotwin-platform.github.io/leaderboard"
ROBOMME_URL = "https://robomme.github.io/leaderboard.html"
WORLD_ARENA_SPACE = "WorldArena/WorldArena"
WORLD_ARENA_URL = "https://worldarena-worldarena.hf.space/"
HF_BASE = f"https://huggingface.co/spaces/{WORLD_ARENA_SPACE}"
HF_API = f"https://huggingface.co/api/spaces/{WORLD_ARENA_SPACE}"

USER_AGENT = (
    "EmbodiedMetaLeaderboard/0.1 "
    "(+https://github.com/your-org/embodied-meta-leaderboard; research indexer)"
)


class SourceError(RuntimeError):
    pass


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def parse_number(value: str) -> float | None:
    text = clean_text(value).replace("%", "")
    if not text or text in {"-", "—", "N/A", "nan"}:
        return None
    match = re.search(r"-?\d+(?:\.\d+)?", text)
    return float(match.group()) if match else None


def make_session(*, for_huggingface: bool = False) -> requests.Session:
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT, "Accept": "*/*"})
    if for_huggingface and os.environ.get("HF_PROXY"):
        proxy = os.environ["HF_PROXY"]
        session.proxies.update({"http": proxy, "https": proxy})
    return session


def request(session: requests.Session, url: str, *, timeout: int = 35) -> requests.Response:
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            response = session.get(url, timeout=timeout)
            response.raise_for_status()
            return response
        except requests.RequestException as exc:
            last_error = exc
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
    raise SourceError(f"GET failed after retries: {url}: {last_error}")


def normalize_key(name: str) -> str:
    text = unicodedata.normalize("NFKC", name).casefold()
    text = text.replace("π", "pi")
    return re.sub(r"[^a-z0-9]+", "", text)


def load_aliases() -> dict[str, str]:
    raw = json.loads(ALIASES_PATH.read_text(encoding="utf-8"))
    return {normalize_key(key): value for key, value in raw.items()}


def canonical_model(name: str, aliases: dict[str, str]) -> str:
    return aliases.get(normalize_key(name), clean_text(name))


def source_metadata(
    source_id: str,
    name: str,
    category: str,
    url: str,
    records: list[dict[str, Any]],
    notes: str,
    source_type: str = "official-live",
) -> dict[str, Any]:
    tracks = sorted({record["track"] for record in records})
    return {
        "id": source_id,
        "name": name,
        "category": category,
        "source_type": source_type,
        "official_url": url,
        "status": "ok",
        "records": len(records),
        "tracks": tracks,
        "fetched_at": utc_now(),
        "notes": notes,
    }


def load_paper_sources() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Expand repository-local, visually verified arXiv table transcriptions."""
    records: list[dict[str, Any]] = []
    sources: list[dict[str, Any]] = []
    manifests = sorted(PAPER_DATA_DIR.glob("*.json"))
    if not manifests:
        raise SourceError(f"No paper manifests found in {PAPER_DATA_DIR}")

    for path in manifests:
        manifest = json.loads(path.read_text(encoding="utf-8"))
        if manifest.get("schema_version") != 1:
            raise SourceError(f"Unsupported paper manifest schema: {path}")
        source = manifest["source"]
        if source.get("type") != "paper-reported":
            raise SourceError(f"Paper manifest has invalid source type: {path}")
        if source.get("extraction_status") != "visually-verified":
            raise SourceError(f"Paper manifest is not visually verified: {path}")

        source_records: list[dict[str, Any]] = []
        for group in manifest.get("result_groups", []):
            tracks = group["tracks"]
            for row in group["rows"]:
                values = row["values"]
                stderr = row.get("stderr")
                if len(values) != len(tracks) or (stderr is not None and len(stderr) != len(tracks)):
                    raise SourceError(f"Paper table width mismatch in {path}: {row['model']}")
                for index, track in enumerate(tracks):
                    value = values[index]
                    if value is None:
                        continue
                    if not isinstance(value, (int, float)) or not math.isfinite(float(value)):
                        raise SourceError(f"Invalid paper value in {path}: {row['model']} / {track['id']}")
                    metrics: dict[str, Any] = {group["metric"]: value}
                    if stderr is not None and stderr[index] is not None:
                        metrics["standard_error"] = stderr[index]
                    record = {
                        "benchmark": group["benchmark"],
                        "benchmark_name": group["benchmark_name"],
                        "category": row.get("category", source["category"]),
                        "track": track["id"],
                        "track_label": track["label"],
                        "is_summary": bool(track.get("summary", False)),
                        "model": row["model"],
                        "year": str(source["year"]),
                        "primary_metric": group["metric"],
                        "primary_value": value,
                        "primary_unit": group["unit"],
                        "metrics": metrics,
                        "official_url": source["url"],
                        "source_id": source["id"],
                        "source_file": path.relative_to(ROOT).as_posix(),
                        "evidence_type": "paper-reported",
                        "reporting_role": source.get("reporting_role", "primary-paper"),
                        "ranking_scope": f"paper-reported:{source['id']}:{group['location']}:{track['id']}",
                        "paper": {
                            "source_name": source["name"],
                            "arxiv_id": source["arxiv_id"],
                            "version": source["version"],
                            "title": source["title"],
                            "url": source["url"],
                            "pdf_url": source["pdf_url"],
                            "location": group["location"],
                            "extraction_status": source["extraction_status"],
                            "reporting_role": source.get("reporting_role", "primary-paper"),
                        },
                        "protocol": group["protocol"],
                        "comparability_note": group["comparability_note"],
                    }
                    for optional_field in ("embodied_pretraining", "is_proposed_method", "exclude_from_ranking", "ranking_group"):
                        if optional_field in row:
                            record[optional_field] = row[optional_field]
                    source_records.append(record)

        if not source_records:
            raise SourceError(f"Paper manifest produced no records: {path}")
        records.extend(source_records)
        sources.append(
            {
                "id": source["id"],
                "name": source["name"],
                "category": source["category"],
                "source_type": "paper-reported",
                "official_url": source["url"],
                "status": "verified",
                "records": len(source_records),
                "tracks": sorted({record["track"] for record in source_records}),
                "fetched_at": f"{source['extracted_at']}T00:00:00Z",
                "notes": source["notes"],
                "arxiv_id": source["arxiv_id"],
                "version": source["version"],
                "year": str(source["year"]),
                "title": source["title"],
                "source_file": path.relative_to(ROOT).as_posix(),
                "pdf_sha256": source["pdf_sha256"],
                "extraction_status": source["extraction_status"],
                "reporting_role": source.get("reporting_role", "primary-paper"),
            }
        )
    return records, sources


def fetch_calvin(session: requests.Session) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    response = request(session, CALVIN_URL)
    soup = BeautifulSoup(response.text, "html.parser")
    track_map = {
        "Train D → Test D": "train_d_test_d",
        "Train A, B, C, D → Test D": "train_abcd_test_d",
        "Train A, B, C → Test D": "train_abc_test_d",
    }
    records: list[dict[str, Any]] = []

    for heading in soup.find_all(["h2", "h3", "h4"]):
        label = clean_text(heading.get_text(" ", strip=True))
        if label not in track_map:
            continue
        table = heading.find_next("table")
        if table is None:
            continue
        for row in table.select("tbody tr"):
            cells = [clean_text(cell.get_text(" ", strip=True)) for cell in row.find_all(["th", "td"])]
            if len(cells) < 8:
                continue
            avg_len = parse_number(cells[-1])
            if avg_len is None:
                continue
            success_values = [parse_number(value) for value in cells[-6:-1]]
            official_model = cells[0]
            model_name = f"Baseline [{cells[1]}]" if official_model.casefold() == "baseline" else official_model
            records.append(
                {
                    "benchmark": "calvin",
                    "benchmark_name": "CALVIN",
                    "category": "VLA",
                    "track": track_map[label],
                    "track_label": label,
                    "model": model_name,
                    "official_model": official_model,
                    "input": cells[1],
                    "primary_metric": "Average completed instruction chain length",
                    "primary_value": avg_len,
                    "primary_unit": "steps",
                    "metrics": {
                        "success_1": success_values[0],
                        "success_2": success_values[1],
                        "success_3": success_values[2],
                        "success_4": success_values[3],
                        "success_5": success_values[4],
                        "average_length": avg_len,
                    },
                    "official_url": CALVIN_URL,
                }
            )

    if len(records) < 10:
        raise SourceError(f"CALVIN parser returned only {len(records)} records")
    meta = source_metadata(
        "calvin",
        "CALVIN",
        "VLA",
        CALVIN_URL,
        records,
        "Official long-horizon language-conditioned manipulation leaderboard.",
    )
    return records, meta


def fetch_robotwin(session: requests.Session) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    response = request(session, ROBOTWIN_URL)
    soup = BeautifulSoup(response.text, "html.parser")
    table = soup.find("table")
    if table is None:
        raise SourceError("RoboTwin table not found")

    header_rows = table.select("thead tr") or table.find_all("tr")[:2]
    if len(header_rows) < 2:
        raise SourceError("RoboTwin header rows not found")
    models = [clean_text(cell.get_text(" ", strip=True)) for cell in header_rows[0].find_all(["th", "td"])][1:]
    models = [model for model in models if model]

    average_row = None
    for row in table.find_all("tr"):
        cells = [clean_text(cell.get_text(" ", strip=True)) for cell in row.find_all(["th", "td"])]
        if cells and cells[0].casefold() == "average":
            average_row = cells
            break
    if average_row is None:
        raise SourceError("RoboTwin Average row not found")

    values = [parse_number(value) for value in average_row[1:]]
    if len(values) < len(models) * 2:
        raise SourceError("RoboTwin Average row has unexpected width")

    records: list[dict[str, Any]] = []
    for index, model in enumerate(models):
        easy = values[index * 2]
        hard = values[index * 2 + 1]
        if hard is None:
            continue
        records.append(
            {
                "benchmark": "robotwin2",
                "benchmark_name": "RoboTwin 2.0",
                "category": "VLA",
                "track": "hard",
                "track_label": "demo_randomized (Hard)",
                "model": model,
                "primary_metric": "Average success rate under domain randomization",
                "primary_value": hard,
                "primary_unit": "%",
                "metrics": {"easy_success": easy, "hard_success": hard},
                "official_url": ROBOTWIN_URL,
            }
        )

    if len(records) < 3:
        raise SourceError(f"RoboTwin parser returned only {len(records)} records")
    meta = source_metadata(
        "robotwin2",
        "RoboTwin 2.0",
        "VLA",
        ROBOTWIN_URL,
        records,
        "Official bimanual manipulation results; Hard average is used as the primary value.",
    )
    return records, meta


def parse_robomme_results(html: str) -> dict[str, Any]:
    """Decode the official leaderboard's inline JSON object without executing JavaScript."""
    marker = "var RESULTS ="
    start = html.find(marker)
    if start < 0:
        raise SourceError("RoboMME RESULTS object not found")
    source = html[start + len(marker):].lstrip()
    try:
        payload, _ = json.JSONDecoder().raw_decode(source)
    except json.JSONDecodeError as exc:
        raise SourceError(f"RoboMME RESULTS object is invalid JSON: {exc}") from exc
    if not isinstance(payload.get("task_suites"), dict) or not isinstance(payload.get("models"), list):
        raise SourceError("RoboMME RESULTS object is missing task suites or models")
    return payload


def robomme_records(payload: dict[str, Any]) -> list[dict[str, Any]]:
    suite_specs = [
        ("counting", "Counting", "Temporal Memory"),
        ("permanence", "Permanence", "Spatial Memory"),
        ("reference", "Reference", "Object Memory"),
        ("imitation", "Imitation", "Procedural Memory"),
    ]
    task_suites = payload["task_suites"]
    records: list[dict[str, Any]] = []

    for model in payload["models"]:
        name = clean_text(str(model.get("name", "")))
        tasks = model.get("tasks")
        if not name or not isinstance(tasks, dict):
            continue
        suite_scores: dict[str, float] = {}
        suite_metrics: dict[str, dict[str, float]] = {}
        for track, suite_name, _ in suite_specs:
            task_names = task_suites.get(suite_name)
            if not isinstance(task_names, list) or not task_names:
                raise SourceError(f"RoboMME suite is missing tasks: {suite_name}")
            values: list[float] = []
            metrics: dict[str, float] = {}
            for task_name in task_names:
                value = tasks.get(task_name)
                if not isinstance(value, (int, float)) or not math.isfinite(float(value)) or not 0 <= float(value) <= 1:
                    raise SourceError(f"Invalid RoboMME value: {name} / {task_name}")
                values.append(float(value))
                metrics[str(task_name)] = float(value)
            suite_scores[track] = statistics.fmean(values)
            metrics["suite_average"] = suite_scores[track]
            suite_metrics[track] = metrics

        overall = statistics.fmean(suite_scores.values())
        excluded = bool(model.get("baseline", False))
        common = {
            "benchmark": "robomme",
            "benchmark_name": "RoboMME",
            "category": "Policy",
            "model": name,
            "year": "2026",
            "organization": clean_text(str(model.get("organization", ""))),
            "memory_type": clean_text(str(model.get("memory", ""))),
            "primary_metric": "Success rate",
            "primary_unit": "0-1",
            "official_url": ROBOMME_URL,
            "exclude_from_ranking": excluded,
            "ranking_group": "reference" if excluded else "ranked",
        }
        records.append(
            {
                **common,
                "track": "overall",
                "track_label": "Overall",
                "primary_value": round(overall, 6),
                "metrics": {
                    "overall_average": round(overall, 6),
                    **{f"{track}_average": round(value, 6) for track, value in suite_scores.items()},
                },
            }
        )
        for track, suite_name, memory_label in suite_specs:
            records.append(
                {
                    **common,
                    "track": track,
                    "track_label": f"{suite_name} · {memory_label}",
                    "primary_value": round(suite_scores[track], 6),
                    "metrics": suite_metrics[track],
                }
            )
    return records


def fetch_robomme(session: requests.Session) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    response = request(session, ROBOMME_URL)
    records = robomme_records(parse_robomme_results(response.text))
    if len(records) < 100:
        raise SourceError(f"RoboMME parser returned only {len(records)} records")
    meta = source_metadata(
        "robomme",
        "RoboMME official leaderboard",
        "Policy",
        ROBOMME_URL,
        records,
        "Official memory-augmented manipulation leaderboard: 16 tasks, four cognitive memory suites, and 800 test episodes (50 per task).",
    )
    return records, meta


def numeric_metrics(data: dict[str, Any]) -> dict[str, float]:
    result: dict[str, float] = {}

    def walk(value: Any, prefix: str = "") -> None:
        if isinstance(value, dict):
            for key, child in value.items():
                walk(child, f"{prefix}{key}" if not prefix else f"{prefix}_{key}")
        elif isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value)):
            result[prefix] = float(value)

    walk(data)
    return result


def hf_tree(session: requests.Session, directory: str) -> list[str]:
    encoded_dir = quote(directory, safe="")
    url = f"{HF_API}/tree/main/{encoded_dir}?recursive=true&expand=false"
    items = request(session, url).json()
    return [item["path"] for item in items if item.get("type") == "file" and item.get("path", "").endswith(".json")]


def fetch_hf_json(path: str) -> dict[str, Any]:
    local_session = make_session(for_huggingface=True)
    encoded_path = quote(path, safe="/")
    return request(local_session, f"{HF_BASE}/resolve/main/{encoded_path}").json()


def worldarena_record(data: dict[str, Any], track: str, path: str) -> dict[str, Any] | None:
    model = clean_text(str(data.get("Model", "")))
    metrics = numeric_metrics(data.get("Metrics", {}))
    if not model or not metrics:
        return None

    if track == "perception":
        values = list(metrics.values())
        score = statistics.fmean(values)
        if values and max(values) <= 1.0:
            score *= 100
        primary_metric = "EWMScore_P (mean of submitted perception metrics)"
        track_label = "Track 1: Perception"
    elif track == "data_engine":
        values = [value for key, value in metrics.items() if key.startswith("Data Engine(")]
        if not values:
            return None
        score = statistics.fmean(values)
        if max(values) <= 1.0:
            score *= 100
        primary_metric = "Data Engine"
        track_label = "Track 2: Data Engine"
    else:
        value = metrics.get("Policy Evaluator")
        if value is None:
            return None
        score = value * 100 if 0 <= value <= 1 else value
        primary_metric = "Policy Evaluator"
        track_label = "Track 2: Policy Evaluator"

    display_metrics = {
        key: round(value * 100 if 0 <= value <= 1 else value, 4)
        for key, value in metrics.items()
    }
    return {
        "benchmark": "worldarena",
        "benchmark_name": "WorldArena",
        "category": "WAM",
        "track": track,
        "track_label": track_label,
        "model": model,
        "year": str(data.get("year", data.get("date", "unknown"))),
        "open_source": str(data.get("open_source", "unknown")),
        "primary_metric": primary_metric,
        "primary_value": round(score, 4),
        "primary_unit": "score / 100",
        "metrics": display_metrics,
        "official_url": WORLD_ARENA_URL,
        "source_file": path,
    }


def fetch_worldarena(session: requests.Session) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    directories = {
        "perception": "worldarena-results",
        "data_engine": "worldarena-results(track2)",
        "policy_evaluator": "worldarena-results(policy evaluator)",
    }
    hf_session = make_session(for_huggingface=True)
    tasks: list[tuple[str, str]] = []
    for track, directory in directories.items():
        tasks.extend((track, path) for path in hf_tree(hf_session, directory))

    records: list[dict[str, Any]] = []
    failed_files: list[str] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        future_map = {executor.submit(fetch_hf_json, path): (track, path) for track, path in tasks}
        for future in concurrent.futures.as_completed(future_map):
            track, path = future_map[future]
            try:
                record = worldarena_record(future.result(), track, path)
            except Exception as exc:  # one malformed community submission should not erase the whole board
                print(f"warning: skipped WorldArena file {path}: {exc}", file=sys.stderr)
                failed_files.append(path)
                continue
            if record:
                records.append(record)

    if failed_files:
        raise SourceError(
            f"WorldArena fetch incomplete: {len(failed_files)} of {len(tasks)} JSON files failed"
        )
    if len(records) < 20:
        raise SourceError(f"WorldArena parser returned only {len(records)} records")
    meta = source_metadata(
        "worldarena",
        "WorldArena",
        "WAM",
        WORLD_ARENA_URL,
        records,
        "Official Hugging Face Space JSON submissions across perception, data-engine and policy-evaluator tracks.",
    )
    return records, meta


def score_record(record: dict[str, Any]) -> tuple[float, str]:
    """Map heterogeneous primary metrics to a transparent 0-100 metric scale."""
    value = float(record["primary_value"])
    unit = clean_text(record["primary_unit"]).casefold()
    if unit == "%":
        if not 0 <= value <= 100:
            raise SourceError(f"Percentage outside 0–100: {value}")
        score = value
        formula = "原始百分比直接映射到 0–100"
    elif unit == "0-1":
        if not 0 <= value <= 1:
            raise SourceError(f"0–1 metric outside range: {value}")
        score = value * 100
        formula = "0–1 指标 × 100"
    elif unit == "score / 100":
        if not 0 <= value <= 100:
            raise SourceError(f"0–100 score outside range: {value}")
        score = value
        formula = "原生 0–100 分数直接使用"
    elif unit == "steps" and record["benchmark"] == "calvin":
        if not 0 <= value <= 5:
            raise SourceError(f"CALVIN average length outside 0–5: {value}")
        score = value / 5 * 100
        formula = "CALVIN 平均完成长度 ÷ 5 × 100"
    else:
        raise SourceError(
            f"No 0-100 score mapping for {record['benchmark']} / {record['primary_metric']} / {record['primary_unit']}"
        )
    return round(score, 4), formula


def add_ranks(records: list[dict[str, Any]]) -> None:
    groups: dict[tuple[str, str, str], list[dict[str, Any]]] = defaultdict(list)
    for record in records:
        record["score_100"], record["score_formula"] = score_record(record)
        groups[(record["ranking_scope"], record["benchmark"], record["track"])].append(record)

    for group_records in groups.values():
        group_records.sort(
            key=lambda item: (
                -item["primary_value"],
                normalize_key(item.get("canonical_model", item["model"])),
                normalize_key(item["model"]),
                item.get("source_file", ""),
            )
        )
        count = len(group_records)
        for index, record in enumerate(group_records, start=1):
            record["rank"] = index
            record["track_size"] = count
            record["rank_percentile"] = round(100.0 if count == 1 else (count - index) / (count - 1) * 100, 2)


def deduplicate_records(records: list[dict[str, Any]], aliases: dict[str, str]) -> list[dict[str, Any]]:
    """Keep one model entry within the same evidence and ranking scope."""
    grouped: dict[tuple[str, str, str, str], list[dict[str, Any]]] = defaultdict(list)
    for record in records:
        canonical = canonical_model(record["model"], aliases)
        record["canonical_model"] = canonical
        grouped[(record["ranking_scope"], record["benchmark"], record["track"], normalize_key(canonical))].append(record)

    output: list[dict[str, Any]] = []
    for duplicates in grouped.values():
        chosen = sorted(
            duplicates,
            key=lambda item: (
                -item["primary_value"],
                normalize_key(item["model"]),
                item.get("source_file", ""),
            ),
        )[0]
        if len(duplicates) > 1:
            chosen["duplicate_submissions"] = len(duplicates)
            chosen["submission_names"] = sorted({item["model"] for item in duplicates})
            source_files = sorted({item.get("source_file", "") for item in duplicates if item.get("source_file")})
            if source_files:
                chosen["source_files"] = source_files
        output.append(chosen)
    return output


def build_meta(records: list[dict[str, Any]], aliases: dict[str, str]) -> list[dict[str, Any]]:
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for record in records:
        if record.get("evidence_type") != "official-live":
            continue
        canonical = canonical_model(record["model"], aliases)
        record["canonical_model"] = canonical
        grouped[canonical].append(record)

    output: list[dict[str, Any]] = []
    for model, model_records in grouped.items():
        track_scores: dict[str, float] = {}
        for record in model_records:
            key = f'{record["benchmark"]}:{record["track"]}'
            track_scores[key] = max(track_scores.get(key, 0.0), record["score_100"])
        score = round(statistics.fmean(track_scores.values()), 2)
        benchmarks = sorted({record["benchmark"] for record in model_records})
        categories = sorted({record["category"] for record in model_records})
        coverage = len(track_scores)
        output.append(
            {
                "model": model,
                "meta_score": score,
                "coverage_tracks": coverage,
                "coverage_benchmarks": len(benchmarks),
                "benchmarks": benchmarks,
                "categories": categories,
                "confidence": "high" if coverage >= 3 else "medium" if coverage == 2 else "low",
                "scores": track_scores,
            }
        )
    output.sort(key=lambda item: (-item["coverage_benchmarks"], -item["coverage_tracks"], -item["meta_score"], item["model"].casefold()))
    for index, item in enumerate(output, start=1):
        item["display_rank"] = index
    return output


def build_benchmark_coverage(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for record in records:
        grouped[record["benchmark"]].append(record)
    preferred_order = {name: index for index, name in enumerate(("calvin", "libero", "simpler", "robomme", "rmbench", "robotwin2", "worldarena"))}
    coverage = []
    for benchmark, items in grouped.items():
        coverage.append(
            {
                "id": benchmark,
                "name": items[0]["benchmark_name"],
                "categories": sorted({item["category"] for item in items}),
                "evidence_types": sorted({item["evidence_type"] for item in items}),
                "records": len(items),
                "tracks": len({(item["ranking_scope"], item["track"]) for item in items}),
                "sources": sorted({item["source_id"] for item in items}),
            }
        )
    coverage.sort(key=lambda item: (preferred_order.get(item["id"], 999), item["name"].casefold()))
    return coverage


def build_payload() -> dict[str, Any]:
    session = make_session()
    aliases = load_aliases()
    all_records: list[dict[str, Any]] = []
    sources: list[dict[str, Any]] = []
    failures: list[dict[str, str]] = []

    for source_id, fetcher in (
        ("calvin", fetch_calvin),
        ("robotwin2", fetch_robotwin),
        ("robomme", fetch_robomme),
        ("worldarena", fetch_worldarena),
    ):
        try:
            records, metadata = fetcher(session)
            for record in records:
                record.setdefault("evidence_type", "official-live")
                record.setdefault("source_id", source_id)
                record.setdefault(
                    "ranking_scope",
                    f"official-live:{source_id}:{record['benchmark']}:{record['track']}",
                )
            all_records.extend(records)
            sources.append(metadata)
        except Exception as exc:
            failures.append({"source": source_id, "error": str(exc)})

    if not all_records:
        raise SourceError("No source produced usable records")
    paper_records, paper_sources = load_paper_sources()
    all_records.extend(paper_records)
    sources.extend(paper_sources)
    all_records = deduplicate_records(all_records, aliases)
    displayed_by_source: dict[str, int] = defaultdict(int)
    for record in all_records:
        displayed_by_source[record["source_id"]] += 1
    for source in sources:
        displayed = displayed_by_source[source["id"]]
        if source["records"] != displayed:
            source["raw_records"] = source["records"]
            source["records"] = displayed
    add_ranks(all_records)
    all_records.sort(
        key=lambda item: (
            item["benchmark"],
            item["evidence_type"],
            item["ranking_scope"],
            item["track"],
            item["rank"],
        )
    )
    return {
        "schema_version": 3,
        "generated_at": utc_now(),
        "methodology": {
            "label": "Per-benchmark leaderboard",
            "warning": "每个 benchmark 在页面中跨来源统一排序，来源仅作为溯源标注；不同指标、训练数据与协议仍需结合原始单位解读。",
            "meta_evidence_type": "official-live",
            "meta_source_count": sum(1 for source in sources if source["source_type"] == "official-live"),
        },
        "sources": sources,
        "failures": failures,
        "records": all_records,
        "meta_leaderboard": build_meta(all_records, aliases),
        "benchmarks": build_benchmark_coverage(all_records),
    }


def semantic_snapshot(payload: dict[str, Any]) -> dict[str, Any]:
    """Remove volatile fetch timestamps before deciding whether data changed."""
    snapshot = json.loads(json.dumps(payload, ensure_ascii=False))
    snapshot.pop("generated_at", None)
    for source in snapshot.get("sources", []):
        source.pop("fetched_at", None)
    return snapshot


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--allow-partial", action="store_true", help="write a snapshot even if a source failed")
    args = parser.parse_args()
    payload = build_payload()
    if payload["failures"] and not args.allow_partial:
        print(json.dumps(payload["failures"], ensure_ascii=False), file=sys.stderr)
        print("refusing to replace the last valid snapshot with partial data", file=sys.stderr)
        return 2
    if args.output.exists():
        try:
            previous_payload = json.loads(args.output.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            previous_payload = None
        if previous_payload is not None and semantic_snapshot(previous_payload) == semantic_snapshot(payload):
            print(f"no substantive leaderboard changes; kept {args.output}")
            return 0
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary_output = args.output.with_suffix(args.output.suffix + ".tmp")
    temporary_output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary_output.replace(args.output)
    print(f"wrote {args.output} with {len(payload['records'])} records")
    if payload["failures"]:
        print(json.dumps(payload["failures"], ensure_ascii=False), file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
