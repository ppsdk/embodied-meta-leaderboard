# Embodied AI Meta-Leaderboard

一个可部署到 GitHub Pages 的 VLA / WAM benchmark 榜单聚合器。它每天从官方在线来源获取数据，同时合并仓库内经过人工表格核验的 arXiv 论文结果。

网页顶部明确列出当前覆盖的八个 benchmark：**CALVIN、LIBERO、SIMPLER、RoboMME、RMBench、RoboTwin 2.0、WorldArena、π0.7 Cross-Embodiment**。

数据分成两个证据层：

- `official-live`：CALVIN、RoboMME、RoboTwin 2.0、WorldArena 的维护者在线榜单。
- `paper-reported`：LIBERO、SIMPLER、RMBench、RoboTwin 2.0 与 π0.7 论文原生 cross-embodiment 评测中，经过 PDF 页面和表格/正文视觉核验的数值。

当前在线适配器：

- CALVIN 官方长时序操作榜
- RoboMME 官方长期记忆操作榜：16 个任务、Counting / Permanence / Reference / Imitation 四个 memory suite；每日同步官方总分和 suite 分数，任务级原始分数保留在记录中
- RoboTwin 2.0 官方双臂操作榜
- WorldArena 官方 Hugging Face Space JSON 结果，包括 Perception、Data Engine、Policy Evaluator

当前本地 arXiv 数据源：

