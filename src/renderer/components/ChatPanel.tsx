import { useState, useRef, useEffect } from 'react'
import type { ChatMessage as ChatMessageType, FileEntry } from '../types'
import ChatMessage from './ChatMessage'

interface ChatPanelProps {
  messages: ChatMessageType[]
  isThinking: boolean
  pendingMessageId: string | null
  selectedFiles: FileEntry[]
  onSend: (text: string) => void
  onConfirm: (confirmed: boolean) => void
  onUndo: () => void
  onOpenSettings: () => void
  onClearSelection: () => void
}

export default function ChatPanel({ messages, isThinking, pendingMessageId, selectedFiles, onSend, onConfirm, onUndo, onOpenSettings, onClearSelection }: ChatPanelProps) {
  const [input, setInput] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isThinking])

  const handleSubmit = () => {
    if (!input.trim() || isThinking) return
    onSend(input.trim())
    setInput('')
    inputRef.current?.focus()
  }


  return (
    <>
      <div className="chat-header">
        <span>💬 チャット</span>
        <div className="chat-header-buttons">
          <button onClick={onUndo} disabled={isThinking} title="元に戻す" className="undo-btn">↩ 戻す</button>
          <button onClick={onOpenSettings} title="設定">⚙️</button>
        </div>
      </div>

      <div className="chat-messages">
        {messages.map(msg => (
          <ChatMessage
            key={msg.id}
            message={msg}
            isPending={msg.id === pendingMessageId}
            onConfirm={msg.id === pendingMessageId ? onConfirm : undefined}
          />
        ))}

        {isThinking && (
          <div className="msg-row assistant">
            <div className="thinking-bubble">
              <div className="msg-label">🤖 おかたづけ</div>
              考え中...
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="chat-input-area">
        {selectedFiles.length > 0 && (
          <div className="selected-file-indicator">
            <span>
              {selectedFiles.length === 1
                ? `${selectedFiles[0].isDirectory ? '📁' : '📄'} ${selectedFiles[0].name}`
                : `${selectedFiles.length}件選択中`
              }
            </span>
            <button onClick={onClearSelection} className="selected-file-clear">✕</button>
          </div>
        )}
        <div className="chat-input-row">
          <textarea
            ref={inputRef}
            className="chat-textarea"
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="やりたいことを教えてください..."
            rows={2}
            disabled={isThinking}
          />
          <button
            onClick={handleSubmit}
            disabled={isThinking || !input.trim()}
            className="send-btn"
          >
            送信
          </button>
        </div>
      </div>
    </>
  )
}
