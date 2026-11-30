# ProjectPilot 项目领航：AI 驱动的 GitHub 项目发现与推荐

> 将项目想法转化为结构化需求，通过智能查询规划和多路检索发现相关 GitHub 仓库，并辅助用户比较候选项目。

<p align="center">
  <a href="https://github.com/exolll/ProjectPilot"><img src="https://img.shields.io/badge/GitHub-ProjectPilot-181717?logo=github" alt="GitHub"></a>
  <a href="https://www.python.org/"><img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white" alt="Python"></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React"></a>
  <a href="https://fastapi.tiangolo.com/"><img src="https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white" alt="FastAPI"></a>
</p>

**在线体验：** [ProjectPilot](https://projectpilot-khh5iex7ivp.qoder.website/)  
**GitHub：** [exolll/ProjectPilot](https://github.com/exolll/ProjectPilot)

---

## 项目简介

ProjectPilot 是一个 AI 驱动的 GitHub 开源项目发现与推荐工作台，帮助用户从最初的项目想法出发，逐步找到值得进一步研究的候选仓库。

与单次关键词搜索不同，ProjectPilot 将项目发现过程组织为一条连续的工作流：

**项目需求输入 → 需求提取与确认 → 智能查询规划 → GitHub 检索 → 候选筛选 → 检索与分析 → 推荐结果。**

产品重点是提升项目发现效率。README 来源和引用定位作为辅助信息保留，用户界面主要围绕检索进展、候选项目和清晰易读的项目比较结果展开。

## 为什么做 ProjectPilot？

在开发软件或开展科研项目时，用户经常需要先去 GitHub 寻找已有项目作为参考。但这一过程通常存在以下问题：

- 自然语言描述不容易直接转化为有效搜索词；
- GitHub 返回的仓库数量较多，人工逐一阅读成本高；
- 关键词相似不代表项目真正符合完整需求；
- 多个候选项目之间缺少统一、直观的比较方式。

ProjectPilot 希望通过 AI Agent 将需求理解、查询规划、仓库检索和候选分析串联起来，帮助用户更高效地完成前期项目调研。


## 产品演示

### 在线体验

- 主入口（服务器直连，功能完整）：<http://47.94.21.19/>
- 备用（Qoder Sites）：<https://projectpilot-khh5iex7ivp.qoder.website/>

### 演示视频

<p align="center">
  <a href="./demo录制.mp4"><img src="docs/assets/demo-video-cover.png" alt="ProjectPilot 演示视频（点击播放）"></a>
</p>

点击封面即可在 GitHub 上播放视频（仓库文件 `demo录制.mp4`）。时长 1 分 23 秒，覆盖材料输入、需求提取与确认、检索与最终推荐结果。

### 产品流程截图

#### 1. 上传 PDF 材料并查看标准化预览

<p align="center"><img src="docs/assets/demo-01-input.png" alt="项目需求输入"></p>

#### 2. 提取并确认需求

<p align="center"><img src="docs/assets/demo-02-requirements.png" alt="需求提取与确认"></p>

修改单条需求后保存为新版本，需求完整度实时更新；有未保存修改时，确认按钮会被禁用：

<p align="center"><img src="docs/assets/demo-03-edit.png" alt="需求编辑与版本保存"></p>

#### 3. 最终推荐结果

<p align="center"><img src="docs/assets/demo-04-results.png" alt="项目推荐结果"></p>

#### 4. 候选项目的证据核查与评分明细

<p align="center"><img src="docs/assets/demo-05-detail.png" alt="候选项目评分明细"></p>

#### 5. 三种输入形态

Word（DOCX）PDF 输入：

<p align="center"><img src="docs/assets/demo-06-docx.png" alt="DOCX 输入"></p>

纯文本输入：

<p align="center"><img src="docs/assets/demo-07-text.png" alt="纯文本输入"></p>


## 使用说明

### 配置模型 API Key（所有流程开始前必需）

需求分析、项目搜索与深度核查等全部功能均调用大模型，使用前需要先填写你自己的 API Key。目前仅支持 DeepSeek。

提供两个填写入口：

<div align="center">
<table width="100%">
<thead>
<tr><th align="center">入口</th><th align="center">位置</th><th align="center">说明</th></tr>
</thead>
<tbody>
<tr><td align="center">顶栏快捷输入</td><td align="center">主界面右上角「粘贴 DeepSeek API Key (sk-…)」输入框</td><td align="center">无需打开设置，输入后点击「保存」即可</td></tr>
<tr><td align="center">设置抽屉</td><td align="center">右上角「设置」→「模型 API Key」</td><td align="center">查看完整说明，保存或清除 Key</td></tr>
</tbody>
</table>
</div>

保存后顶栏状态从「API 未连接」变为「API 已连接」，即可提交材料并开始全部流程。

- Key 只保存在当前标签页的会话存储中：刷新无需重填，关闭标签页后自动清除；不会写入 localStorage，也不会保存到服务器。
- 保存 Key 即表示同意将其用于后续全部分析流程；这些步骤调用模型可能产生费用，费用以服务方实际计量为准。

顶栏快捷输入入口（右上角）：

<p align="center"><img src="docs/assets/guide-api-key-header.png" width="720" alt="顶栏 API Key 快捷输入"></p>

### 桌面宠物

页面右下角默认显示独角兽桌宠，会跟随流程状态自动切换姿态，并间歇性弹出气泡提示；按住桌宠可拖到屏幕任意位置。

**开启与关闭：**

- 关闭：右键点击桌宠，选择「关闭桌宠」；或在「设置 → 桌面宠物」中关闭「打开桌宠」开关。
- 开启：在「设置 → 桌面宠物」中重新打开「打开桌宠」开关。

**四个状态：**

<div align="center">
<table width="100%">
<thead>
<tr><th align="center">状态</th><th align="center">触发时机</th><th align="center">姿态</th></tr>
</thead>
<tbody>
<tr><td align="center">休息</td><td align="center">空闲或尚未开始任务</td><td align="center"><img src="docs/assets/pet-rest.png" width="150" alt="休息"></td></tr>
<tr><td align="center">工作</td><td align="center">检索与分析流程运行中</td><td align="center"><img src="docs/assets/pet-typing.png" width="150" alt="工作"></td></tr>
<tr><td align="center">疑问</td><td align="center">等待用户确认，或需要补充信息</td><td align="center"><img src="docs/assets/pet-question.png" width="150" alt="疑问"></td></tr>
<tr><td align="center">欢呼</td><td align="center">推荐结果生成、流程完成</td><td align="center"><img src="docs/assets/pet-cheer.png" width="150" alt="欢呼"></td></tr>
</tbody>
</table>
</div>

## 核心功能

<div align="center">
<table width="100%">
<thead>
<tr><th align="center">功能模块</th><th align="center">说明</th></tr>
</thead>
<tbody>
<tr><td align="center">项目输入</td><td align="center">上传 PDF / DOCX，或直接输入项目需求</td></tr>
<tr><td align="center">需求提取</td><td align="center">使用大模型提取项目目标、功能和技术约束</td></tr>
<tr><td align="center">需求确认</td><td align="center">用户检查、编辑并确认结构化需求</td></tr>
<tr><td align="center">查询规划</td><td align="center">根据确认后的需求生成搜索查询</td></tr>
<tr><td align="center">GitHub 检索</td><td align="center">通过 GitHub API 搜索候选仓库</td></tr>
<tr><td align="center">候选筛选</td><td align="center">对候选仓库去重和初步筛选</td></tr>
<tr><td align="center">README 采集</td><td align="center">获取并处理候选仓库 README</td></tr>
<tr><td align="center">混合检索</td><td align="center">结合 BM25、关键词评分和稠密向量检索</td></tr>
<tr><td align="center">排名融合</td><td align="center">使用 RRF 融合不同检索方式的结果</td></tr>
<tr><td align="center">项目分析</td><td align="center">展示候选项目资料及需求匹配分析</td></tr>
<tr><td align="center">来源信息</td><td align="center">保留部分 README 来源，作为分析参考</td></tr>
</tbody>
</table>
</div>

## 系统工作流程

```mermaid
flowchart TD
    A[项目需求：PDF / DOCX / 文本] --> B[文档解析与标准化]
    B --> C[大模型提取结构化需求]
    C --> D[用户检查与确认]
    D --> E[Query Planner 查询规划]
    E --> F[GitHub 仓库搜索]
    F --> G[候选去重与初筛]
    G --> H[README 采集与文本分块]
    H --> I[BM25 + 关键词 + Dense Retrieval]
    I --> J[RRF 排名融合]
    J --> K[候选项目分析]
    K --> L[推荐与比较结果]
```

### 检索流程

检索是 ProjectPilot 的核心流程之一：

1. 将用户确认后的需求转化为结构化信息；
2. 通过 Query Planner 生成多组搜索查询；
3. 调用 GitHub API 搜索并收集候选仓库；
4. 对候选仓库去重和初筛；
5. 获取 README 并切分为可检索的文本片段；
6. 使用 BM25、关键词评分和 Dense Retrieval 召回相关片段；
7. 使用 RRF 融合不同检索方式的排名，为后续项目分析提供材料。

### BM25 与混合检索

后端包含 BM25 检索实现，同时结合关键词评分和稠密向量检索。检索模块通过 Reciprocal Rank Fusion（RRF）融合多路排序结果。

相关代码入口：

- `backend/app/services/query_planner.py`
- `backend/app/services/github_client.py`
- `backend/app/services/search_execution.py`
- `backend/app/services/chunking.py`
- `backend/app/services/chunk_index.py`
- `backend/app/services/retrieval.py`
- `backend/app/services/evidence_bundle.py`

README 引用是辅助分析材料。检索相关性本身不等于候选项目已经满足某项需求。

## 技术栈

<div align="center">
<table width="100%">
<thead>
<tr><th align="center">层次</th><th align="center">技术</th></tr>
</thead>
<tbody>
<tr><td align="center">前端</td><td align="center">React 19、TypeScript、Vite 6</td></tr>
<tr><td align="center">后端</td><td align="center">Python 3.12+、FastAPI、Uvicorn</td></tr>
<tr><td align="center">数据校验</td><td align="center">Pydantic 2、pydantic-settings</td></tr>
<tr><td align="center">文档解析</td><td align="center">PyMuPDF、python-docx</td></tr>
<tr><td align="center">大模型</td><td align="center">DeepSeek API</td></tr>
<tr><td align="center">仓库发现</td><td align="center">GitHub REST API</td></tr>
<tr><td align="center">Embedding</td><td align="center">SiliconFlow API、<code>BAAI/bge-m3</code></td></tr>
<tr><td align="center">向量检索</td><td align="center">ChromaDB</td></tr>
<tr><td align="center">搜索数据持久化</td><td align="center">SQLAlchemy、Alembic、MySQL / PyMySQL</td></tr>
<tr><td align="center">对象存储</td><td align="center">本地开发存储；生产环境使用 S3 兼容存储</td></tr>
</tbody>
</table>
</div>

## 仓库结构

```text
ProjectPilot/
├── .env.example
├── README.md
├── README_CN.md
├── backend/
│   ├── pyproject.toml
│   ├── alembic.ini
│   ├── migrations/
│   └── app/
│       ├── main.py
│       ├── core/
│       ├── persistence/
│       ├── schemas/
│       └── services/
│           ├── candidate_review.py
│           ├── chunking.py
│           ├── chunk_index.py
│           ├── deep_check.py
│           ├── deep_review_logic.py
│           ├── deep_review_pipeline.py
│           ├── embedding_service.py
│           ├── evidence_bundle.py
│           ├── extraction_provider.py
│           ├── github_client.py
│           ├── parsing.py
│           ├── processing.py
│           ├── query_planner.py
│           ├── requirement_quality.py
│           ├── requirement_validation.py
│           ├── requirements.py
│           ├── retrieval.py
│           ├── search_execution.py
│           ├── search_routes.py
│           └── storage.py
└── frontend/
    ├── package.json
    ├── package-lock.json
    └── src/
        ├── main.tsx
        ├── api.ts
        ├── RequirementsPanel.tsx
        ├── SearchPanel.tsx
        ├── requirements.ts
        ├── search.ts
        └── styles.css
```



## 验证方式与局限

- 本次检查的 `master` 压缩包包含可运行的后端和前端应用配置，但不包含开发实验套件或完整自动化测试套件。
- GitHub 搜索和大模型分析结果依赖外部 API、凭证、调用限额及查询时的仓库状态。
- 检索排名表示内容与查询的相关程度，本身不能证明候选项目满足某项需求。
- 基于 README 的分析属于文档辅助，不等同于实际运行第三方源代码或完成完整安全审计。
- “信息不足”表示现有材料无法证明某项能力，不代表该能力一定不存在。
- 生产部署需要单独配置私有存储、数据库、凭证、网络和安全控制。

## 后续规划

- 持续优化查询规划和候选排序；
- 完善检索效果评估并整理评估方法；
- 改进候选项目比较和报告展示；
- 持续优化用户流程与部署文档。

以上为后续方向，不代表所有功能均已实现。

## 参与贡献

欢迎提交 Issue 和改进建议。反馈问题时，请提供最小复现示例、确认后的需求、出现问题的流程环节和相关错误信息。分享前请删除所有密钥和隐私数据。

## 致谢

ProjectPilot 在需求分析、代码实现、问题排查、功能联调和部署过程中使用 **Qoder** 辅助开发。

---

<p align="center">
  <b>ProjectPilot —— 让 GitHub 项目发现更加高效、有序。</b>
</p>
