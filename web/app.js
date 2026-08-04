const state = { data: null, view: "libero", evidence: "all", category: "all", search: "" };

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>'"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[ch]));
const formatDate = (value) => new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" }).format(new Date(value));
const fmt = (value) => Number.isFinite(Number(value)) ? Number(value).toFixed(2).replace(/\.00$/, "") : "—";

async function loadData() {
  const response = await fetch(`data/leaderboard.json?v=${Date.now()}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  state.data = await response.json();
  $("#generated-at").textContent = formatDate(state.data.generated_at);
  $("#model-count").textContent = new Set(state.data.records.map(item => item.canonical_model || item.model)).size;
  $("#source-count").textContent = state.data.sources.length;
  $("#record-count").textContent = state.data.records.length;
  $("#method-warning").textContent = state.data.methodology.warning;
  renderCoverage();
  renderSources();
  render();
}

function evidenceLabel(value) {
  return value === "paper-reported" ? "论文报告" : "官方在线";
}

function sourceEvidenceLabel(source) {
  return source?.reporting_role === "secondary-survey" ? "综述二手汇总" : evidenceLabel(source?.source_type);
}

function renderCoverage() {
  $("#benchmark-coverage").innerHTML = state.data.benchmarks.map(item => `
    <button type="button" data-view="${escapeHtml(item.id)}">
      <strong>${escapeHtml(item.name)}</strong>
      <span>${item.evidence_types.map(type => escapeHtml(evidenceLabel(type))).join(" + ")} · ${item.records} 条</span>
    </button>`).join("");
  $("#benchmark-coverage").querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
    state.view = button.dataset.view;
    $("#view-select").value = state.view;
    render();
    $("#leaderboard").scrollIntoView({ behavior: "smooth" });
  }));
}

function renderSources() {
  $("#source-cards").innerHTML = state.data.sources.map(source => `
    <article class="source-card">
      <div class="top"><span class="badge ${escapeHtml(source.category)}">${escapeHtml(source.category)}</span><span class="evidence-badge ${escapeHtml(source.source_type)}">${escapeHtml(sourceEvidenceLabel(source))}</span></div>
      <h3>${escapeHtml(source.name)}</h3>
      <p>${escapeHtml(source.notes)}</p>
      <p>${source.records} 条展示记录${source.raw_records ? `（${source.raw_records} 条原始提交）` : ""} · ${source.tracks.length} 个 track<br>${source.source_type === "paper-reported" ? "本地核验" : "同步"}：${escapeHtml(formatDate(source.fetched_at))}</p>
      <a href="${escapeHtml(source.official_url)}" target="_blank" rel="noreferrer">${source.source_type === "paper-reported" ? "查看 arXiv" : "查看官方来源"} ↗</a>
    </article>`).join("");
}

const TRACK_SPECS = {
  calvin: [
    ["train_d_test_d", "Train D → D"],
    ["train_abcd_test_d", "Train ABCD → D"],
    ["train_abc_test_d", "Train ABC → D"],
    ["survey_calvin_abcd", "Survey · ABCD"],
    ["survey_calvin_abcdd", "Survey · ABCDD"],
  ],
  libero: [
    ["spatial", "Spatial"],
    ["object", "Object"],
    ["goal", "Goal"],
    ["long", "Long"],
    ["average", "Average"],
  ],
  simpler: [
    ["google_visual_pick_coke_can", "Visual · Pick Coke"],
    ["google_visual_move_near", "Visual · Move Near"],
    ["google_visual_drawer", "Visual · Drawer"],
    ["google_visual_open_top_drawer", "Visual · Apple"],
    ["google_variant_pick_coke_can", "Variant · Pick Coke"],
    ["google_variant_move_near", "Variant · Move Near"],
    ["google_variant_drawer", "Variant · Drawer"],
    ["google_variant_open_top_drawer", "Variant · Apple"],
    ["widowx_carrot_success", "WidowX · Carrot"],
    ["widowx_eggplant_success", "WidowX · Eggplant"],
    ["widowx_spoon_success", "WidowX · Spoon"],
    ["widowx_stack_success", "WidowX · Stack"],
    ["average", "Reported Average"],
    ["survey_simpler_google", "Survey · Google Robot"],
    ["survey_simpler_widowx", "Survey · WidowX"],
    ["survey_simpler_other", "Survey · Other"],
  ],
  robomme: [
    ["overall", "Overall"],
    ["counting", "Counting · Temporal"],
    ["permanence", "Permanence · Spatial"],
    ["reference", "Reference · Object"],
    ["imitation", "Imitation · Procedural"],
  ],
  rmbench: [
    ["observe_pick_up", "Observe & Pick"],
    ["rearrange_blocks", "Rearrange"],
    ["put_back_block", "Put Back"],
    ["swap_blocks", "Swap Blocks"],
    ["swap_t", "Swap T"],
    ["m1_average", "M(1) Avg"],
    ["battery_try", "Battery Try"],
    ["blocks_ranking_try", "Ranking Try"],
    ["cover_blocks", "Cover Blocks"],
    ["press_button", "Press Button"],
    ["mn_average", "M(n) Avg"],
    ["total_average", "Total Avg"],
    ["reported_average", "Reported Avg*"],
  ],
  robotwin2: [
    ["clean", "Clean / Easy"],
    ["randomized", "Randomized / Hard"],
    ["average", "Average"],
  ],
  worldarena: [
    ["perception", "Perception"],
    ["data_engine", "Data Engine"],
    ["policy_evaluator", "Policy Evaluator"],
  ],
  pi07_xembodiment: [
    ["shirt_folding_success", "Shirt Folding"],
  ],
};

function wideTrackKey(benchmark, record) {
  const id = String(record.track).toLowerCase();
  const label = String(record.track_label || "").toLowerCase();
  if (benchmark === "libero") {
    for (const key of ["spatial", "object", "goal", "long", "average"]) if (label.includes(key)) return key;
  }
  if (benchmark === "robotwin2") {
    if (id.includes("average") || label.includes("average")) return "average";
    if (id.includes("randomized") || label.includes("randomized") || id.includes("hard") || label.includes("hard")) return "randomized";
    if (id.includes("clean") || label.includes("clean") || id.includes("easy") || label.includes("easy")) return "clean";
  }
  return id;
}

function wideRows(benchmark) {
  const groups = new Map();
  state.data.records.filter(item => {
    const categoryOk = state.category === "all" || item.category === state.category;
    const evidenceOk = state.evidence === "all" || item.evidence_type === state.evidence;
    return item.benchmark === benchmark && categoryOk && evidenceOk && item.model.toLowerCase().includes(state.search);
  }).forEach(item => {
    const trackKey = wideTrackKey(benchmark, item);
    const key = [item.source_id, item.paper?.location || item.protocol || "", item.model].join("::");
    if (!groups.has(key)) groups.set(key, {base: item, tracks: {}});
    groups.get(key).tracks[trackKey] = item;
  });
  return [...groups.values()].sort((a, b) => {
    const bucketA = rankingBucket(a.base);
    const bucketB = rankingBucket(b.base);
    if (bucketA !== bucketB) return bucketA - bucketB;
    const scoreA = groupRankingScore(a);
    const scoreB = groupRankingScore(b);
    return scoreB - scoreA
      || Number(b.base.year || 0) - Number(a.base.year || 0)
      || String(b.base.source_id).localeCompare(String(a.base.source_id), "zh-CN")
      || String(a.base.model).localeCompare(String(b.base.model), "zh-CN");
  });
}

function rankingBucket(item) {
  if (item.ranking_group === "reference") return 0;
  if (item.exclude_from_ranking) return 2;
  return 1;
}

function groupRankingScore(group) {
  return group.tracks.overall?.score_100
    ?? group.tracks.total_average?.score_100
    ?? group.tracks.average?.score_100
    ?? Object.values(group.tracks).reduce((sum, item) => sum + item.score_100, 0) / Object.keys(group.tracks).length;
}

function renderBenchmarkRecords() {
  const benchmark = state.view;
  const rows = wideRows(benchmark);
  const sourceMap = new Map(state.data.sources.map(source => [source.id, source]));
  const specs = TRACK_SPECS[benchmark] || [];
  const trackCell = (group, trackKey) => {
    const item = group.tracks[trackKey];
    return item ? `<td class="score track-score" title="${escapeHtml(`${item.primary_metric} · ${item.primary_unit}`)}">${fmt(item.primary_value)}</td>` : `<td class="missing">—</td>`;
  };
  $("#table-head").innerHTML = `<tr><th>排名</th><th>模型</th><th>年份</th><th>类型</th><th>来源 / 指标</th>${specs.map(([, label]) => `<th class="track-heading">${escapeHtml(label)}</th>`).join("")}</tr>`;
  let previousScore = null;
  let previousRank = 0;
  let rankedPosition = 0;
  $("#table-body").innerHTML = rows.map(group => {
    const item = group.base;
    const source = sourceMap.get(item.source_id);
    const sourceName = item.paper?.source_name || source?.name || item.source_id;
    const availableTracks = Object.values(group.tracks);
    const rankingScore = groupRankingScore(group);
    let rank = "—";
    if (!item.exclude_from_ranking) {
      rankedPosition += 1;
      rank = previousScore !== null && Math.abs(rankingScore - previousScore) < 1e-9 ? previousRank : rankedPosition;
      previousScore = rankingScore;
      previousRank = rank;
    }
    const coverageDetail = benchmark === "rmbench"
      ? (group.tracks.total_average ? "完整 9-task" : `部分协议 · ${availableTracks.length} 列`)
      : `${availableTracks.length}/${specs.length} tracks`;
    const sourceDetail = `${sourceEvidenceLabel(source)} · ${item.primary_metric} · ${item.primary_unit} · ${coverageDetail}`;
    return `<tr>
      <td class="rank">${rank}</td>
      <td class="model-name">${escapeHtml(item.canonical_model || item.model)}${item.is_proposed_method ? ` <span class="proposed">本文</span>` : ""}</td>
      <td>${escapeHtml(item.year || "live")}</td>
      <td><span class="badge ${escapeHtml(item.category)}">${escapeHtml(item.category)}</span></td>
      <td class="snapshot-cell"><a class="source-link" href="${escapeHtml(item.official_url)}" target="_blank" rel="noreferrer">${escapeHtml(sourceName)}</a><small>${escapeHtml(sourceDetail)}</small></td>
      ${specs.map(([trackKey]) => trackCell(group, trackKey)).join("")}
    </tr>`;
  }).join("");
  const benchmarkName = state.data.benchmarks.find(item => item.id === benchmark)?.name || benchmark;
  $("#table-note").textContent = benchmark === "rmbench"
    ? `当前显示 ${rows.length} 个“模型 × 来源快照”。RMBench 正式名次仅按完整九任务 Total Avg 排列；仅覆盖 M(1)、M(n) 或论文自定义子集的结果显示为“—”，Reported Avg* 保留论文原始子集平均值。`
    : `当前显示 ${rows.length} 个“模型 × 来源快照”。${benchmarkName} 按每行可用 track 的平均表现跨来源统一排序；来源仅作标注，原始数值与单位保持不变。`;
  $("#empty-state").hidden = rows.length > 0;
}

function render() {
  renderBenchmarkRecords();
}

$("#view-select").addEventListener("change", event => { state.view = event.target.value; render(); });
$("#evidence-select").addEventListener("change", event => { state.evidence = event.target.value; render(); });
$("#category-select").addEventListener("change", event => { state.category = event.target.value; render(); });
$("#search-input").addEventListener("input", event => { state.search = event.target.value.trim().toLowerCase(); render(); });

loadData().catch(error => {
  $("#generated-at").textContent = "数据加载失败";
  $("#table-note").textContent = `无法读取榜单数据：${error.message}`;
});
