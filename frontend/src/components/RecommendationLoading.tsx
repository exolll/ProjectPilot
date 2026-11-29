import type { FlowState } from '../workflow/recommendationFlow'
import { flowStepList } from '../workflow/recommendationFlow'

// 五个步骤全部来自后端真实状态；不使用假进度条或预估计时器。
export default function RecommendationLoading({ state, onRetry, onOpenSettings }: {
  state: FlowState
  onRetry: () => void
  onOpenSettings: () => void
}) {
  const currentIndex = flowStepList.findIndex(step => step.key === state.step)
  const running = state.status === 'running'
  return <section className="recommendation-loading" aria-label="智能推荐进行中">
    <div className="loading-card card">
      <header className="loading-head">
        <h2>{state.status === 'done' ? '推荐结果已生成' : '正在为你寻找合适的项目'}</h2>
        <p className="muted">全程自动执行，无需再次授权；进度来自后端真实状态，页面刷新不会重复发起付费调用。</p>
      </header>
      <ol className="loading-steps">
        {flowStepList.map((step, index) => {
          const stepState = state.status === 'error' && index === currentIndex ? 'error'
            : state.status === 'done' ? 'done'
            : index < currentIndex ? 'done'
            : index === currentIndex ? (running ? 'active' : state.status === 'needs_key' ? 'blocked' : 'active')
            : 'pending'
          return <li key={step.key} className={`loading-step ${stepState}`} data-step={step.key}>
            <span className="loading-step-icon" aria-hidden="true">
              {stepState === 'done' ? '✓' : stepState === 'active' ? <span className="spinner" /> : stepState === 'error' ? '!' : index + 1}
            </span>
            <span className="loading-step-label">{step.label}</span>
            <span className="loading-step-state">
              {stepState === 'done' ? '完成' : stepState === 'active' ? '进行中' : stepState === 'error' ? '遇到问题' : stepState === 'blocked' ? '等待 API Key' : '等待中'}
            </span>
          </li>
        })}
      </ol>
      {state.status === 'needs_key' && <div className="loading-notice warning" role="alert">
        <p>{state.message || '需要模型 API Key 才能继续。'}</p>
        <button type="button" className="primary" onClick={onOpenSettings}>去设置保存 Key</button>
      </div>}
      {state.status === 'paused' && <div className="loading-notice">
        <p>{state.message}</p>
        <button type="button" className="primary" onClick={onRetry}>重试（仅读取进度）</button>
      </div>}
      {state.status === 'error' && <div className="loading-notice error" role="alert">
        <p><strong>「{flowStepList[currentIndex]?.label ?? '流程'}」遇到问题：</strong>{state.error}</p>
        {state.message && <p className="muted">{state.message}</p>}
        <div className="loading-actions">
          <button type="button" className="primary" onClick={onRetry}>重试当前步骤</button>
          <button type="button" className="secondary" onClick={onOpenSettings}>检查 API Key 设置</button>
        </div>
      </div>}
      {running && state.message && <p className="loading-message muted" aria-live="polite">{state.message}</p>}
      <footer className="loading-foot muted">
        <span>本流程使用你在设置中保存的 API Key；已同意的授权不会再次询问。</span>
        {state.runId && <span className="loading-run">运行标识已保存，可随时在技术审计中核对。</span>}
      </footer>
    </div>
  </section>
}
