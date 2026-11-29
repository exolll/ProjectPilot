import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { Failure, hasLlmApiKey, request, subscribeLlmKey } from './api'
import type { NormalizedDocument } from './api'
import {
  completeness, contentChanged, createDraft, draftIssues, fieldProvided, fields, isPending, languageGroupIssue,
  lines, mayStartExtraction, meaningChanged, revisionPayload, settleAttempt, updateField,
} from './requirements'
import type { Draft, ExtractionAttempt, ExtractionJob, RequirementField, RequirementsResponse, Revision } from './requirements'

const jobLabels = { queued: '排队中', extracting: '提取中', validating: '校验中', completed: '提取完成', failed: '提取失败' }
const revisionLabels = { extracted: '待核对', draft: '草稿', confirmed: '已确认' }
type Attempt = ExtractionAttempt
type Operation = 'extract' | 'save' | 'confirm'
type GroupKey = 'basic' | 'features' | 'tech' | 'other'
const groups: { key: GroupKey; index: string; label: string; fields: RequirementField[] }[] = [
  { key: 'basic', index: '01', label: '项目基本信息', fields: ['project_topic', 'project_description', 'project_type', 'domain'] },
  { key: 'features', index: '02', label: '功能需求', fields: ['required_features', 'preferred_features'] },
  { key: 'tech', index: '03', label: '技术要求', fields: ['programming_languages', 'required_technologies', 'preferred_technologies'] },
  { key: 'other', index: '04', label: '其他要求', fields: [] },
]
const fullFields = new Set<RequirementField>(['project_topic', 'project_description', 'programming_languages'])
function restoreAttempt(key: string): { attempt: Attempt | null; error: string } {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return { attempt: null, error: '' }
    const value = JSON.parse(raw) as Attempt
    if (!value || typeof value.key !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.key) || !['unknown', 'accepted', 'completed', 'failed'].includes(value.state) || !(value.baseline_id === null || typeof value.baseline_id === 'string') || !(value.extraction_id === null || typeof value.extraction_id === 'string')) throw new Error('invalid attempt')
    return { attempt: value, error: '' }
  } catch { return { attempt: null, error: '无法读取当前会话的提取记录。为避免重复计费，已停止发送；仍可刷新服务端结果。请恢复浏览器会话存储后重载页面。' } }
}
function asFailure(value: unknown): Failure {
  return value instanceof Failure ? value : new Failure(0, { error_code: 'CLIENT_ERROR', message: value instanceof Error ? value.message : '操作未完成，请先刷新核对。', retryable: true, details: null, request_id: '' })
}
function friendlyError(error: Failure): string {
  if (error.status === 401) return '会话已失效或无权访问此任务。本地编辑内容仍保留；请恢复有效会话后刷新，不会自动开始新会话或重新提取。'
  if (error.info.error_code === 'REQUIREMENTS_UNRESOLVED') return '服务端仍检测到未解决歧义或多语言硬要求缺少同组 ALL / ANY。请刷新核对，再编辑并保存新版本。'
  if (error.info.error_code === 'INVALID_REVISION') return '服务端未接受条目属性或引用关系。请检查字段类别、禁止语义、逻辑组及歧义引用；本地编辑已保留。'
  if (error.info.error_code === 'LLM_API_KEY_REQUIRED') return '尚未填写模型 API Key，本次模型调用未发起。请在设置中填写 Key（当前只支持 DeepSeek 兼容的 API）后重试；本地内容已保留，不会重复计费。'
  if (error.info.error_code === 'LLM_API_KEY_INVALID') return 'API Key 格式无效（要求 8–512 位可打印 ASCII 字符，不含空格）。请在设置中检查后重新填写；本地内容已保留。'
  if (error.info.error_code === 'REQUIREMENT_EVIDENCE_INVALID') return '需求证据缺失、归属无效或原文位置不一致，不能确认。请按错误详情逐条修改后保存新版本。'
  if (error.status === 409) return '任务状态或版本已发生变化。请先刷新核对最新版本；本地编辑内容未丢弃，也不会自动覆盖服务器版本。'
  if (/not_configured|configuration|provider_unavailable|extraction_disabled|extraction_misconfigured/i.test(error.info.error_code)) return '模型服务暂不可用。请在设置中检查 API Key 是否已填写；若已填写，请稍后重试或联系后端维护者。本地内容已保留。'
  if (error.status === 0 || error.status >= 500) return `${error.message} 本地内容已保留，请先刷新核对请求结果。`
  return error.message
}
function mergeRevisions(previous: Revision[], incoming: Revision[]): Revision[] {
  const revisions = new Map(previous.map(revision => [revision.revision_id, revision]))
  incoming.forEach(revision => revisions.set(revision.revision_id, revision))
  return [...revisions.values()].sort((a, b) => b.revision_number - a.revision_number)
}

