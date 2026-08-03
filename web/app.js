const state = { data: null, view: "meta", evidence: "all", source: "all", category: "all", search: "", track: "auto" };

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
    state.track = "auto";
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

function renderTrackFilter() {
  const wrap = $("#track-filter");
  if (state.view === "meta") { wrap.innerHTML = ""; return; }
  const relevant = state.data.records.filter(r => r.benchmark === state.view && (state.evidence === "all" || r.evidence_type === state.evidence) && (state.source === "all" || r.source_id === state.source));
  const tracks = [...new Map(relevant.map(r => [r.track, {id: r.track, label: r.track_label}])).values()];
  const hasSummary = relevant.some(r => r.is_summary);
  if (state.track === "auto") state.track = hasSummary ? "summary" : "all";
  if (state.track === "summary" && !hasSummary) state.track = "all";
  if (!["all", "summary"].includes(state.track) && !tracks.some(item => item.id === state.track)) state.track = hasSummary ? "summary" : "all";
  const special = [["all", "全部 tracks"], ...(hasSummary ? [["summary", "只看综合 / Average"]] : [])];
  wrap.innerHTML = [...special.map(([id, label]) => ({id, label})), ...tracks].map(item => `<button data-track="${escapeHtml(item.id)}" class="${state.track === item.id ? "active" : ""}">${escapeHtml(item.label)}</button>`).join("");
  wrap.querySelectorAll("button").forEach(button => button.addEventListener("click", () => { state.track = button.dataset.track; render(); }));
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

function recordRows() {
  return state.data.records.filter(item => {
    const trackOk = state.track === "all" || (state.track === "summary" ? item.is_summary : item.track === state.track);
    const categoryOk = state.category === "all" || item.category === state.category;
    const evidenceOk = state.evidence === "all" || item.evidence_type === state.evidence;
    const sourceOk = state.source === "all" || item.source_id === state.source;
    return item.benchmark === state.view && trackOk && categoryOk && evidenceOk && sourceOk && item.model.toLowerCase().includes(state.search);
  }).sort((a, b) => {
    const evidenceOrder = {"official-live": 0, "paper-reported": 1};
    return (evidenceOrder[a.evidence_type] ?? 9) - (evidenceOrder[b.evidence_type] ?? 9)
      || Number(b.year || 0) - Number(a.year || 0)
      || String(b.source_id).localeCompare(String(a.source_id), "zh-CN")
      || String(a.ranking_scope).localeCompare(String(b.ranking_scope), "zh-CN")
      || a.rank - b.rank;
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

function renderRecords() {
  const rows = recordRows();
  $("#table-head").innerHTML = `<tr><th>层内排名</th><th>模型</th><th>年份</th><th>类型</th><th>证据层</th><th>Track</th><th>原始主指标</th><th>统一指标分</th><th>Embodied PT</th><th>协议 / 表格</th><th>来源</th></tr>`;
  $("#table-body").innerHTML = rows.map(item => `<tr>
    <td class="rank">${item.rank}</td>
    <td class="model-name">${escapeHtml(item.canonical_model || item.model)}${item.is_proposed_method ? ` <span class="proposed">本文</span>` : ""}</td>
    <td>${escapeHtml(item.year || "live")}</td>
    <td><span class="badge ${escapeHtml(item.category)}">${escapeHtml(item.category)}</span></td>
    <td><span class="evidence-badge ${escapeHtml(item.evidence_type)}">${escapeHtml(evidenceLabel(item.evidence_type))}</span></td>
    <td>${escapeHtml(item.track_label)}</td>
    <td class="score">${fmt(item.primary_value)} ${escapeHtml(item.primary_unit)}</td>
    <td class="score score-unified" title="${escapeHtml(item.score_formula)}">${fmt(item.score_100)}</td>
    <td>${item.embodied_pretraining === true ? "✓" : item.embodied_pretraining === false ? "否" : "—"}</td>
    <td class="protocol-cell">${escapeHtml(item.paper?.location || item.protocol || "官方在线协议")}${item.protocol ? `<small>${escapeHtml(item.protocol)}</small>` : ""}</td>
    <td><a class="source-link" href="${escapeHtml(item.official_url)}" target="_blank" rel="noreferrer">${item.evidence_type === "paper-reported" ? `${escapeHtml(item.paper.source_name)} · arXiv ${escapeHtml(item.paper.arxiv_id)}` : "官方"} ↗</a></td>
  </tr>`).join("");
  $("#table-note").textContent = `当前显示 ${rows.length} 条记录。统一指标分按原始指标自然量程映射到 0–100；层内排名仍只在相同来源、协议和 track 内计算。`;
  $("#empty-state").hidden = rows.length > 0;
}

function render() {
  $("#evidence-select").disabled = state.view === "meta";
  renderSourceFilter();
  renderTrackFilter();
  if (state.view === "meta") renderMeta(); else renderRecords();
}

$("#view-select").addEventListener("change", event => { state.view = event.target.value; state.source = "all"; state.track = "auto"; render(); });
$("#evidence-select").addEventListener("change", event => { state.evidence = event.target.value; state.source = "all"; state.track = "auto"; render(); });
$("#source-select").addEventListener("change", event => { state.source = event.target.value; state.track = "auto"; render(); });
$("#category-select").addEventListener("change", event => { state.category = event.target.value; render(); });
$("#search-input").addEventListener("input", event => { state.search = event.target.value.trim().toLowerCase(); render(); });

loadData().catch(error => {
  $("#generated-at").textContent = "数据加载失败";
  $("#table-note").textContent = `无法读取榜单数据：${error.message}`;
});
