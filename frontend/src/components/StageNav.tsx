import { Fragment } from 'react'
import type { StageView } from '../adapters/stages'

// 用户只看到三个大阶段；内部六个阶段仍用于门控、恢复与审计。
// 提交需求=内部1（上传/文本输入页），确认需求=内部2-3（提取与确认工作台），智能推荐=内部4-6。
const segments: { label: string; indexes: number[] }[] = [
  { label: '提交需求', indexes: [1] },
  { label: '确认需求', indexes: [2, 3] },
  { label: '智能推荐', indexes: [4, 5, 6] },
]

export default function StageNav({ stages, viewing, onSelect, interactive = true }: {
  stages: StageView[]
  viewing: number
  onSelect: (stage: StageView) => void
  interactive?: boolean
}) {
  return <nav className="stage-nav stage-nav-user" aria-label="流程阶段">
    {segments.map((segment, index) => {
      const members = segment.indexes.map(i => stages[i - 1]).filter(Boolean)
      const done = members.every(stage => stage.done)
      const reachable = members.some(stage => stage.reachable || stage.done || stage.current)
      const isViewing = members.some(stage => stage.index === viewing)
      const currentStage = members.find(stage => stage.current)
      const target = members.find(stage => stage.index === viewing)
        ?? currentStage
        ?? members.find(stage => stage.reachable || stage.done)
        ?? members[0]
      const blocked = !interactive || (!reachable && !done)
      return <Fragment key={segment.label}>
        <button
          type="button"
          className={`stage-node user-segment${done ? ' done' : ''}${currentStage && !isViewing ? ' current' : ''}${isViewing ? ' viewing' : ''}${members.some(stage => stage.stale) ? ' stale' : ''}`}
          aria-current={isViewing ? 'step' : undefined}
          aria-disabled={blocked || undefined}
          aria-label={`${segment.label}${done ? '（已完成）' : currentStage ? '（进行中）' : '（未开始）'}`}
          title={blocked ? '请先完成前面的步骤' : `前往「${segment.label}」`}
          onClick={() => { if (!blocked && target) onSelect(target) }}
        >
          <span className="stage-circle" aria-hidden="true">{done ? '✓' : index + 1}</span>
          <span className="stage-name">{segment.label}</span>
        </button>
        {index < segments.length - 1 && <span className={`stage-seg${done ? ' done' : ''}`} aria-hidden="true" />}
      </Fragment>
    })}
  </nav>
}
