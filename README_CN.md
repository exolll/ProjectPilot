# ProjectPilot 项目领航：AI 驱动的 GitHub 项目发现与推荐

> 将项目想法转化为结构化需求，通过智能查询规划和多路检索发现相关 GitHub 仓库，并辅助用户比较候选项目。

[![GitHub](https://img.shields.io/badge/GitHub-nlp--project-181717?logo=github)](https://github.com/exolll/nlp-project)
[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)

**在线体验：** [ProjectPilot](https://projectpilot-khh5iex7ivp.qoder.website/)  
**GitHub：** [exolll/nlp-project](https://github.com/exolll/nlp-project)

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

## 核心功能

| 功能模块 | 说明 |
|---|---|
| 项目输入 | 上传 PDF / DOCX，或直接输入项目需求 |
| 需求提取 | 使用大模型提取项目目标、功能和技术约束 |
| 需求确认 | 用户检查、编辑并确认结构化需求 |
| 查询规划 | 根据确认后的需求生成搜索查询 |
| GitHub 检索 | 通过 GitHub API 搜索候选仓库 |
| 候选筛选 | 对候选仓库去重和初步筛选 |
| README 采集 | 获取并处理候选仓库 README |
| 混合检索 | 结合 BM25、关键词评分和稠密向量检索 |
| 排名融合 | 使用 RRF 融合不同检索方式的结果 |
| 项目分析 | 展示候选项目资料及需求匹配分析 |
| 来源信息 | 保留部分 README 来源，作为分析参考 |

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

| 层次 | 技术 |
|---|---|
| 前端 | React 19、TypeScript、Vite 6 |
| 后端 | Python 3.12+、FastAPI、Uvicorn |
| 数据校验 | Pydantic 2、pydantic-settings |
| 文档解析 | PyMuPDF、python-docx |
| 大模型 | DeepSeek API |
| 仓库发现 | GitHub REST API |
| Embedding | SiliconFlow API、`BAAI/bge-m3` |
| 向量检索 | ChromaDB |
| 搜索数据持久化 | SQLAlchemy、Alembic、MySQL / PyMySQL |
| 对象存储 | 本地开发存储；生产环境使用 S3 兼容存储 |

## 仓库结构

```text
nlp-project/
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

## 本地运行

### 环境要求

- Python 3.12 或更高版本
- Node.js 和 npm
- Git

完整搜索和分析流程还依赖外部服务及凭证，包括 GitHub API、用户提供的 DeepSeek API Key、SiliconFlow Embedding、MySQL 和 ChromaDB。

### 1. 克隆仓库

```powershell
git clone --branch master --single-branch https://github.com/exolll/nlp-project.git
cd nlp-project
```

### 2. 配置后端

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e "./backend"
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

根据需要编辑 `.env`。不要将密钥提交到 Git。

### 3. 启动后端

在仓库根目录执行：

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

后端 API 地址：`http://127.0.0.1:8000`  
FastAPI 接口文档：`http://127.0.0.1:8000/docs`

### 4. 安装并启动前端

另开一个终端：

```powershell
cd frontend
npm ci
npm run dev
```

打开 Vite 输出的本地地址（当前配置使用 `http://127.0.0.1:5173/`）。

### 5. 构建前端

在 `frontend/` 目录执行：

```powershell
npm ci
npm run build
```

## 环境配置

仓库提供 `.env.example`。重要配置包括：

| 变量 | 用途 |
|---|---|
| `ENVIRONMENT` | 运行环境 |
| `STORAGE_BACKEND` | 本地或 S3 对象存储 |
| `LOCAL_STORAGE_DIRECTORY` | 本地对象存储目录 |
| `CORS_ORIGINS` | 允许访问的前端来源 |
| `DEEPSEEK_BASE_URL` / `DEEPSEEK_MODEL` | DeepSeek API 地址与模型 |
| `SILICONFLOW_API_KEY` | Embedding 服务凭证 |
| `EMBEDDING_MODEL` | Embedding 模型，当前配置为 `BAAI/bge-m3` |
| `EMBEDDING_ENABLED` | 开发时启用或关闭 Embedding |
| `CHROMA_PATH` | Chroma 本地持久化目录 |
| `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_DATABASE`、`MYSQL_USER`、`MYSQL_PASSWORD` | 搜索数据库连接 |
| `S3_*` | S3 兼容对象存储配置 |

**API Key 安全：** 应由用户在页面中提供 DeepSeek Key，并随模型请求传递。`.env.example` 中服务端 `DEEPSEEK_API_KEY` 明确要求留空。不要将密钥写入前端源码或提交到 Git。

如果只调试输入流程且暂时不使用 Embedding 服务，可参考 `.env.example` 设置 `EMBEDDING_ENABLED=false`。完整搜索和检索需要配置相应服务。

生产环境需要私有 S3 兼容存储，以及额外的数据库、网络和安全配置。不要将开发环境直接暴露到公网。

## 产品演示

### 在线体验

- 主入口（服务器直连，功能完整）：<http://47.94.21.19/>
- 备用（Qoder Sites）：<https://projectpilot-khh5iex7ivp.qoder.website/>

### 演示视频

[![ProjectPilot 演示视频（点击播放）]

时长 1 分 23 秒，覆盖材料输入、需求提取与确认、检索与最终推荐结果。视频文件与本文档同目录：`demo录制.mp4`。

### 产品流程截图

#### 1. 上传 PDF 材料并查看标准化预览

![项目需求输入](docs/assets/demo-01-input.png)

#### 2. 提取并确认需求

![需求提取与确认](docs/assets/demo-02-requirements.png)

修改单条需求后保存为新版本，需求完整度实时更新；有未保存修改时，确认按钮会被禁用：

![需求编辑与版本保存](docs/assets/demo-03-edit.png)

#### 3. 最终推荐结果

![项目推荐结果](docs/assets/demo-04-results.png)

#### 4. 候选项目的证据核查与评分明细

![候选项目评分明细](docs/assets/demo-05-detail.png)

#### 5. 三种输入形态

Word（DOCX）输入：

![DOCX 输入](docs/assets/demo-06-docx.png)

纯文本输入：

![纯文本输入](docs/assets/demo-07-text.png)

> 查询规划、GitHub 候选列表与检索片段界面的截图暂未随文档提供，可在在线体验中查看。所有截图均不包含 API Key、访问令牌、私人文档或个人信息。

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
