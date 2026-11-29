import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Failure, hasFlowConsent, hasLlmApiKey, request, subscribeLlmKey } from '../api'
import {
  deepReviewPayload, reserveSearch, restoreSearch, shouldPollDeepReview, shouldPollSearch,
  validateDeepReview,
  type DeepReviewOperation, type SearchAttempt, type SearchRun,
} from '../search'

export type FlowStep = 'search' | 'screening' | 'evidence' | 'deep' | 'ranking'
export type FlowStatus = 'idle' | 'needs_key' | 'running' | 'paused' | 'error' | 'done'

export const flowStepList: { key: FlowStep; label: string }[] = [
  { key: 'search', label: '搜索相关项目' },
  { key: 'screening', label: '筛选候选项目' },
  { key: 'evidence', label: '核查项目证据' },
  { key: 'deep', label: '深度分析项目' },
  { key: 'ranking', label: '生成推荐结果' },
]

const stepOrder: FlowStep[] = flowStepList.map(step => step.key)

// 纯函数：由后端真实状态推导当前步骤；不做任何乐观前移。
export function deriveFlowStep(run: SearchRun | null, review: DeepReviewOperation | null): FlowStep {
  if (review?.report?.ranking) return 'ranking'
  if (review) return 'deep'
  if (!run) return 'search'
  if (run.evidence_status !== 'published') return 'search'
  if (run.retrieval_status !== 'ready' && run.retrieval_status !== 'partial') return 'screening'
  return 'evidence'
}

// 运行是否已到可以发起 deep-review 的前置状态（与后端校验一致；deep-check 不是前置）。
export function deepReviewPrereqMet(run: SearchRun | null): boolean {
  return !!run && run.dispatch_closed === true && run.plan_status === 'published'
    && (run.retrieval_status === 'ready' || run.retrieval_status === 'partial')
}

class RunMismatchError extends Error {}

export function runFailure(run: SearchRun | null): string {
  if (!run) return ''
  if (run.error_code === 'SEARCH_PARTIAL' || run.search_status === 'partial') return ''
  if (run.pipeline_status === 'failed' || run.status === 'failed') {
    return `搜索运行失败${run.error_code || run.pipeline_error_code ? `（${run.error_code || run.pipeline_error_code}）` : ''}；已保存的结果仍可在技术审计中查看。`
  }
  if (run.pipeline_status === 'interrupted' || run.status === 'interrupted') return '搜索运行已中断；不会自动续跑或新建运行，可在技术审计中查看原始状态。'
  return ''
}

export interface FlowState {
  status: FlowStatus
  step: FlowStep
  run: SearchRun | null
  review: DeepReviewOperation | null
  runId: string | null
  message: string
  error: string
}

const idleState: FlowState = { status: 'idle', step: 'search', run: null, review: null, runId: null, message: '', error: '' }

export interface RecommendationFlowOptions {
  taskId: string | null
  revisionId: string | null
  // 仅当处于推荐流程视图时为 true；卸载或切换任务即停止轮询。
  active: boolean
  // 恢复用：uiStore 中已持久化的 runId（刷新后 sessionStorage 丢失时兜底，只读 GET）。
  knownRunId?: string | null
  onRunId?: (runId: string) => void
  onStep?: (step: FlowStep, runId: string | null) => void
  onDone?: () => void
}

export interface RecommendationFlowApi {
  state: FlowState
  keyReady: boolean
  retry: () => void
  refresh: () => void
}

const SEARCH_POLL_BUDGET = 200
const REVIEW_POLL_BUDGET = 240
const POLL_INTERVAL = 2500

