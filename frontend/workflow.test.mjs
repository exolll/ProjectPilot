import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const reactUrl = pathToFileURL(require.resolve('react')).href

const compile = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText).toString('base64')}`
const searchUrl = compile(await readFile(new URL('./src/search.ts', import.meta.url), 'utf8'))
const historyUrl = compile(await readFile(new URL('./src/history.ts', import.meta.url), 'utf8'))
// api.ts 依赖 import.meta.env（Vite 专用）；纯逻辑测试用最小桩替代，不触发任何网络。
const apiStubUrl = compile(`
export class Failure extends Error { constructor(status, info) { super(info.message); this.status = status; this.info = info } }
export function hasFlowConsent() { return false }
export function hasLlmApiKey() { return false }
export function subscribeLlmKey() { return () => {} }
export async function request() { throw new Error('stub: no network in unit tests') }
`)
const flowUrl = compile((await readFile(new URL('./src/workflow/recommendationFlow.ts', import.meta.url), 'utf8'))
  .replace("from 'react'", `from '${reactUrl}'`)
  .replace("from '../api'", `from '${apiStubUrl}'`)
  .replace("from '../search'", `from '${searchUrl}'`))
const flow = await import(flowUrl)
const history = await import(historyUrl)

// 阶段信号读取：用最小桩替代网络与校验，专注验证“旧 revision 的 Run 是否被忽略”。
const signalsStubUrl = compile(`
export class Failure extends Error { constructor(status, info) { super(info.message); this.status = status; this.info = info } }
export function latestProjectTopic() { return null }
export function validateDeepReview(value) { return value }
export async function readDocumentRequirements() { return globalThis.__signalsFixture.doc }
export async function readRun() { return globalThis.__signalsFixture.run }
export async function readDeepReview() { globalThis.__signalsFixture.reviewReads += 1; return globalThis.__signalsFixture.review }
`)
const workflowUrl = compile((await readFile(new URL('./src/adapters/workflow.ts', import.meta.url), 'utf8'))
  .replace("from '../api'", `from '${signalsStubUrl}'`)
  .replace("from '../requirements'", `from '${signalsStubUrl}'`)
  .replace("from '../search'", `from '${signalsStubUrl}'`)
  .replace("from '../services/requirements'", `from '${signalsStubUrl}'`)
  .replace("from '../services/search'", `from '${signalsStubUrl}'`))
const workflow = await import(workflowUrl)

const run = overrides => ({
  run_id: 'run-1', task_id: 'task-1', confirmed_revision_id: 'rev-1',
  status: 'running', pipeline_status: 'running', ...overrides,
})

test('deriveFlowStep maps only real backend states to user steps', () => {
  assert.equal(flow.deriveFlowStep(null, null), 'search')
  assert.equal(flow.deriveFlowStep(run({}), null), 'search')
  assert.equal(flow.deriveFlowStep(run({ evidence_status: 'published' }), null), 'screening')
  assert.equal(flow.deriveFlowStep(run({ evidence_status: 'published', retrieval_status: 'partial' }), null), 'evidence')
  const review = { status: 'running', report: null }
  assert.equal(flow.deriveFlowStep(run({}), review), 'deep')
  assert.equal(flow.deriveFlowStep(run({}), { status: 'completed', report: { ranking: {} } }), 'ranking')
  // 报告已发布但没有排名时不得前移到 ranking。
  assert.equal(flow.deriveFlowStep(run({}), { status: 'partial', report: { ranking: null } }), 'deep')
})

test('deepReviewPrereqMet matches backend prerequisites and skips deep-check', () => {
  assert.equal(flow.deepReviewPrereqMet(null), false)
  assert.equal(flow.deepReviewPrereqMet(run({ dispatch_closed: true, plan_status: 'published', retrieval_status: 'ready' })), true)
  assert.equal(flow.deepReviewPrereqMet(run({ dispatch_closed: true, plan_status: 'published', retrieval_status: 'partial' })), true)
  assert.equal(flow.deepReviewPrereqMet(run({ dispatch_closed: false, plan_status: 'published', retrieval_status: 'ready' })), false)
  assert.equal(flow.deepReviewPrereqMet(run({ dispatch_closed: true, plan_status: 'draft', retrieval_status: 'ready' })), false)
  assert.equal(flow.deepReviewPrereqMet(run({ dispatch_closed: true, plan_status: 'published', retrieval_status: 'failed' })), false)
  // deep_check 不参与前置判断：deep-check 不是 deep-review 的必要步骤。
  assert.equal(flow.deepReviewPrereqMet(run({ dispatch_closed: true, plan_status: 'published', retrieval_status: 'ready', deep_check: null })), true)
})

test('runFailure reports failed and interrupted runs without masking them', () => {
  assert.equal(flow.runFailure(null), '')
  assert.equal(flow.runFailure(run({})), '')
  assert.match(flow.runFailure(run({ pipeline_status: 'failed', error_code: 'SEARCH_FAILED' })), /SEARCH_FAILED/)
  assert.match(flow.runFailure(run({ pipeline_status: 'interrupted' })), /中断/)
  assert.equal(flow.runFailure(run({ pipeline_status: 'completed', status: 'partial' })), '')
  assert.equal(flow.runFailure(run({ pipeline_status: 'failed', status: 'failed', error_code: 'SEARCH_PARTIAL' })), '')
  assert.equal(flow.runFailure(run({ pipeline_status: 'failed', status: 'failed', search_status: 'partial' })), '')
})

test('flowStepList exposes the five real user-facing steps in order', () => {
  assert.deepEqual(flow.flowStepList.map(step => step.key), ['search', 'screening', 'evidence', 'deep', 'ranking'])
  assert.ok(flow.flowStepList.every(step => step.label.length > 0))
})

test('uiStore persists autoFlow records and survives their absence', () => {
  const storage = new Map()
  const pick = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }
  let state = history.emptyUi()
  state = history.patchTask(state, 'task-1', { autoFlow: { revisionId: 'rev-1', runId: 'run-1', step: 'deep', startedAt: '2026-11-29T00:00:00.000Z' } })
  history.writeUi(pick, state)
  const read = history.readUi(pick)
  assert.equal(read.error, '')
  assert.deepEqual(read.state.tasks['task-1'].autoFlow, { revisionId: 'rev-1', runId: 'run-1', step: 'deep', startedAt: '2026-11-29T00:00:00.000Z' })
  // 旧版本记录（无 autoFlow 字段）仍可解析，不会因缺字段丢弃任务。
  storage.set(history.uiStorageKey, JSON.stringify({ version: 1, tasks: { 'task-2': { title: null, autoTitle: null, titleEdited: false, revisionId: null, runId: null, stage: 2, updatedAt: '' } }, last: null }))
  const legacy = history.readUi(pick)
  assert.equal(legacy.state.tasks['task-2'].autoFlow, null)
  assert.equal(legacy.state.tasks['task-2'].stage, 2)
  // 无效 autoFlow 记录被拒绝为 null，不产生伪造的运行状态。
  storage.set(history.uiStorageKey, JSON.stringify({ version: 1, tasks: { 'task-3': { autoFlow: { revisionId: '', step: 'deep' } } }, last: null }))
  assert.equal(history.readUi(pick).state.tasks['task-3'].autoFlow, null)
})

test('stage signals ignore a search run that belongs to an older revision', async () => {
  const fixture = {
    doc: {
      extraction: { status: 'completed' },
      revisions: [{ revision_id: 'rev-2', revision_number: 2, status: 'confirmed' }],
      latest_revision_id: 'rev-2',
    },
    run: { confirmed_revision_id: 'rev-1', evidence_status: 'published' },
    review: { revision_id: 'rev-1', report: { ranking: {} } },
    reviewReads: 0,
  }
  globalThis.__signalsFixture = fixture
  const stale = await workflow.loadStageSignals({
    taskId: 'task-1', documentId: 'doc-1', inputCompleted: true,
    runId: 'run-old', confirmedRevisionId: 'rev-1',
  })
  assert.equal(stale.signals.confirmedRevisionId, 'rev-2')
  assert.equal(stale.signals.extractionCompleted, true)
  // 旧 Run 完全不能参与阶段判定，也不应再读取它的深度核查。
  assert.equal(stale.signals.run, null)
  assert.equal(fixture.reviewReads, 0)

  fixture.run = { confirmed_revision_id: 'rev-2', evidence_status: 'published' }
  fixture.review = { revision_id: 'rev-2', report: { ranking: {} } }
  const current = await workflow.loadStageSignals({
    taskId: 'task-1', documentId: 'doc-1', inputCompleted: true,
    runId: 'run-new', confirmedRevisionId: 'rev-1',
  })
  assert.deepEqual(current.signals.run, {
    confirmedRevisionId: 'rev-2', evidencePublished: true, deepReviewPublished: true, rankingAvailable: true,
  })
  assert.equal(fixture.reviewReads, 1)
  delete globalThis.__signalsFixture
})
