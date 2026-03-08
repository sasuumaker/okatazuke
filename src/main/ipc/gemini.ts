import { ipcMain } from 'electron'
import { isLocalLLMAvailable, callLocalLLM, tryQuickMatch } from './local-llm'

interface FileEntry {
  name: string
  path: string
  isDirectory: boolean
  size: number
  modifiedAt: string
  extension: string
}

interface LLMResponse {
  message: string
  commands: Array<{
    action: string
    path?: string
    from?: string
    to?: string
    newName?: string
    query?: string
    viewMode?: string
    sortMode?: string
  }>
  requires_confirmation: boolean
}

export function registerGeminiHandlers(): void {
  ipcMain.handle(
    'ask-gemini',
    async (_event, message: string, currentDir: string, files: FileEntry[]): Promise<LLMResponse> => {
      // 最優先: キーワードマッチで即応答（view/sort等のUI操作）
      const quickResult = tryQuickMatch(message, currentDir, files)
      if (quickResult) {
        console.log('[AI] Quick match:', JSON.stringify(quickResult))
        return quickResult
      }

      // ローカルLLMで処理
      if (await isLocalLLMAvailable()) {
        console.log('[AI] Using local LLM')
        return callLocalLLM(message, currentDir, files)
      }

      throw new Error('AIが起動していません。アプリを再起動してください。')
    }
  )
}
