const state = { data: null, view: "meta", category: "all", search: "", track: "all" };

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
  renderSources();
  render();
}

function renderSources() {
  $("#source-cards").innerHTML = state.data.sources.map(source => `
    <article class="source-card">
      <div class="top"><span class="badge ${escapeHtml(source.category)}">${escapeHtml(source.category)}</span><span class="ok">● ${escapeHtml(source.status)}</span></div>
      <h3>${escapeHtml(source.name)}</h3>
      <p>${escapeHtml(source.notes)}</p>
      <p>${source.records} 条记录 · ${source.tracks.length} 个 track<br>同步：${escapeHtml(formatDate(source.fetched_at))}</p>
      <a href="${escapeHtml(source.official_url)}" target="_blank" rel="noreferrer">查看官方来源 ↗</a>
    </article>`).join("");
}

function renderTrackFilter() {
  const wrap = $("#track-filter");
  if (state.view === "meta") { wrap.innerHTML = ""; return; }
  const tracks = [...new Map(state.data.records.filter(r => r.benchmark === state.view).map(r => [r.track, r.track_label])).entries()];
  if (!tracks.some(([id]) => id === state.track)) state.track = "all";
  wrap.innerHTML = [["all", "全部 tracks"], ...tracks].map(([id, label]) => `<button data-track="${escapeHtml(id)}" class="${state.track === id ? "active" : ""}">${escapeHtml(label)}</button>`).join("");
  wrap.querySelectorAll("button").forEach(button => button.addEventListener("click", () => { state.track = button.dataset.track; render(); }));
}

function metaRows() {
  return state.data.meta_leaderboard.filter(item => {
    const categoryOk = state.category === "all" || item.categories.includes(state.category);
    return categoryOk && item.model.toLowerCase().includes(state.search);
  });
}

function recordRows() {
  return state.data.records.filter(item => {
    const trackOk = state.track === "all" || item.track === state.track;
    const categoryOk = state.category === "all" || item.category === state.category;
    return item.benchmark === state.view && trackOk && categoryOk && item.model.toLowerCase().includes(state.search);
  });
}

function renderMeta() {
  const rows = metaRows();
  $("#table-head").innerHTML = `<tr><th>#</th><th>模型</th><th>类型</th><th>综合分*</th><th>Benchmark 覆盖</th><th>Track 覆盖</th><th>可信度</th></tr>`;
  $("#table-body").innerHTML = rows.map((item, index) => `<tr>
    <td class="rank">${index + 1}</td>
    <td class="model-name">${escapeHtml(item.model)}</td>
    <td>${item.categories.map(category => `<span class="badge ${escapeHtml(category)}">${escapeHtml(category)}</span>`).join(" ")}</td>
    <td class="score">${fmt(item.meta_score)}</td>
    <td>${item.coverage_benchmarks} / ${state.data.sources.length}</td>
    <td>${item.coverage_tracks}</td>
    <td class="confidence-${escapeHtml(item.confidence)}">${escapeHtml(item.confidence)}</td>
  </tr>`).join("");
  $("#table-note").textContent = `* 每个官方 track 内先转为排名百分位，再对模型出现过的 track 求均值。默认优先显示覆盖 benchmark 更多的模型；它不是跨 embodiment 的科学结论。`;
  $("#empty-state").hidden = rows.length > 0;
}

function renderRecords() {
  const rows = recordRows();
  $("#table-head").innerHTML = `<tr><th>官方排名</th><th>模型</th><th>Track</th><th>原始主指标</th><th>归一化分</th><th>年份</th><th>来源</th></tr>`;
  $("#table-body").innerHTML = rows.map(item => `<tr>
    <td class="rank">${item.rank}</td>
    <td class="model-name">${escapeHtml(item.canonical_model || item.model)}</td>
    <td>${escapeHtml(item.track_label)}</td>
    <td class="score">${fmt(item.primary_value)} ${escapeHtml(item.primary_unit)}</td>
    <td>${fmt(item.normalized_score)}</td>
    <td>${escapeHtml(item.year || "—")}</td>
    <td><a class="source-link" href="${escapeHtml(item.official_url)}" target="_blank" rel="noreferrer">官方 ↗</a></td>
  </tr>`).join("");
  $("#table-note").textContent = `当前显示 ${rows.length} 条官方记录。排序和主指标遵循本站适配器声明，点击“官方”核对原榜。`;
  $("#empty-state").hidden = rows.length > 0;
}

function render() {
  renderTrackFilter();
  if (state.view === "meta") renderMeta(); else renderRecords();
}

$("#view-select").addEventListener("change", event => { state.view = event.target.value; state.track = "all"; render(); });
$("#category-select").addEventListener("change", event => { state.category = event.target.value; render(); });
$("#search-input").addEventListener("input", event => { state.search = event.target.value.trim().toLowerCase(); render(); });

loadData().catch(error => {
  $("#generated-at").textContent = "数据加载失败";
  $("#table-note").textContent = `无法读取榜单数据：${error.message}`;
});
