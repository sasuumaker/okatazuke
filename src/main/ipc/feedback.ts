import { ipcMain, app } from 'electron'
import fs from 'fs'
import path from 'path'

const FEEDBACK_FILE = path.join(app.getPath('userData'), 'feedback.json')
const MAX_ENTRIES = 30 // 最大30件（プロンプト肥大化防止）

export interface FeedbackEntry {
  userSaid: string       // ユーザーの元の指示
  aiAction: string       // AIがやったこと（例: "moveコマンドを提案"）
  correction: string     // ユーザーの修正（例: "フォルダ移動してほしかった"）
  correctAction: string  // 正しかったアクション（例: "list"）
  timestamp: number
}

function readFeedback(): FeedbackEntry[] {
  try {
    if (fs.existsSync(FEEDBACK_FILE)) {
      return JSON.parse(fs.readFileSync(FEEDBACK_FILE, 'utf-8'))
    }
  } catch {
    // corrupted file, reset
  }
  return []
}

function writeFeedback(entries: FeedbackEntry[]): void {
  // 最新MAX_ENTRIES件だけ保持
  const trimmed = entries.slice(-MAX_ENTRIES)
  fs.writeFileSync(FEEDBACK_FILE, JSON.stringify(trimmed, null, 2), 'utf-8')
}

export function getFeedbackPrompt(): string {
  const entries = readFeedback()
  if (entries.length === 0) return ''

  const examples = entries.map(e =>
    `- ユーザーが「${e.userSaid}」と言った時、${e.aiAction}をしたが間違いでした。正しくは「${e.correction}」→ ${e.correctAction}コマンドが正解です。`
  ).join('\n')

  return `\n\n【過去の修正履歴（このユーザーの癖を学習済み）】\n以下のパターンを覚えて、同じ間違いを繰り返さないでください:\n${examples}`
}

export function registerFeedbackHandlers(): void {
  ipcMain.handle('feedback:add', async (
    _event,
    userSaid: string,
    aiAction: string,
    correction: string,
    correctAction: string
  ): Promise<void> => {
    const entries = readFeedback()
    entries.push({
      userSaid,
      aiAction,
      correction,
      correctAction,
      timestamp: Date.now()
    })
    writeFeedback(entries)
  })

  ipcMain.handle('feedback:get-all', async (): Promise<FeedbackEntry[]> => {
    return readFeedback()
  })

  ipcMain.handle('feedback:clear', async (): Promise<void> => {
    writeFeedback([])
  })
}
