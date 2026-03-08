import { useState, useEffect } from 'react'

interface ApiKeySetupProps {
  onSaved: () => void
}

export default function ApiKeySetup({ onSaved }: ApiKeySetupProps) {
  const [key, setKey] = useState('')
  const [status, setStatus] = useState<'idle' | 'checking' | 'error' | 'success'>('idle')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    window.electronAPI.getApiKey().then(k => { if (k) setKey(k) })
  }, [])

  const handleSave = async () => {
    const trimmed = key.trim()
    if (!trimmed) return

    setStatus('checking')
    setErrorMsg('')

    const valid = await window.electronAPI.validateApiKey(trimmed)

    if (valid) {
      await window.electronAPI.setApiKey(trimmed)
      setStatus('success')
      setTimeout(onSaved, 500)
    } else {
      setStatus('error')
      setErrorMsg('APIキーが正しくないようです。もう一度確認してください。')
    }
  }

  return (
    <div className="setup-screen">
      <div className="setup-card">
        <div className="setup-icon">🧹</div>
        <div className="setup-title">おかたづけ</div>
        <div className="setup-subtitle">ファイル整理のお手伝いをします</div>

        <label className="setup-label">APIキーを入れてください</label>
        <input
          type="password"
          className="setup-input"
          value={key}
          onChange={e => setKey(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSave()}
          placeholder="ここにAPIキーを貼り付け..."
          disabled={status === 'checking'}
          autoFocus
        />
        <div className="setup-hint">Z.AI のAPIキーを入力してください</div>

        {status === 'error' && <div className="setup-error">{errorMsg}</div>}
        {status === 'success' && <div className="setup-success">設定できました！</div>}

        <button
          className="setup-btn"
          onClick={handleSave}
          disabled={!key.trim() || status === 'checking'}
        >
          {status === 'checking' ? '確認中...' : 'はじめる'}
        </button>
      </div>
    </div>
  )
}
