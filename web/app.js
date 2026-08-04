const state = { data: null, view: "meta", evidence: "all", source: "all", category: "all", search: "" };

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>'"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[ch]));
const formatDate = (value) => new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" }).format(new Date(value));
const fmt = (value) => Number.isFinite(Number(value)) ? Number(value).toFixed(2).replace(/\.00$/, "") : "—";

async function loadData() {
  const response = await fetch(`data/leaderboard.json?v=${Date.now()}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  state.data = await response.json();
  $("#generated-at").textContent = formatDate(state.data.generated_at);
  $("#model-count").textContent = state.data.meta_leaderboard.length;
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

function renderCoverage() {
  $("#benchmark-coverage").innerHTML = state.data.benchmarks.map(item => `
    <button type="button" data-view="${escapeHtml(item.id)}">
      <strong>${escapeHtml(item.name)}</strong>
      <span>${item.evidence_types.map(type => escapeHtml(evidenceLabel(type))).join(" + ")} · ${item.records} 条</span>
    </button>`).join("");
  $("#benchmark-coverage").querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
    state.view = button.dataset.view;
    state.source = "all";
    $("#view-select").value = state.view;
    render();
    $("#leaderboard").scrollIntoView({ behavior: "smooth" });
  }));
}

function renderSources() {
  $("#source-cards").innerHTML = state.data.sources.map(source => `
    <article class="source-card">
      <div class="top"><span class="badge ${escapeHtml(source.category)}">${escapeHtml(source.category)}</span><span class="evidence-badge ${escapeHtml(source.source_type)}">${escapeHtml(evidenceLabel(source.source_type))}</span></div>
      <h3>${escapeHtml(source.name)}</h3>
      <p>${escapeHtml(source.notes)}</p>
      <p>${source.records} 条展示记录${source.raw_records ? `（${source.raw_records} 条原始提交）` : ""} · ${source.tracks.length} 个 track<br>${source.source_type === "paper-reported" ? "本地核验" : "同步"}：${escapeHtml(formatDate(source.fetched_at))}</p>
      <a href="${escapeHtml(source.official_url)}" target="_blank" rel="noreferrer">${source.source_type === "paper-reported" ? "查看 arXiv" : "查看官方来源"} ↗</a>
    </article>`).join("");
}

function renderSourceFilter() {
  const select = $("#source-select");
  if (state.view === "meta") {
    select.innerHTML = `<option value="all">全部来源</option>`;
    select.disabled = true;
    return;
  }
  const sourceMap = new Map(state.data.sources.map(source => [source.id, source]));
  const ids = [...new Set(state.data.records.filter(record => record.benchmark === state.view && (state.evidence === "all" || record.evidence_type === state.evidence)).map(record => record.source_id))]
    .sort((a, b) => {
      const sourceA = sourceMap.get(a) || {};
      const sourceB = sourceMap.get(b) || {};
      const liveOrder = Number(sourceB.source_type === "official-live") - Number(sourceA.source_type === "official-live");
      return liveOrder || Number(sourceB.year || 0) - Number(sourceA.year || 0) || String(b).localeCompare(String(a), "zh-CN");
    });
  if (state.source !== "all" && !ids.includes(state.source)) state.source = "all";
  select.disabled = false;
  select.innerHTML = `<option value="all">全部来源</option>` + ids.map(id => {
    const source = sourceMap.get(id);
    const label = source ? `${source.name} · ${source.source_type === "paper-reported" ? `${source.year} · arXiv ${source.arxiv_id}` : "live"}` : id;
    return `<option value="${escapeHtml(id)}" ${state.source === id ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
}

function metaRows() {
  return state.data.meta_leaderboard.filter(item => {
    const categoryOk = state.category === "all" || item.categories.includes(state.category);
    return categoryOk && item.model.toLowerCase().includes(state.search);
  });
}

const TRACK_SPECS = {
  calvin: [
    ["train_d_test_d", "Train D → D"],
    ["train_abcd_test_d", "Train ABCD → D"],
    ["train_abc_test_d", "Train ABC → D"],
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
  ],
  robotwin2: [
    ["easy", "Easy"],
    ["hard", "Hard"],
    ["clean", "Clean"],
    ["randomized", "Randomized"],
    ["average", "Average"],
  ],
  worldarena: [
    ["perception", "Perception"],
    ["data_engine", "Data Engine"],
    ["policy_evaluator", "Policy Evaluator"],
  ],
};

function wideTrackKey(benchmark, record) {
  const id = String(record.track).toLowerCase();
  const label = String(record.track_label || "").toLowerCase();
  if (benchmark === "libero") {
    for (const key of ["spatial", "object", "goal", "long", "average"]) if (label.includes(key)) return key;
  }
  if (benchmark === "robotwin2") {
    for (const key of ["randomized", "average", "clean", "easy", "hard"]) if (id.includes(key) || label.includes(key)) return key;
  }
  return id;
}

function wideRows(benchmark) {
  const groups = new Map();
  state.data.records.filter(item => {
    const categoryOk = state.category === "all" || item.category === state.category;
    const evidenceOk = state.evidence === "all" || item.evidence_type === state.evidence;
    const sourceOk = state.source === "all" || item.source_id === state.source;
    return item.benchmark === benchmark && categoryOk && evidenceOk && sourceOk && item.model.toLowerCase().includes(state.search);
  }).forEach(item => {
    const trackKey = wideTrackKey(benchmark, item);
    const key = [item.source_id, item.paper?.location || item.protocol || "", item.model].join("::");
    if (!groups.has(key)) groups.set(key, {base: item, tracks: {}});
    groups.get(key).tracks[trackKey] = item;
  });
  return [...groups.values()].sort((a, b) => {
    const evidenceOrder = {"official-live": 0, "paper-reported": 1};
    const scoreA = a.tracks.average?.score_100 ?? Object.values(a.tracks).reduce((sum, item) => sum + item.score_100, 0) / Object.keys(a.tracks).length;
    const scoreB = b.tracks.average?.score_100 ?? Object.values(b.tracks).reduce((sum, item) => sum + item.score_100, 0) / Object.keys(b.tracks).length;
    return (evidenceOrder[a.base.evidence_type] ?? 9) - (evidenceOrder[b.base.evidence_type] ?? 9)
      || Number(b.base.year || 0) - Number(a.base.year || 0)
      || String(b.base.source_id).localeCompare(String(a.base.source_id), "zh-CN")
      || scoreB - scoreA
      || String(a.base.model).localeCompare(String(b.base.model), "zh-CN");
  });
}

function renderMeta() {
  const rows = metaRows();
  $("#table-head").innerHTML = `<tr><th>覆盖优先序</th><th>模型</th><th>类型</th><th>统一指标综合分*</th><th>Benchmark 覆盖</th><th>Track 覆盖</th><th>可信度</th></tr>`;
  $("#table-body").innerHTML = rows.map((item, index) => `<tr>
    <td class="rank">${index + 1}</td>
    <td class="model-name">${escapeHtml(item.model)}</td>
    <td>${item.categories.map(category => `<span class="badge ${escapeHtml(category)}">${escapeHtml(category)}</span>`).join(" ")}</td>
    <td class="score">${fmt(item.meta_score)}</td>
    <td>${item.coverage_benchmarks} / ${state.data.methodology.meta_source_count}</td>
    <td>${item.coverage_tracks}</td>
    <td class="confidence-${escapeHtml(item.confidence)}">${escapeHtml(item.confidence)}</td>
  </tr>`).join("");
  $("#table-note").textContent = `* 综合分仅使用官方在线记录，并对各 track 的统一指标分求均值。展示序先按 benchmark/track 覆盖，再按综合分；它不是跨 embodiment 的严格性能名次。`;
  $("#empty-state").hidden = rows.length > 0;
}

function renderBenchmarkRecords() {
  const benchmark = state.view;
  const rows = wideRows(benchmark);
  const sourceMap = new Map(state.data.sources.map(source => [source.id, source]));
  const specs = TRACK_SPECS[benchmark] || [];
  const trackCell = (group, trackKey) => {
    const item = group.tracks[trackKey];
    return item ? `<td class="score track-score" title="${escapeHtml(`${item.score_formula}；统一指标分 ${fmt(item.score_100)}`)}">${fmt(item.primary_value)}</td>` : `<td class="missing">—</td>`;
  };
  $("#table-head").innerHTML = `<tr><th>模型</th><th>年份</th><th>类型</th><th>来源 / 指标</th>${specs.map(([, label]) => `<th class="track-heading">${escapeHtml(label)}</th>`).join("")}</tr>`;
  $("#table-body").innerHTML = rows.map(group => {
    const item = group.base;
    const source = sourceMap.get(item.source_id);
    const sourceName = item.paper?.source_name || source?.name || item.source_id;
    const sourceDetail = `${evidenceLabel(item.evidence_type)} · ${item.primary_metric} · ${item.primary_unit}`;
    return `<tr>
      <td class="model-name">${escapeHtml(item.canonical_model || item.model)}${item.is_proposed_method ? ` <span class="proposed">本文</span>` : ""}</td>
      <td>${escapeHtml(item.year || "live")}</td>
      <td><span class="badge ${escapeHtml(item.category)}">${escapeHtml(item.category)}</span></td>
      <td class="snapshot-cell"><a class="source-link" href="${escapeHtml(item.official_url)}" target="_blank" rel="noreferrer">${escapeHtml(sourceName)}</a><small>${escapeHtml(sourceDetail)}</small></td>
      ${specs.map(([trackKey]) => trackCell(group, trackKey)).join("")}
    </tr>`;
  }).join("");
  const benchmarkName = state.data.benchmarks.find(item => item.id === benchmark)?.name || benchmark;
  $("#table-note").textContent = `当前显示 ${rows.length} 个“模型 × 来源快照”。${benchmarkName} 的全部 track 横向并列；数值保持来源原始单位，不跨不同来源或协议重算名次。`;
  $("#empty-state").hidden = rows.length > 0;
}

function render() {
  $("#evidence-select").disabled = state.view === "meta";
  renderSourceFilter();
  if (state.view === "meta") renderMeta(); else renderBenchmarkRecords();
}

$("#view-select").addEventListener("change", event => { state.view = event.target.value; state.source = "all"; render(); });
$("#evidence-select").addEventListener("change", event => { state.evidence = event.target.value; state.source = "all"; render(); });
$("#source-select").addEventListener("change", event => { state.source = event.target.value; render(); });
$("#category-select").addEventListener("change", event => { state.category = event.target.value; render(); });
$("#search-input").addEventListener("input", event => { state.search = event.target.value.trim().toLowerCase(); render(); });

loadData().catch(error => {
  $("#generated-at").textContent = "数据加载失败";
  $("#table-note").textContent = `无法读取榜单数据：${error.message}`;
});
