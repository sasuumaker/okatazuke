import type { ChatMessage as ChatMessageType } from '../types'

interface ChatMessageProps {
  message: ChatMessageType
  isPending: boolean
  onConfirm?: (confirmed: boolean) => void
}

export default function ChatMessage({ message, isPending, onConfirm }: ChatMessageProps) {
  const isUser = message.role === 'user'
  const isConfirm = message.role === 'confirm'

  return (
    <div className={`msg-row ${message.role}`}>
      <div className={`msg-bubble ${message.role}`}>
        {!isUser && (
          <div className="msg-label">
            {isConfirm ? '⚠️ 確認' : '🤖 おかたづけ'}
          </div>
        )}
        <div>{message.content}</div>
        {isConfirm && isPending && onConfirm && (
          <div className="confirm-buttons">
            <button className="btn-yes" onClick={() => onConfirm(true)}>はい</button>
            <button className="btn-no" onClick={() => onConfirm(false)}>いいえ</button>
          </div>
        )}
      </div>
    </div>
  )
}
