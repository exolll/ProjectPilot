import { useEffect, useState, useSyncExternalStore } from 'react'
import { hasFlowConsent, hasLlmApiKey, setFlowConsent, setLlmApiKey, subscribeLlmKey } from '../api'

export default function SettingsDrawer({ open, onClose, mock, petOn, onPetChange }: {
  open: boolean
  onClose: () => void
  mock?: boolean
  petOn: boolean
  onPetChange: (on: boolean) => void
}) {
  const [keyDraft, setKeyDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const keyApplied = useSyncExternalStore(subscribeLlmKey, hasLlmApiKey)
  const consented = useSyncExternalStore(subscribeLlmKey, hasFlowConsent)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => { if (open) { setEditing(!keyApplied); setConfirmOpen(false) } }, [open, keyApplied])

  function requestSave() {
    if (!keyDraft.trim()) return
    setConfirmOpen(true)
  }
  function confirmSave() {
    setLlmApiKey(keyDraft)
    setFlowConsent(true)
    setKeyDraft('')
    setConfirmOpen(false)
    setEditing(false)
  }
  function clearKey() {
    setLlmApiKey('')
    setFlowConsent(false)
    setKeyDraft('')
    setConfirmOpen(false)
    setEditing(true)
  }

  return <>
    <div className={`drawer-backdrop${open ? ' open' : ''}`} onClick={onClose} aria-hidden="true" />
    <aside className={`drawer settings-drawer${open ? ' open' : ''}`} role="dialog" aria-modal="true" aria-label="设置" aria-hidden={!open}>
      <div className="drawer-head">
        <div><span className="drawer-eyebrow">SETTINGS</span><h2>设置</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="关闭设置">×</button>
      </div>
      <div className="settings-body settings-body-simple">
        <div className="settings-content">
          <div className="settings-block key-block">
            <div className="key-block-head">
              <h3>模型 API Key</h3>
              <span className={`badge ${keyApplied ? 'success' : ''}`}>{keyApplied ? '已配置' : '未配置'}</span>
            </div>
            {!keyApplied || editing ? <>
              <p className="settings-note">使用需求分析、项目搜索与深度核查前需要填写你的 DeepSeek API Key。</p>
              <div className="llm-key-controls">
                <input
                  type="password" value={keyDraft} autoComplete="off" spellCheck={false}
                  placeholder="DeepSeek API Key（sk-…）" aria-label="模型 API Key"
                  onChange={event => setKeyDraft(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Enter') requestSave() }}
                />
                <button type="button" className="primary" disabled={!keyDraft.trim()} onClick={requestSave}>保存</button>
                {keyApplied && <button type="button" className="secondary" onClick={() => { setEditing(false); setKeyDraft('') }}>取消</button>}
              </div>
            </> : <>
              <p className="verification-ok" role="status">Key 已保存到当前页面，可在本次会话中正常使用。</p>
              <div className="llm-key-controls">
                <button type="button" className="secondary" onClick={() => setEditing(true)}>更换 Key</button>
                <button type="button" className="secondary" onClick={clearKey}>清除 Key</button>
              </div>
            </>}
            <ul className="key-hints">
              <li>Key 保存在当前标签页的会话存储中，刷新无需重填，关闭标签页后自动清除；不会写入 localStorage 或保存到服务器。</li>
              <li>{consented
                ? '你已同意：保存后的 Key 将用于需求分析、项目搜索与深度核查的全部流程，这些步骤调用模型可能产生费用，流程中不会再重复询问。'
                : '保存 Key 即表示同意将其用于后续全部分析流程；这些步骤调用模型可能产生费用。'}</li>
            </ul>
            {mock && <p className="warning">当前为本地 Mock 服务：填写的 Key 不会被真实计费，数据均为演示用途。</p>}
          </div>
          <div className="settings-block pet-block">
            <div className="key-block-head">
              <h3>桌面宠物</h3>
              <span className={`badge ${petOn ? 'success' : ''}`}>{petOn ? '已开启' : '已关闭'}</span>
            </div>
            <label className="pet-toggle">
              <input type="checkbox" checked={petOn} onChange={event => onPetChange(event.target.checked)} aria-label="打开桌宠" />
              <span className="pet-toggle-track" aria-hidden="true"><span className="pet-toggle-thumb" /></span>
              <span>打开桌宠</span>
            </label>
            <p className="settings-note">桌宠跟随流程状态切换姿势与提示；按住可拖到屏幕任意位置，右键可快速关闭。</p>
          </div>
        </div>
      </div>
      {confirmOpen && <div className="modal-backdrop" role="presentation">
        <div className="modal-card consent-modal" role="alertdialog" aria-modal="true" aria-labelledby="consent-title" aria-describedby="consent-desc">
          <h4 id="consent-title">使用你的 API Key 运行全部流程？</h4>
          <p id="consent-desc">保存后，需求分析、项目搜索与深度核查都会使用这个 Key 调用模型，可能产生相应费用。同意一次即可，后续流程不会再重复询问。</p>
          <div className="modal-actions">
            <button type="button" className="primary" onClick={confirmSave}>OK，同意并保存</button>
            <button type="button" className="secondary" onClick={() => setConfirmOpen(false)}>取消</button>
          </div>
        </div>
      </div>}
    </aside>
  </>
}
