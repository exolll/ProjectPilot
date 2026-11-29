import { useSyncExternalStore, type ReactNode } from 'react'
import type { SaveStatus } from '../autosave'
import type { StageView } from '../adapters/stages'
import StageNav from './StageNav'
import { hasLlmApiKey, subscribeLlmKey } from '../api'
import logo from '../assets/logo.png'
import HomeKeyBar from './HomeKeyBar'

export type Connection = 'connecting' | 'ready' | 'error'

const MenuIcon = () => <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
  <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
</svg>

const GearIcon = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <circle cx="12" cy="12" r="3.4" stroke="currentColor" strokeWidth="1.6" />
  <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
</svg>

export default function AppShell({
  mode, title, titlePlaceholder, onTitleChange, onTitleCancel, saveStatus, saveMessage, onRetrySave,
  connection, stages, viewingStage, onSelectStage, onOpenHistory, onOpenSettings, onOpenApi, mock,
  onRestoreRetry, onDismissRestore, restoreNotice, children,
}: {
  mode: 'home' | 'task'
  title: string
  titlePlaceholder: string
  onTitleChange: (value: string) => void
  onTitleCancel: () => void
  saveStatus: SaveStatus
  saveMessage: string
  onRetrySave: () => void
  connection: Connection
  stages: StageView[] | null
  viewingStage: number
  onSelectStage: (stage: StageView) => void
  onOpenHistory: () => void
  onOpenSettings: () => void
  onOpenApi: () => void
  mock: boolean
  onRestoreRetry?: () => void
  onDismissRestore?: () => void
  restoreNotice?: string
  children: ReactNode
}) {
  const keyApplied = useSyncExternalStore(subscribeLlmKey, hasLlmApiKey)
  return <div className="app">
    <header className="shell-header">
      <div className="shell-row">
        <button type="button" className="icon-button" onClick={onOpenHistory} aria-label="打开任务历史" title="任务历史">
          <MenuIcon />
        </button>
        <a className="brand" href="#/" aria-label="ProjectPilot 首页"><img className="brand-logo" src={logo} alt="ProjectPilot" /></a>
        <span className="shell-divider" aria-hidden="true" />
        {mode === 'task'
          ? <input
              className="shell-title" value={title} maxLength={80} spellCheck={false} aria-label="任务标题"
              placeholder={titlePlaceholder} title={title || titlePlaceholder}
              onChange={event => onTitleChange(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur()
                if (event.key === 'Escape') { onTitleCancel(); event.currentTarget.blur() }
              }}
            />
          : <span className="shell-title placeholder">{titlePlaceholder}</span>}
        <span className="shell-spacer" />
        <button type="button" className={`api-chip ${keyApplied ? connection : 'unconfigured'}`} onClick={onOpenApi} title={keyApplied ? '打开 API 配置' : '尚未填写 API Key，点击打开配置'}>
          <i aria-hidden="true" />{!keyApplied ? 'API 未连接' : connection === 'ready' ? 'API 已连接' : connection === 'connecting' ? '连接中…' : '连接失败'}
        </button>
        <HomeKeyBar mock={mock} />
        <button type="button" className="settings-button" onClick={onOpenSettings} aria-label="打开设置" title="设置">
          <GearIcon /><span>设置</span>
        </button>
      </div>
      {stages && mode === 'task' && <StageNav stages={stages} viewing={viewingStage} onSelect={onSelectStage} interactive />}
      {restoreNotice && <div className="restore-bar" role="alert">
        <span>{restoreNotice}</span>
        <span className="restore-actions">
          {onRestoreRetry && <button type="button" className="text-button" onClick={onRestoreRetry}>重试恢复</button>}
          {onDismissRestore && <button type="button" className="text-button restore-dismiss" onClick={onDismissRestore} aria-label="关闭恢复提示">×</button>}
        </span>
      </div>}
    </header>
    <main className="shell-main" data-stage={mode === 'task' ? viewingStage : 'home'}>
      {children}
    </main>
  </div>
}