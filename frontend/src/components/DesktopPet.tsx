import { useEffect, useRef, useState } from 'react'
import { flowStepList, type FlowState } from '../workflow/recommendationFlow'
import petTyping from '../assets/pet/pet-typing.png'
import petQuestion from '../assets/pet/pet-question.png'
import petRest from '../assets/pet/pet-rest.png'
import petCheer from '../assets/pet/pet-cheer.png'

const poseImages = { typing: petTyping, question: petQuestion, rest: petRest, cheer: petCheer } as const
type Pose = keyof typeof poseImages

// 姿势与气泡文案全部来自真实流程状态；动画为 CSS 关键帧，不新增任何请求。
export default function DesktopPet({ state, cheer, enabled, onEnabledChange }: {
  state: FlowState
  cheer: boolean
  enabled: boolean
  onEnabledChange: (on: boolean) => void
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [bubbleOn, setBubbleOn] = useState(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  const pose: Pose = cheer || state.status === 'done' ? 'cheer'
    : state.status === 'running' ? 'typing'
    : state.status === 'idle' ? 'rest'
    : 'question'
  const stepLabel = flowStepList.find(step => step.key === state.step)?.label ?? '处理'
  const bubble = pose === 'cheer' ? '推荐结果出来啦！'
    : pose === 'typing' ? `正在${stepLabel}…`
    : pose === 'question'
      ? (state.status === 'needs_key' ? '还没连 API 哦，先在首页保存 Key'
        : state.status === 'error' ? '流程遇到问题，看看页面提示吧'
        : '流程暂停了，点「重试」继续读进度')
    : '我在这等你，改需求随时叫我'

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null) }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', onKey) }
  }, [menu])

  // 气泡不常驻：短暂显现后隐藏，隔几秒再出现一次；状态/文案变化时立即重新显现。
  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | undefined
    let showTimer: ReturnType<typeof setTimeout> | undefined
    let alive = true
    const show = () => {
      if (!alive) return
      setBubbleOn(true)
      hideTimer = setTimeout(() => {
        if (!alive) return
        setBubbleOn(false)
        showTimer = setTimeout(show, 7000)
      }, 3200)
    }
    show()
    return () => { alive = false; clearTimeout(hideTimer); clearTimeout(showTimer) }
  }, [pose, bubble])

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    const rect = wrapRef.current?.getBoundingClientRect()
    if (!rect) return
    drag.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top }
    setDragging(true)
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current || !wrapRef.current) return
    const rect = wrapRef.current.getBoundingClientRect()
    const x = Math.min(Math.max(event.clientX - drag.current.dx, 8), window.innerWidth - rect.width - 8)
    const y = Math.min(Math.max(event.clientY - drag.current.dy, 8), window.innerHeight - rect.height - 8)
    setPos({ x, y })
  }
  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    drag.current = null
    setDragging(false)
    event.currentTarget.releasePointerCapture(event.pointerId)
  }
  function onContextMenu(event: React.MouseEvent) {
    event.preventDefault()
    const x = Math.min(event.clientX, window.innerWidth - 130)
    const y = Math.min(event.clientY, window.innerHeight - 60)
    setMenu({ x, y })
  }

  if (!enabled) return null
  return <>
    <div
      ref={wrapRef}
      className={`pet-widget${dragging ? ' dragging' : ''}`}
      style={pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onContextMenu={onContextMenu}
      aria-label="桌宠（可拖拽，右键关闭）"
    >
      <div className={`pet-bubble${bubbleOn ? '' : ' off'}`}>{bubble}</div>
      <div className={`pet-figure pose-${pose}`}>
        {(Object.keys(poseImages) as Pose[]).map(key => (
          <img key={key} className={key === pose ? 'on' : ''} src={poseImages[key]} alt="" draggable={false} />
        ))}
        <span className="pet-shadow" aria-hidden="true" />
      </div>
    </div>
    {menu && <div className="pet-menu" style={{ left: menu.x, top: menu.y }} onPointerDown={event => event.stopPropagation()}>
      <button type="button" onClick={() => { setMenu(null); onEnabledChange(false) }}>关闭桌宠</button>
    </div>}
  </>
}
