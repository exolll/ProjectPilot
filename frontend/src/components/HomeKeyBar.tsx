import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { hasLlmApiKey, setFlowConsent, setLlmApiKey, subscribeLlmKey } from '../api'

export default function HomeKeyBar({ mock }: { mock: boolean }) {
  const keyApplied = useSyncExternalStore(subscribeLlmKey, hasLlmApiKey)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  function requestSave() {
    if (!draft.trim()) return
    setConfirmOpen(true)
  }
  function confirmSave() {
    setLlmApiKey(draft)
    setFlowConsent(true)
    setDraft('')
    setConfirmOpen(false)
    setEditing(false)
  }
  function clearKey() {
    setLlmApiKey('')
    setFlowConsent(false)
    setDraft('')
    setConfirmOpen(false)
    setEditing(true)
  }

  return <>
    <div className={`home-key-bar${keyApplied ? ' applied' : ''}`}>
      {!keyApplied || editing ? <>
        <input
          type="password" value={draft} autoComplete="off" spellCheck={false}
          placeholder="粘贴 DeepSeek API Key（sk-…）" aria-label="模型 API Key"
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') requestSave() }}
        />
        <button type="button" className="home-key-save" disabled={!draft.trim()} onClick={requestSave}>保存</button>
        {keyApplied && <button type="button" className="home-key-text" onClick={() => { setEditing(false); setDraft('') }}>取消</button>}
        <span className="home-key-hint">仅兼容 DeepSeek API Key · 存于当前标签页，刷新不丢</span>
      </> : <>
        <span className="home-key-hint">存于当前标签页，关闭后清除</span>
        <button type="button" className="home-key-text" onClick={() => setEditing(true)}>更换</button>
        <button type="button" className="home-key-text" onClick={clearKey}>清除</button>
      </>}
    </div>
    {confirmOpen && createPortal(
      <div className="modal-backdrop" role="presentation">
        <div className="modal-card consent-modal" role="alertdialog" aria-modal="true" aria-labelledby="home-consent-title" aria-describedby="home-consent-desc">
          <h4 id="home-consent-title">使用你的 API Key 运行全部流程？</h4>
          <p id="home-consent-desc">保存后，需求分析、项目搜索与深度核查都会使用这个 Key 调用模型，<strong>可能产生相应的 API 调用费用</strong>。同意一次即可，后续流程不会再重复询问。</p>
          <p className="home-consent-note">Key 只保存在当前标签页的会话存储中：刷新不会丢失，关闭标签页即清除；不会写入 localStorage 或保存到服务器。{mock ? '当前为 Mock 演示服务，Key 不会被真实计费。' : ''}</p>
          <div className="modal-actions">
            <button type="button" className="primary" onClick={confirmSave}>OK，同意并保存</button>
            <button type="button" className="secondary" onClick={() => setConfirmOpen(false)}>取消</button>
          </div>
        </div>
      </div>,
      document.body,
    )}
  </>
}