- `data/papers/libero.json`：arXiv:2306.03310v2，Table 2
- `data/papers/simpler.json`：arXiv:2405.05941v1，Tables IV/V
- `data/papers/robotwin.json`：arXiv:2506.18088v2，Table 10
- `data/papers/openvla_oft.json`：arXiv:2502.19645v2，Table I；包含 OpenVLA、π0、π0 + FAST、OpenVLA-OFT 等
- `data/papers/airdive.json` 收录 [AirDive v1](https://arxiv.org/pdf/2612.47757v1#page=57) 表 75 的 LIBERO 四套成功率，按表 74 的 Base 列核对。Joint 使用标定 RGB-D 和预编写技能，归入 Policy。
- `data/papers/fast_wam.json`：arXiv:2603.16666v2，Tables 1/2；包含 π0/π0.5、LingBot-VA、Motus、Fast-WAM 等
- `data/papers/vla_thinker.json`：arXiv:2603.14523v1，Table 2；包含 OpenVLA、π0-FAST、SmolVLA、GR00T N1、VLA-Thinker 等现代 VLA 快照
- `data/papers/lingbot_va.json`：arXiv:2601.21998v2，LIBERO Table 2 与 RoboTwin Table 1
- `data/papers/lingbot_va2.json`：arXiv:2607.08639v2，RoboTwin Table 1；包含 LingBot-VA 2.0
- `data/papers/st_wam.json`：arXiv:2607.28993v1，LIBERO/RoboTwin Tables 1/2；包含 ST-WAM、LaWAM、GeoSem-WAM、MaskWAM、π0/π0.5 等
- `data/papers/dswam.json`：arXiv:2607.04927v1，RoboTwin Table 1；包含 DSWAM、DeMaVLA、Fast-WAM、π0/π0.5 等
- `data/papers/oa_wam.json`：arXiv:2605.06481v1，LIBERO/SIMPLER Table 1；包含 OA-WAM、VITA、VLA-JEPA、MemoryVLA、π0/π0.5 等
- `data/papers/light_wam.json`：arXiv:2606.08242v1，LIBERO/RoboTwin Tables 1/2；包含 Light-WAM、Fast-WAM、LingBot-VA、π0/π0.5 等
- `data/papers/himem_wam.json`：arXiv:2606.10363v1，RMBench Table 1 与 LIBERO Table 2；包含 HiMem-WAM、WorldVLA、AtomVLA、NORA-1.5、π0 等
- `data/papers/pi07.json`：arXiv:2604.15483v2，论文原生 zero-shot cross-embodiment shirt-folding 结果；π0.7 与 expert teleoperators
- `data/papers/rmbench.json`：arXiv:2603.01229v3，Table 1；九个 RoboTwin 2.0 长期记忆任务，包含 M(1)、M(n) 与 Total Average，比较 DP、ACT、π0.5、X-VLA、Mem-0
- `data/papers/chainvla.json`：arXiv:2608.02326v1，Table 1；ChainVLA 的完整 RMBench M(1) 五任务结果
- `data/papers/chronos.json`：arXiv:2606.30318v1，Table V；Chronos 的七任务 RMBench 子集结果
- `data/papers/dim_wam.json`：arXiv:2606.27677v2，Table II；Fast-WAM、LingBot-VA、DiM-WAM 的完整九任务协议匹配结果
- `data/papers/wla.json`：arXiv:2606.05979v1，Table 2；WLA-0 的完整 RMBench M(n) 四任务结果
- `data/papers/goal2skill.json`：arXiv:2604.13942v1，Table 1；Goal2Skill 的五个代表性 RMBench 任务结果
- `data/papers/world_model_survey.json`：arXiv:2605.00080v1，综述 Tables 5/6；作为二手快照补充 LIBERO、RoboTwin、CALVIN、SIMPLER 方法覆盖

每个论文源保存 arXiv ID、版本、稳定链接、PDF SHA-256、表格位置、评测协议、指标单位、抽取状态和可比性说明。现代比较表中的 baseline 行是对该表的忠实转录；除非来源清单另有说明，不代表本站已逐一回溯并重新核验每个 baseline 的原始论文。

近期综述用于发现候选工作和核对 benchmark 覆盖，但不直接充当数值榜单来源：

- [World Action Models: A Survey](https://arxiv.org/abs/2606.20781)：WAM 设计谱系与方法清单，不直接提供统一 benchmark 数值表
- [Vision-Language-Action in Robotics: A Survey of Datasets, Benchmarks, and Data Engines](https://arxiv.org/abs/2604.23001v1)：VLA 数据集、benchmark 与数据引擎索引，不直接提供模型成绩表
- [World Model for Robot Learning: A Comprehensive Survey](https://arxiv.org/abs/2605.00080v1)：Tables 5/6 含 LIBERO、RoboTwin、CALVIN、SIMPLER-style 代表性成绩，已作为 `secondary-survey` 二手快照加入

综述二手快照会在网页中明确显示“综述二手汇总”，不会伪装成原方法论文结果；涉及关键比较时仍应回到对应方法论文的固定版本和原始表格核验。

所有 benchmark 页面统一采用宽表：每个“模型 × 来源快照”一行，该 benchmark 的全部 track 横向展示。为保持页面简洁，榜单不展示 Embodied Pretraining 和完整协议文本；协议细节保留在本地论文清单、官方页面和 arXiv 来源中。

RoboTwin 2.0 页面将论文中的同义设置合并展示：`Easy = Clean`，`Hard = Randomized`。页面统一显示为 `Clean / Easy` 与 `Randomized / Hard`，来源快照仍保留论文原始 track 名称。

## 本地运行

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt
.venv/Scripts/python scripts/update_data.py
.venv/Scripts/python scripts/validate_data.py
python -m http.server 8000 --directory web
```

打开 `http://localhost:8000`。

如果本机访问 Hugging Face 需要代理，只在当前终端设置环境变量，不要写入仓库：

```powershell
$env:HF_PROXY = "http://127.0.0.1:你的端口"
python scripts/update_data.py
```

脚本也兼容标准的 `HTTPS_PROXY` / `HTTP_PROXY`。`HF_PROXY` 只用于 Hugging Face 数据源。

## GitHub Pages 部署

1. 新建 GitHub 仓库，把本目录内容推送到 `main`。
2. 在仓库 `Settings → Pages → Build and deployment` 中选择 `GitHub Actions`。
3. 手动运行一次 `Update official data and deploy Pages` workflow。

GitHub Actions 通常可以直接访问 Hugging Face。如果你的 runner 也需要代理，在仓库 `Settings → Secrets and variables → Actions` 中添加名为 `HF_PROXY` 的 secret；workflow 已经配置为读取它。

定时任务每天 UTC 03:17 执行。在线适配器解析失败时，生成脚本会返回非零状态，因此不会用空数据覆盖上一份有效快照。arXiv 表格转录是版本固定、人工核验的数据；新增论文或论文版本变化后，需要更新对应本地 JSON 并重新核验表格。

## 页面排名规则

每个 benchmark 独立排名，不按数据来源拆分排名；来源只在表格中标注。RoboMME 优先按官方 Overall 排名；RMBench 正式名次仅使用完整九任务的 Total Average，只覆盖 M(1)、M(n) 或论文自定义子集的工作保留任务分数与论文 Reported Average，但显示为 `—`、不占正式名次。其余 benchmark 优先采用已报告 Average，没有汇总列时才计算现有 track 均值。Human、Oracle 或 expert 参考线同样显示为 `—`。原始数值和单位保持不变，缺失 track 显示为 `—`。

## 增加 benchmark

在 `scripts/update_data.py` 中增加一个返回 `(records, source_metadata)` 的适配器，并将其注册到 `build_payload()`。每条记录至少应包含：

```json
{
  "benchmark": "stable-id",
  "benchmark_name": "Display Name",
  "category": "VLA, WAM or Policy",
  "track": "track-id",
  "track_label": "Track label",
  "model": "Official model name",
  "primary_metric": "Metric name",
  "primary_value": 0,
  "primary_unit": "%",
  "metrics": {},
  "official_url": "https://official.example/"
}
```

模型别名放在 `config/model_aliases.json`，不得通过模糊匹配自动合并名称相近但版本不同的模型。