export function useRecommendationFlow(options: RecommendationFlowOptions): RecommendationFlowApi {
  const { taskId, revisionId, active, knownRunId, onRunId, onStep, onDone } = options
  const [state, setState] = useState<FlowState>(idleState)
  const [nonce, setNonce] = useState(0)
  const keyReady = useSyncExternalStore(subscribeLlmKey, hasFlowConsent)
  const scopeRef = useRef<AbortController | null>(null)
  const attemptRef = useRef<SearchAttempt | null>(null)
  const busyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const searchPolls = useRef(0)
  const reviewPolls = useRef(0)
  const doneRef = useRef(false)
  // 跨任务隔离：taskId/revisionId 变化即视为新作用域，绝不复用上一个任务的幂等记录或 runId。
  const scopeKeyRef = useRef<string | null>(null)
  const createdHereRef = useRef(false)
  const ignoreKnownRef = useRef(false)
  const cb = useRef({ onRunId, onStep, onDone })
  cb.current = { onRunId, onStep, onDone }
  // stateRef：供异步链路读取最新 run，避免闭包过期。
  const stateRef = useRef<FlowState>(idleState)
  stateRef.current = state

  const retry = useCallback(() => { searchPolls.current = 0; reviewPolls.current = 0; setNonce(value => value + 1) }, [])
  const refresh = retry

  useEffect(() => {
    doneRef.current = false
    if (!active || !taskId || !revisionId) { setState(idleState); return }
    const scopeKey = `${taskId}:${revisionId}`
    const scopeChanged = scopeKeyRef.current !== scopeKey
    scopeKeyRef.current = scopeKey
    if (scopeChanged) { attemptRef.current = null; createdHereRef.current = false; ignoreKnownRef.current = false }
    const scope = new AbortController()
    scopeRef.current = scope
    busyRef.current = false
    searchPolls.current = 0
    reviewPolls.current = 0
    setState(previous => ({ ...idleState, status: 'running', step: 'search', runId: scopeChanged ? null : previous.runId }))

    const storageKey = `projectpilot.search.${taskId}.${revisionId}`
    const alive = () => scopeRef.current === scope && !scope.signal.aborted
    const patch = (partial: Partial<FlowState>) => { if (alive()) setState(previous => ({ ...previous, ...partial })) }

    async function call<T>(path: string, method: 'GET' | 'POST', body?: unknown, key?: string): Promise<T> {
      const controller = new AbortController()
      const abort = () => controller.abort()
      scope.signal.addEventListener('abort', abort, { once: true })
      if (scope.signal.aborted) controller.abort()
      const timeout = setTimeout(abort, 20000)
      try { return await request<T>(path, method, controller.signal, body ?? {}, key) }
      catch (value) { if (controller.signal.aborted && !scope.signal.aborted) throw new Error('请求超时，结果未确认；不会自动重发。'); throw value }
      finally { clearTimeout(timeout); scope.signal.removeEventListener('abort', abort) }
    }

    function reportStep(step: FlowStep, runId: string | null) {
      patch({ step })
      cb.current.onStep?.(step, runId)
    }

    async function pollReview(runId: string): Promise<void> {
      if (!alive()) return
      let review: DeepReviewOperation | null = null
      try {
        review = await call<DeepReviewOperation>(
          `/tasks/${encodeURIComponent(taskId!)}/search-runs/${encodeURIComponent(runId)}/deep-review`, 'GET')
        review = validateDeepReview(review, taskId!, revisionId!, runId)
      } catch (value) {
        if (!alive()) return
        if (value instanceof Failure && value.status === 404) review = null
        else {
          patch({ status: 'paused', error: value instanceof Error ? value.message : '深度核查读取失败', message: '读取已暂停；点击「重试」只执行 GET，不会重发模型调用。' })
          return
        }
      }
      if (!alive()) return
      if (!review) {
        // 未授权过 deep-review：仅在用户本次会话已一次性同意（保存 Key 时 OK）后才 POST；manifest 保证不会重复计费。
        if (!hasFlowConsent()) {
          patch({ status: 'needs_key', step: 'deep', error: '', message: '深度分析需要模型 API Key。请在设置中保存 Key 并同意后继续。' })
          return
        }
        if (!deepReviewPrereqMet(stateRef.current.run)) {
          patch({ status: 'paused', step: 'deep', message: '检索证据尚未就绪，深度分析暂不能开始；点击「重试」重新读取。', error: '' })
          return
        }
        try {
          const posted = await call<DeepReviewOperation>(
            `/tasks/${encodeURIComponent(taskId!)}/search-runs/${encodeURIComponent(runId)}/deep-review`,
            'POST', deepReviewPayload(revisionId!))
          review = validateDeepReview(posted, taskId!, revisionId!, runId)
        } catch (value) {
          if (!alive()) return
          patch({ status: 'error', step: 'deep', error: value instanceof Error ? value.message : '深度核查提交结果未确认', message: '提交结果未确认；点击「重试」先 GET 查询已有结果，不会盲目重发。' })
          return
        }
      }
      if (!alive() || !review) return
      patch({ review, runId, status: 'running', step: deriveFlowStep(stateRef.current.run, review), error: '' })
      cb.current.onStep?.(deriveFlowStep(stateRef.current.run, review), runId)
      if (review.report?.ranking) { finish(review, runId); return }
      if (review.status === 'failed' || (review.status === 'unknown' && !review.report)) {
        patch({ status: 'error', step: 'deep', error: `深度核查${review.status === 'failed' ? '失败' : '结果未知'}${review.error_code ? `（${review.error_code}）` : ''}`, message: '已保存的部分结果可在技术审计中查看；系统不会自动重试或新建运行。' })
        return
      }
      if (!shouldPollDeepReview(review)) {
        if (review.report && !review.report.ranking) {
          patch({ status: 'error', step: 'ranking', error: '报告已发布但没有生成确定性排名', message: '可在技术审计中查看原始报告状态；系统不会编造排名。' })
        } else if (!review.report) {
          patch({ status: 'paused', step: 'deep', message: '深度核查尚未发布报告且已停止自动轮询；点击「重试」重新读取。', error: '' })
        }
        return
      }
      if (++reviewPolls.current >= REVIEW_POLL_BUDGET) {
        patch({ status: 'paused', step: 'deep', message: '自动读取已达到本轮上限；点击「重试」继续只读查询，不会重发模型调用。', error: '' })
        return
      }
      timerRef.current = setTimeout(() => void pollReview(runId), POLL_INTERVAL)
    }

    function finish(review: DeepReviewOperation, runId: string) {
      if (doneRef.current || !alive()) return
      doneRef.current = true
      patch({ status: 'done', step: 'ranking', review, message: '推荐结果已生成。' })
      cb.current.onStep?.('ranking', runId)
      cb.current.onDone?.()
    }

    async function pollRun(runId: string): Promise<void | 'mismatch'> {
      if (!alive()) return
      let run: SearchRun
      try {
        run = await call<SearchRun>(`/tasks/${encodeURIComponent(taskId!)}/search-runs/${encodeURIComponent(runId)}`, 'GET')
        if (run.task_id !== taskId || run.confirmed_revision_id !== revisionId || run.run_id !== runId) throw new RunMismatchError('搜索运行与当前任务或版本不匹配。')
      } catch (value) {
        if (!alive()) return
        // 继承来的 runId 不属于本任务（历史脏数据）：交由 startSearch 丢弃后重新发起，而不是永久 paused。
        if (value instanceof RunMismatchError && !createdHereRef.current) return 'mismatch'
        patch({ status: 'paused', error: value instanceof Error ? value.message : '读取失败', message: '读取已暂停；点击「重试」只执行 GET，不会重新调用模型或 GitHub。' })
        return
      }
      if (!alive()) return
      attemptRef.current = attemptRef.current && attemptRef.current.run_id ? attemptRef.current : { ...(attemptRef.current ?? { key: '', payload: undefined as never }), run_id: runId } as SearchAttempt
      stateRef.current = { ...stateRef.current, run, runId }
      const failure = runFailure(run)
      if (failure) {
        patch({ run, runId, status: 'error', step: deriveFlowStep(run, null), error: failure, message: '不会自动新建运行或掩盖失败；原始状态保留在技术审计中。' })
        return
      }
      const step = deriveFlowStep(run, null)
      patch({ run, runId, status: 'running', step, error: '', message: '' })
      cb.current.onStep?.(step, runId)
      const runPolling = shouldPollSearch(run)
      if (deepReviewPrereqMet(run) && !runPolling) { void pollReview(runId); return }
      if (deepReviewPrereqMet(run)) { void pollReview(runId) }
      if (runPolling) {
        if (++searchPolls.current >= SEARCH_POLL_BUDGET) {
          patch({ status: 'paused', message: '自动读取已暂停（达到轮询上限）；点击「重试」继续只读查询，不会重新发起搜索。', error: '' })
          return
        }
        timerRef.current = setTimeout(() => void pollRun(runId), POLL_INTERVAL)
      } else if (!deepReviewPrereqMet(run)) {
        patch({ status: 'paused', step, message: '运行已停止但深度分析前置条件未满足；点击「重试」重新读取状态，不会新建运行。', error: '' })
      }
    }

    async function startSearch(): Promise<void> {
      if (!alive() || busyRef.current) return
      busyRef.current = true
      try {
        // round 0：正常解析 runId；round 1：仅在继承的 runId 与本任务不匹配时，丢弃脏数据后重新发起。
        for (let round = 0; round < 2 && alive(); round += 1) {
          let runId: string | null = attemptRef.current?.run_id ?? null
          if (!runId && !ignoreKnownRef.current) {
            // 恢复：sessionStorage 中的既有 attempt（含刷新前预留的幂等键）优先。
            try {
              const restored = restoreSearch(sessionStorage, storageKey, revisionId!)
              runId = restored?.run_id ?? null
              if (restored) attemptRef.current = restored
            } catch (value) {
              patch({ status: 'error', step: 'search', error: value instanceof Error ? value.message : '会话存储不可用', message: '为避免重复计费已停止提交；请恢复会话存储后重试。' })
              return
            }
          }
          if (!runId && (!knownRunId || ignoreKnownRef.current) && !hasFlowConsent()) {
            patch({ status: 'needs_key', step: 'search', message: '开始搜索需要模型 API Key。请在设置中保存 Key 并同意后继续。' })
            return
          }
          if (!runId) {
            if (knownRunId && !ignoreKnownRef.current) { runId = knownRunId }
            else {
              // 全新提交：reserveSearch 会复用同 tab 内已预留的幂等键，绝不会生成第二个 UUID。
              let attempt: SearchAttempt
              try { attempt = reserveSearch(sessionStorage, storageKey, revisionId!) }
              catch { patch({ status: 'error', step: 'search', error: '无法可靠保存幂等记录，已停止提交。', message: '请恢复会话存储后重试；不要清除记录。' }); return }
              attemptRef.current = attempt
              try {
                const created = await call<SearchRun>(`/tasks/${encodeURIComponent(taskId!)}/search-runs`, 'POST', attempt.payload, attempt.key)
                if (!alive()) return
                if (created.task_id !== taskId || created.confirmed_revision_id !== revisionId || !created.run_id) throw new Error('返回运行与当前版本不匹配，保留原幂等键。')
                runId = created.run_id
                createdHereRef.current = true
                const next = { ...attempt, run_id: runId }
                attemptRef.current = next
                try { sessionStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* run 已受理；恢复仍可用 knownRunId */ }
                stateRef.current = { ...stateRef.current, run: created, runId }
                patch({ run: created, runId, status: 'running', step: 'search', error: '' })
                cb.current.onRunId?.(runId)
                cb.current.onStep?.('search', runId)
              } catch (value) {
                if (!alive()) return
                patch({ status: 'error', step: 'search', error: value instanceof Error ? value.message : '提交结果未确认', message: '提交未确认成功；原载荷与幂等键已保留，点击「重试」只会重发同一次请求，不会新建运行。' })
                return
              }
            }
          }
          if (!alive() || !runId) return
          cb.current.onRunId?.(runId)
          const mismatch = await pollRun(runId)
          if (mismatch !== 'mismatch' || createdHereRef.current || !alive()) return
          attemptRef.current = null
          ignoreKnownRef.current = true
          try { sessionStorage.removeItem(storageKey) } catch { /* 脏记录不可删也已被 ignoreKnownRef 屏蔽 */ }
        }
      } finally { busyRef.current = false }
    }

    void startSearch()
    return () => { scope.abort(); clearTimeout(timerRef.current); timerRef.current = undefined; scopeRef.current = null }
    // keyReady 变化（保存 Key + 同意）时自动恢复流程；nonce 支持手动重试。
  }, [active, taskId, revisionId, knownRunId, keyReady, nonce])

  return { state, keyReady, retry, refresh }
}