export default function RequirementsPanel({ document, onProgress, onContinue, view = 'requirements', autoExtract = false, onAutoExtract }: {
  document: NormalizedDocument
  onProgress?: () => void
  onContinue?: () => void
  view?: 'requirements' | 'search'
  autoExtract?: boolean
  onAutoExtract?: () => void
}) {
  const storageKey = `projectpilot.requirement-extraction.${document.document_id}`
  const keyReady = useSyncExternalStore(subscribeLlmKey, hasLlmApiKey)
  const [initial] = useState(() => restoreAttempt(storageKey))
  const [attempt, setAttempt] = useState(initial.attempt)
  const attemptRef = useRef(initial.attempt)
  const [storageError, setStorageError] = useState(initial.error)
  const [job, setJob] = useState<ExtractionJob | null>(null)
  const [revisions, setRevisions] = useState<Revision[]>([])
  const [latestId, setLatestId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [error, setError] = useState<Failure | null>(null)
  const [notice, setNotice] = useState(autoExtract
    ? '材料提交时已授权自动提取，正在核对服务端状态…'
    : '正在恢复需求状态，仅查询，不会调用模型…')
  const [reading, setReading] = useState(false)
  const [synced, setSynced] = useState(false)
  const [checkedAttempt, setCheckedAttempt] = useState(false)
  const [operation, setOperation] = useState<Operation | null>(null)
  const [pollCycle, setPollCycle] = useState(0)
  const [pollPaused, setPollPaused] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [groupOperator, setGroupOperator] = useState<'ALL' | 'ANY' | ''>('')
  const [activeGroup, setActiveGroup] = useState<GroupKey>('basic')
  const [tagEdit, setTagEdit] = useState<{ index: number; value: string } | null>(null)
  const [newTag, setNewTag] = useState('')
  const tagEditRef = useRef<{ index: number; value: string } | null>(null)
  const lifetime = useRef<AbortController | null>(null)
  const autoTried = useRef(false)
  const readLock = useRef(false)
  const mutationLock = useRef(false)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const sectionRefs = useRef<Partial<Record<GroupKey, HTMLElement | null>>>({})
  const pending = isPending(job)
  const selected = revisions.find(revision => revision.revision_id === selectedId)
  const latest = !!selected && selected.revision_id === latestId
  const latestNumber = revisions.find(revision => revision.revision_id === latestId)?.revision_number
  const cachedDraft = selected ? drafts[selected.revision_id] : undefined
  // History always displays the immutable server version, never a cached edit.
  const draft = selected ? latest ? cachedDraft ?? createDraft(selected) : createDraft(selected) : null
  const staleDraft = selected && !latest && cachedDraft && (contentChanged(cachedDraft, selected) || cachedDraft.reason.trim()) ? cachedDraft : null
  const changed = !!selected && !!draft && contentChanged(draft, selected)
  const dirty = changed || !!draft?.reason.trim()
  const semanticChange = !!selected && !!draft && meaningChanged(draft, selected)
  const languagesIssue = draft ? languageGroupIssue(draft.items) : null
  const validationIssues = selected && draft ? draftIssues(draft, selected) : []
  const uncertainties = selected?.requirements.uncertain_information ?? []
  const unresolved = uncertainties.length > 0 && !(draft?.resolved && semanticChange)
  const editable = latest && !!draft?.editing && !operation && !pending
  const writeBlocked = !synced || reading || !!operation || pending || !latest
  const attemptUnsettled = attempt?.state === 'unknown' || attempt?.state === 'accepted'
  const canNewExtraction = synced && !reading && !operation && !storageError && mayStartExtraction(job, attempt)
  const canRecover = synced && checkedAttempt && attemptUnsettled && !pending && !reading && !operation && !storageError
  const stats = draft ? completeness(draft.requirements) : null
  const missingCount = draft ? lines(draft.missingText).length : 0
  // 核心需求全空（主题与必需功能都未提供）时不允许确认，提示重新核对。
  const coreEmpty = !!draft
    && !(draft.requirements.project_topic ?? '').toString().trim()
    && (draft.requirements.required_features ?? []).length === 0
    && !(draft.requirements.project_description ?? '').toString().trim()

  const active = (scope: AbortController) => lifetime.current === scope && !scope.signal.aborted
  function persistAttempt(value: Attempt) {
    try { sessionStorage.setItem(storageKey, JSON.stringify(value)) }
    catch { setStorageError('无法保存幂等键，已停止发送。请恢复浏览器会话存储后再刷新核对；不要清除已有记录来重试。'); throw new Error('无法持久化提取记录，未发起新的模型请求。') }
    attemptRef.current = value; setAttempt(value)
  }
  async function call<T>(scope: AbortController, path: string, method = 'GET', body: unknown = {}, key?: string): Promise<T> {
    const controller = new AbortController()
    const abort = () => controller.abort()
    scope.signal.addEventListener('abort', abort, { once: true })
    if (scope.signal.aborted) controller.abort()
    const timeout = window.setTimeout(abort, 20000)
    try { return await request<T>(path, method, controller.signal, body, key) }
    catch (value) {
      if (controller.signal.aborted && !scope.signal.aborted) throw new Failure(0, { error_code: 'REQUEST_TIMEOUT', message: '请求超时，结果尚未确认。', retryable: true, details: null, request_id: '' })
      throw value
    } finally { clearTimeout(timeout); scope.signal.removeEventListener('abort', abort) }
  }
  function reconcileAttempt(result: RequirementsResponse) {
    const saved = attemptRef.current
    const next = settleAttempt(saved, result.extraction)
    if (next && next !== saved) persistAttempt(next)
  }
  async function refresh(manual = false): Promise<boolean> {
    const scope = lifetime.current
    if (!scope || !active(scope) || readLock.current || mutationLock.current) return false
    readLock.current = true; setReading(true)
    if (manual) { setError(null); setPollPaused(false); setNotice('正在核对服务端状态，不会重新发送材料…') }
    try {
      const result = await call<RequirementsResponse>(scope, `/documents/${encodeURIComponent(document.document_id)}/requirements`)
      if (!active(scope)) return false
      setJob(result.extraction); setRevisions(previous => mergeRevisions(previous, result.revisions)); setLatestId(result.latest_revision_id)
      setSelectedId(previous => previous || result.latest_revision_id || result.revisions[0]?.revision_id || '')
      reconcileAttempt(result)
      setSynced(true); setCheckedAttempt(true)
      setNotice(isPending(result.extraction) ? '正在读取提取进度。离开页面不会再次提交；任务仍可能在服务器继续执行。' : result.extraction?.status === 'completed' ? '提取结果已恢复，请核对后单独确认。' : result.extraction?.status === 'failed' ? '提取未成功。请查看失败原因，修复后可显式重新提取。' : result.revisions.length ? '需求版本已恢复。' : '暂无需求版本。只有点击“提取需求”才会发送材料给模型。')
      if (manual) setPollCycle(value => value + 1)
      return true
    } catch (value) {
      if (active(scope)) { setError(asFailure(value)); setSynced(false); setCheckedAttempt(false) }
      return false
    } finally { if (active(scope)) { readLock.current = false; setReading(false) } }
  }
  useEffect(() => {
    const scope = new AbortController(); lifetime.current = scope
    readLock.current = false; mutationLock.current = false
    void refresh()
    return () => scope.abort()
    // The parent keys this component by document_id: no task shares state or work.
  }, [document.document_id])
  // The submit button is the one explicit authorization; this fires at most once per
  // successful submit and never after a restore, refresh or task switch.
  useEffect(() => {
    if (!autoExtract || autoTried.current) return
    if (!synced) {
      if (!reading && error) {
        autoTried.current = true; onAutoExtract?.()
        setNotice('自动提取未发送：读取服务端状态失败。请手动刷新核对后，再明确点击“提取需求”；不会自动重试。')
      }
      return
    }
    autoTried.current = true; onAutoExtract?.()
    if (job || attempt || !canNewExtraction) return
    if (!hasLlmApiKey()) {
      setNotice('材料解析完成。未检测到模型 API Key，自动提取未发起；请在设置中填写 Key（当前只支持 DeepSeek 兼容的 API）后点击“提取需求”，无需重新上传材料。')
      return
    }
    void extract(false, true)
  }, [autoExtract, synced, reading, error, job, attempt, canNewExtraction, onAutoExtract])
  useEffect(() => {
    if (!pending) { setPollPaused(false); return }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let count = 0
    const deadline = Date.now() + 90000
    const tick = async () => {
      if (cancelled) return
      if (++count > 30 || Date.now() >= deadline) { setPollPaused(true); return }
      const ok = await refresh()
      if (cancelled) return
      if (!ok) { setPollPaused(true); return }
      timer = setTimeout(tick, 2500)
    }
    timer = setTimeout(tick, 2500)
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
  }, [job?.extraction_id, pending, pollCycle])

  // 阶段信号只关心提取/最新版本/确认数量；刷新数组本身不触发重读。
  const confirmedCount = revisions.filter(revision => revision.status === 'confirmed').length
  useEffect(() => { onProgress?.() }, [job?.status, latestId, confirmedCount])

  async function mutate(kind: Operation, action: (scope: AbortController) => Promise<void>) {
    const scope = lifetime.current
    if (!scope || !active(scope) || mutationLock.current || readLock.current) return
    mutationLock.current = true; setOperation(kind); setError(null)
    try { await action(scope) }
    catch (value) {
      if (active(scope)) {
        setError(asFailure(value)); setSynced(false); setCheckedAttempt(false)
        setNotice('本次操作尚未确认成功。请先“刷新核对状态”，不会自动重试或生成新的幂等键。')
      }
    } finally { if (active(scope)) { mutationLock.current = false; setOperation(null) } }
  }
  async function extract(reuse = false, auto = false) {
    if (reuse ? !canRecover : !canNewExtraction) return
    if (!hasLlmApiKey()) {
      setNotice('尚未填写模型 API Key，本次提取未发送，也未生成新的幂等键。请在设置中填写 Key（当前只支持 DeepSeek 兼容的 API）后重试。')
      return
    }
    let accepted = false
    await mutate('extract', async scope => {
      const saved = reuse ? attemptRef.current : { key: crypto.randomUUID(), state: 'unknown' as const, baseline_id: job?.extraction_id ?? null, extraction_id: null }
      if (!saved) return
      persistAttempt({ ...saved, state: 'unknown' }); setCheckedAttempt(false)
      setNotice(auto
        ? '材料提交时已授权本次提取，正在使用你在设置中填写的 DeepSeek API Key…'
        : '已显式提交需求提取，将使用你在设置中填写的 DeepSeek API Key…')
      const result = await call<ExtractionJob>(scope, `/documents/${encodeURIComponent(document.document_id)}/requirement-extractions`, 'POST', {}, saved.key)
      if (!active(scope)) return
      persistAttempt({ ...saved, extraction_id: result.extraction_id, state: result.status === 'failed' ? 'failed' : result.status === 'completed' ? 'completed' : 'accepted' })
      setJob(result); setSynced(true); setPollPaused(false); setPollCycle(value => value + 1)
      setNotice(isPending(result) ? '提取请求已受理，正在等待结构化结果。' : '本次提取已有结果，正在读取需求版本；不会重新调用模型。')
      accepted = true
    })
    if (accepted) await refresh(true)
  }
  function updateDraft(update: (value: Draft) => Draft) {
    if (!selected) return
    setDrafts(previous => ({ ...previous, [selected.revision_id]: update(previous[selected.revision_id] ?? createDraft(selected)) }))
  }
  async function saveRevision() {
    if (!selected || !draft || writeBlocked || !editable || validationIssues.length || (!changed && selected.status !== 'confirmed')) return
    const payload = revisionPayload(draft, selected)
    await mutate('save', async scope => {
      const result = await call<Revision>(scope, `/requirement-revisions/${encodeURIComponent(selected.revision_id)}/revisions`, 'POST', payload)
      if (!active(scope)) return
      setRevisions(previous => mergeRevisions(previous, [result])); setLatestId(result.revision_id); setSelectedId(result.revision_id)
      setDrafts(previous => {
        const next = { ...previous, [result.revision_id]: createDraft(result) }
        delete next[selected.revision_id]
        return next
      })
      setNotice('新版本已保存，请核对后确认。')
    })
  }
  async function confirmRevision() {
    if (!selected || !draft || writeBlocked || dirty || unresolved || languagesIssue || coreEmpty || selected.status === 'confirmed') return
    let confirmed = false
    await mutate('confirm', async scope => {
      const result = await call<Revision>(scope, `/requirement-revisions/${encodeURIComponent(selected.revision_id)}/confirm`, 'POST')
      if (!active(scope)) return
      setRevisions(previous => mergeRevisions(previous, [result]))
      setDrafts(previous => ({ ...previous, [result.revision_id]: createDraft(result) }))
      setNotice('此版本已确认，正在自动开始智能推荐流程。')
      confirmed = true
    })
    const scope = lifetime.current
    if (confirmed && scope && active(scope)) onContinue?.()
  }
  function selectRevision(id: string) {
    setSelectedId(id)
    const target = revisions.find(revision => revision.revision_id === id)
    setNotice(target?.status === 'confirmed'
      ? '正在查看已确认版本；确认记录不会被改写，也不能再次确认。'
      : id === latestId
        ? '正在查看最新版本；修改后需保存新版本，并单独确认。'
        : '正在查看历史版本（只读）；后端只允许编辑和确认最新版本。')
    setGroupName('')
    setGroupOperator('')
    setTagEdit(null)
    tagEditRef.current = null
    setNewTag('')
  }
  function groupStatus(key: GroupKey): { label: string; warn: boolean } {
    if (!draft) return { label: '等待提取', warn: false }
    if (key === 'other') return unresolved ? { label: '待检查', warn: true } : { label: '已填写', warn: false }
    const group = groups.find(item => item.key === key)
    const complete = !!group && group.fields.every(field => fieldProvided(draft.requirements, field))
    return complete ? { label: '已填写', warn: false } : { label: '待检查', warn: true }
  }
  function scrollToGroup(key: GroupKey) {
    setActiveGroup(key)
    window.setTimeout(() => {
      const scroller = scrollRef.current
      const target = sectionRefs.current[key]
      if (!scroller || !target) return
      const offset = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8
      scroller.scrollTo({ top: Math.max(offset, 0), behavior: 'smooth' })
    }, 0)
  }
  function languageTags(): string[] {
    const value = draft?.requirements.programming_languages
    return Array.isArray(value) ? value : []
  }
  function setLanguages(next: string[]) {
    updateDraft(value => updateField(value, 'programming_languages', next.join('\n'), false))
  }
  function startTagEdit(index: number, value: string) {
    const next = { index, value }
    tagEditRef.current = next
    setTagEdit(next)
  }
  function cancelTagEdit() {
    tagEditRef.current = null
    setTagEdit(null)
  }
  function commitTagEdit() {
    const current = tagEditRef.current
    if (!current) return
    tagEditRef.current = null
    setTagEdit(null)
    const value = current.value.trim()
    const list = [...languageTags()]
    if (value) list[current.index] = value
    else list.splice(current.index, 1)
    setLanguages(list)
  }
  function removeTag(index: number) {
    const list = [...languageTags()]
    list.splice(index, 1)
    cancelTagEdit()
    setLanguages(list)
  }
  function addTag() {
    const value = newTag.trim()
    if (!value) return
    setNewTag('')
    setLanguages([...languageTags(), value])
  }
  function applyToAllLanguages() {
    if (!groupName.trim() || !groupOperator) return
    updateDraft(value => ({ ...value, resolved: false, items: value.items.map(item => item.field === 'programming_languages' ? { ...item, logic_group_id: groupName.trim(), operator: groupOperator as 'ALL' | 'ANY' } : item) }))
  }
  function renderField(key: RequirementField) {
    if (!draft) return null
    const spec = fields.find(field => field.key === key)!
    const absent = draft.requirements[key] === null
    const list = spec.list
    const value = draft.requirements[key]
    const listValue = Array.isArray(value) ? value : []
    const isLanguages = key === 'programming_languages'
    const fieldLabel = isLanguages
      ? <span className="field-label">{spec.label}</span>
      : <label className="field-label" htmlFor={`requirement-${key}`}>{spec.label}</label>
    let control: ReactNode
    if (isLanguages) {
      control = <div className="tag-field">
        <div className="tags">
          {absent ? <span className="field-empty">未提供（null）</span> : listValue.length ? listValue.map((tag, index) => editable && tagEdit?.index === index
            ? <span className="tag editing" key={`${tag}-${index}`}><input autoFocus aria-label={`编辑语言 ${tag}`} value={tagEdit.value} onChange={event => { const next = { index, value: event.target.value }; tagEditRef.current = next; setTagEdit(next) }} onBlur={commitTagEdit} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commitTagEdit() } else if (event.key === 'Escape') { event.preventDefault(); cancelTagEdit() } }} /></span>
            : <span className="tag" key={`${tag}-${index}`}>{editable ? <button type="button" className="tag-label" title="点击编辑" onClick={() => startTagEdit(index, tag)}>{tag}</button> : <span>{tag}</span>}{editable && <button type="button" className="tag-remove" aria-label={`删除语言 ${tag}`} onClick={() => removeTag(index)}>×</button>}</span>)
            : <span className="field-empty">明确为空 []</span>}
          {editable && !absent && <span className="tag-add"><input aria-label="新增语言" value={newTag} placeholder="新语言" onChange={event => setNewTag(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addTag() } }} /><button type="button" className="text-button" disabled={!newTag.trim()} onClick={addTag}>添加</button></span>}
        </div>
        {editable && <p className="tag-hint">输入后按 Enter 添加；空数组保存为 []，未提供请勾选“未提供”。</p>}
      </div>
    } else if (list) {
      control = editable
        ? <textarea id={`requirement-${key}`} className="field-input" rows={2} value={absent ? '' : draft.text[key]} disabled={absent} placeholder={absent ? '未提供（null）' : '每行一条；留空表示 []'} onChange={event => updateDraft(value => updateField(value, key, event.target.value, false))} />
        : <div className="tags read-only">{absent ? <span className="field-empty">未提供（null）</span> : listValue.length ? listValue.map((tag, index) => <span className="tag" key={`${tag}-${index}`}>{tag}</span>) : <span className="field-empty">明确为空 []</span>}</div>
    } else if (key === 'project_description') {
      control = editable
        ? <textarea id={`requirement-${key}`} className="field-input" rows={2} value={absent ? '' : draft.text[key]} disabled={absent} placeholder={absent ? '未提供（null）' : '输入项目描述'} onChange={event => updateDraft(value => updateField(value, key, event.target.value, false))} />
        : <p className="field-value">{absent ? <span className="field-empty">未提供（null）</span> : draft.text[key] || <span className="field-empty">空文本</span>}</p>
    } else {
      control = editable
        ? <input id={`requirement-${key}`} className="field-input" value={absent ? '' : draft.text[key]} disabled={absent} placeholder={absent ? '未提供（null）' : '输入内容'} onChange={event => updateDraft(value => updateField(value, key, event.target.value, false))} />
        : <p className="field-value">{absent ? <span className="field-empty">未提供（null）</span> : draft.text[key] || <span className="field-empty">空文本</span>}</p>
    }
    return <div className={`field-row${fullFields.has(key) ? ' full' : ''}${editable && list ? ' fill' : ''}`} key={key}>
      <div className="field-row-head">
        {fieldLabel}
        <div className="field-row-meta">
          {list && <span className="field-count">{absent ? 'null' : listValue.length ? `${listValue.length} 项` : '[]'}</span>}
          {editable && <label className="null-toggle" title="勾选后保存为 null；取消勾选并留空表示空文本或空数组 []。"><input type="checkbox" checked={absent} onChange={event => updateDraft(value => updateField(value, key, value.text[key], event.target.checked))} />未提供</label>}
        </div>
      </div>
      {control}
    </div>
  }
  function renderAdvanced() {
    if (!languagesIssue) return null
    const languageItems = draft?.items.filter(item => item.field === 'programming_languages') ?? []
    return <div className="advanced-constraints" role="group" aria-label="语言组合设置">
      <p className="warning">{languagesIssue}</p>
      <p className="muted">多个语言不会自动推断为“全部”或“任选”。给这些条目相同的逻辑组名并选择 ALL / ANY，下方工具可一次应用。</p>
      {languageItems.length > 1 && <div className="metadata-controls">
        <label>共同语言组<input value={groupName} disabled={!editable} placeholder="例如：开发语言" onChange={event => setGroupName(event.target.value)} /></label>
        <label>语言组合<select value={groupOperator} disabled={!editable} onChange={event => setGroupOperator(event.target.value as typeof groupOperator)}><option value="">请明确选择</option><option value="ALL">ALL · 全部使用</option><option value="ANY">ANY · 任选一种</option></select></label>
        <button className="secondary" disabled={!editable || !groupName.trim() || !groupOperator} onClick={applyToAllLanguages}>应用到全部语言</button>
      </div>}
    </div>
  }
  function renderOther() {
    if (!draft) return null
    return <div className="other-fields">
      <div className="field-row full">
        <label className="field-label" htmlFor="missing-information">缺失信息</label>
        <textarea id="missing-information" className="field-input" rows={3} value={draft.missingText} disabled={!editable} placeholder="没有缺失信息时留空，保存为空列表 []" onChange={event => updateDraft(value => ({ ...value, missingText: event.target.value }))} />
        <p className="tag-hint">每行一条；没有时留空，保存为 []。</p>
      </div>
      {!uncertainties.length ? <p className="muted">此版本没有标记待澄清歧义，仍请核对材料与约束。</p> : <><ul className="ambiguity-list">{uncertainties.map((item, index) => <li key={index}><strong>{fields.find(field => field.key === item.field)?.label ?? item.field}：{item.reason}</strong><p>{item.question}</p></li>)}</ul><label className="resolution-check"><input type="checkbox" checked={draft.resolved && semanticChange} disabled={!editable || !semanticChange || !!languagesIssue} onChange={event => updateDraft(value => ({ ...value, resolved: event.target.checked }))} />已核对并解决上述歧义</label><p className="muted">请先修改相关字段或明确条目逻辑，再主动勾选。只有勾选后才将 uncertain_information 保存为 null；编辑不会自动清空歧义。</p></>}
    </div>
  }
  function renderGroup(group: typeof groups[number]) {
    const status = groupStatus(group.key)
    return <section className="requirement-group" id={`requirements-group-${group.key}`} key={group.key} ref={node => { sectionRefs.current[group.key] = node }} aria-labelledby={`requirements-group-${group.key}-title`}>
      <header className="requirement-group-head">
        <div className="group-title"><span className="group-index">{group.index}</span><h3 id={`requirements-group-${group.key}-title`}>{group.label}</h3></div>
        <div className="group-head-actions"><span className={`badge ${status.warn ? 'warn' : 'success'}`}>{status.label}</span></div>
      </header>
      <div className="group-body">
        {group.key === 'other' ? renderOther() : <div className="field-grid">{group.fields.map(key => renderField(key))}</div>}
        {group.key === 'tech' && renderAdvanced()}
      </div>
    </section>
  }
  return <section className="requirements-panel" data-view={view} aria-labelledby={view === 'requirements' ? 'requirements-title' : 'search-title'}>
    <div className="requirements-workspace">
      <aside className="requirements-overview card" aria-label="需求概览">
        <header className="overview-head">
          <span className="section-index">03 / REQUIREMENTS</span>
          <h2 id="requirements-title">需求确认</h2>
          <p className="overview-subtitle">检查 AI 提取结果，修改后保存并确认版本。</p>
          <div className="overview-badges">
            <span className={`badge ${job?.status === 'completed' ? 'success' : ''}`}>{job ? jobLabels[job.status] : '等待提取'}</span>
            {selected && <span className={`badge ${selected.status === 'confirmed' ? 'success' : ''}`}>{revisionLabels[selected.status]}{dirty ? ' · 有本地修改' : ''}</span>}
            {selected && !latest && <span className="badge warn">历史版本 · 只读</span>}
          </div>
        </header>
        {selected ? <div className="overview-version">
          <label htmlFor="revision-select">当前需求版本</label>
          <select id="revision-select" value={selectedId} disabled={!!operation} onChange={event => selectRevision(event.target.value)}>
            {revisions.map(revision => <option key={revision.revision_id} value={revision.revision_id}>版本 {revision.revision_number} · {revisionLabels[revision.status]}{revision.revision_id === latestId ? '（最新）' : '（只读）'}</option>)}
          </select>
          <div className="revision-meta"><span>创建于 {new Date(selected.created_at).toLocaleString('zh-CN')}</span>{selected.confirmed_at && <span>确认于 {new Date(selected.confirmed_at).toLocaleString('zh-CN')}</span>}{latestId && selectedId !== latestId && <button className="text-button" disabled={!!operation} onClick={() => selectRevision(latestId)}>回到最新版本</button>}</div>
        </div> : <p className="overview-empty">等待可展示的需求版本。</p>}
        <section className="completeness" aria-label="需求完整度">
          <div className="completeness-head"><span>需求完整度</span><strong>{stats ? `${stats.percent}%` : '—'}</strong></div>
          <div className="completeness-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={stats?.percent ?? 0}><i style={{ width: `${stats?.percent ?? 0}%` }} /></div>
        </section>
        <nav className="group-nav" aria-label="需求分组">
          {groups.map(group => {
            const status = groupStatus(group.key)
            return <button type="button" key={group.key} className={activeGroup === group.key ? 'active' : ''} disabled={!draft} onClick={() => scrollToGroup(group.key)}>
              <span className="nav-index">{group.index}</span><span className="nav-label">{group.label}</span><span className={`nav-status${status.warn ? ' warn' : ''}`}>{status.label}</span>
            </button>
          })}
        </nav>
        <button type="button" className={`overview-missing${unresolved ? ' unresolved' : ''}`} disabled={!draft} onClick={() => scrollToGroup('other')}>
          <span className="overview-missing-title">缺失信息与待澄清{unresolved && <em className="missing-flag">待处理</em>}</span>
          <small>{draft ? (missingCount || uncertainties.length ? `缺失 ${missingCount} 条 · 待澄清 ${uncertainties.length} 项` : '未标记缺失信息或歧义') : '等待需求版本'}</small>
        </button>
        <div className="overview-feedback" aria-live="polite">
          <p>{(reading || operation || (pending && !pollPaused)) && <span className="spinner" />}{notice}</p>
          {pollPaused && pending && <p className="warning">自动读取已暂停；稍后手动刷新核对即可，不会自动重新提取。</p>}
          {error && <div className="error" role="alert"><strong>{friendlyError(error)}</strong><small>{error.info.error_code}{error.info.request_id && ` · 请求编号 ${error.info.request_id}`}</small></div>}
        </div>
        {storageError && <p className="warning" role="alert">{storageError}</p>}
        {attemptUnsettled && !pending && <div className="warning overview-warning"><p>已保留本次提取的幂等键，尚未核实对应结果。必须先 GET 刷新核对；即使暂未查询到结果，也不会自动生成新键或重新付费。</p><button className="secondary" disabled={!canRecover} onClick={() => void extract(true)}>核对后重试同一次提取（沿用幂等键）</button></div>}
        {job?.error && <p className="warning" role="alert">{friendlyError(new Failure(422, job.error))}（{job.error.error_code}）</p>}
        <div className="overview-extract-actions">
          <button className="primary" disabled={!canNewExtraction} onClick={() => void extract()}>{operation === 'extract' ? '正在提交…' : job?.status === 'failed' || attempt?.state === 'failed' ? '重新提取（新请求）' : '提取需求'}</button>
          <button className="secondary" disabled={reading || !!operation} onClick={() => void refresh(true)}>{reading ? '正在读取…' : '刷新'}</button>
        </div>
        <p className="overview-cost">提取会调用模型并可能产生费用；刷新只读取服务端状态，不会重复调用。</p>
      </aside>
      <div className="requirements-editor">
        {!selected || !draft
          ? <div className="requirements-empty">
              <div className="requirements-empty-card">
                <span className="empty-kicker">{pending ? 'EXTRACTING' : 'REQUIREMENTS'}</span>
                <h3>{pending ? '正在提取结构化需求' : '还没有可展示的需求版本'}</h3>
                <p>{pending ? '只在任务排队、提取或校验期间有限轮询；提取完成后这里会出现可编辑的确认表单。你也可以稍后从历史任务恢复结果。' : '确认页展示 AI 提取后的结构化需求，当前任务尚未生成需求版本。'}</p>
                {!pending && <ol className="empty-steps">
                  {!keyReady && <li><i>1</i><span>先在右上角「API 未连接」中填写模型 API Key（Mock 演示模式可填任意非空值），保存时确认一次费用授权</span></li>}
                  <li><i>{keyReady ? 1 : 2}</i><span>点击左侧「提取需求」，等待模型提取完成</span></li>
                  <li><i>{keyReady ? 2 : 3}</i><span>之前已提取过的话，点「刷新」即可恢复服务端已有版本，不会重复计费</span></li>
                </ol>}
              </div>
            </div>
          : <>
          <div className="requirements-editor-scroll" ref={scrollRef}>
            {!latest && <p className="warning editor-banner">这是服务端历史版本，只读展示，不会被覆盖，也不能保存或确认。请用左侧「当前需求版本」下拉切回最新版本{latestNumber ? `（版本 ${latestNumber}）` : ''}核对后编辑；后端只允许操作最新版本。</p>}
            {staleDraft && <details className="stale-draft" open><summary>已保留此版本未提交的本地编辑（仅供核对和复制）</summary><p className="muted">服务端已有更新版本，不能覆盖提交。以下不是已保存的历史内容；请与最新版本对照后重新编辑。</p><dl>{fields.map(field => <div key={field.key}><dt>{field.label}</dt><dd><pre>{staleDraft.requirements[field.key] === null ? '未提供（null）' : staleDraft.text[field.key] || (field.list ? '空列表 []' : '空文本')}</pre></dd></div>)}</dl><h4>本地条目逻辑</h4>{staleDraft.items.map((item, index) => <p key={index}>{item.value_path} · {item.text} · {item.modality} / {item.operator} / {item.logic_group_id ?? '无组'}</p>)}<h4>本地缺失信息</h4><pre>{staleDraft.missingText || '无'}</pre><p>本地歧义核对：{staleDraft.resolved ? '已勾选（未提交）' : '未勾选'}</p></details>}
            {latest && selected.status === 'confirmed' && <div className="confirmed-notice"><p>已确认版本不可覆写。可从此版本编辑并保存一个新的草稿，之后仍需单独确认。</p><button className="secondary" disabled={!!operation || pending || draft.editing} onClick={() => updateDraft(value => ({ ...value, editing: true }))}>{draft.editing ? '正在编辑新草稿（尚未保存）' : '新建修订草稿'}</button></div>}
            <div className="requirements-fields card">
              <div className="requirements-grid">{groups.map(renderGroup)}</div>
            </div>
          </div>
          <div className="requirements-actionbar card">
            {validationIssues.length > 0 && <div className="warning action-issues" role="alert"><strong>保存前请检查</strong><ul>{validationIssues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
            {latest && coreEmpty && <div className="action-guide" role="note"><strong>「确认需求并开始推荐」暂时不可点击，按以下 3 步操作即可继续：</strong><ol><li>在右侧给「项目主题」「项目描述」或「必需功能」任意一项填写内容（被标为"未提供"的先取消勾选）；</li><li>点击「保存为新版本」；</li><li>点击「确认需求并开始推荐」，即自动开始智能推荐，无需再次授权。</li></ol></div>}
            {latest && !coreEmpty && dirty && <div className="action-guide" role="note"><strong>有未保存的修改，确认按钮暂时不可点击：</strong>先点击「保存为新版本」，之后「确认需求并开始推荐」即可点击。</div>}
            <div className="revision-buttons"><button className="primary" disabled={writeBlocked || !editable || validationIssues.length > 0 || (!changed && selected.status !== 'confirmed')} onClick={() => void saveRevision()}>{operation === 'save' ? '正在保存…' : !latest ? '历史版本不可保存' : '保存为新版本'}</button><button className="secondary confirm-button" disabled={writeBlocked || dirty || unresolved || !!languagesIssue || coreEmpty || selected.status === 'confirmed'} onClick={() => void confirmRevision()}>{operation === 'confirm' ? '正在确认…' : selected.status === 'confirmed' ? '已确认 · 推荐进行中' : !latest ? '仅最新版本可确认' : '确认需求并开始推荐'}</button></div>
            <p className="muted action-help">{!latest ? `历史版本只读：请用左侧「当前需求版本」下拉切回最新版本${latestNumber ? `（版本 ${latestNumber}）` : ''}，再修改、保存并确认。` : coreEmpty ? '核心需求为空（项目主题、描述与必需功能都未提供），请重新核对提取结果后再确认。' : dirty ? '有未保存的编辑，请先保存新版本，再确认。' : unresolved ? '仍有未解决歧义，确认已禁用。' : languagesIssue ? languagesIssue : !synced ? '请先刷新核对状态，成功读取后才能提交。' : '确认后将自动开始智能推荐流程，使用你在设置中保存并同意过的 API Key，无需再次授权。'}</p>
          </div>
        </>}
      </div>
    </div>
  </section>
}