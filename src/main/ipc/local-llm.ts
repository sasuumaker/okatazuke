import path from 'path'
import { app } from 'electron'
import { getFeedbackPrompt } from './feedback'
import { getSystemPrompt } from './prompts'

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

let llamaModule: any = null
let modelInstance: any = null
let contextInstance: any = null

// システムプロンプトは prompts/system-prompt.txt から読み込み（getSystemPrompt()）

function getModelPath(): string {
  const isDev = !app.isPackaged
  if (isDev) {
    return path.join(app.getAppPath(), 'models', 'qwen3.5-4b-q4_k_m.gguf')
  }
  return path.join(path.dirname(app.getAppPath()), 'models', 'qwen3.5-4b-q4_k_m.gguf')
}

export async function initLocalLLM(): Promise<boolean> {
  try {
    const moduleName = 'node-llama-cpp'
    llamaModule = await import(/* @vite-ignore */ moduleName)
    const { getLlama } = llamaModule
    const llama = await getLlama()
    const modelPath = getModelPath()
    console.log('[LocalLLM] Loading model from:', modelPath)
    modelInstance = await llama.loadModel({ modelPath, gpuLayers: 0 })
    contextInstance = await modelInstance.createContext({ contextSize: 2048 })
    console.log('[LocalLLM] Model loaded successfully')
    return true
  } catch (err) {
    console.error('[LocalLLM] Failed to initialize:', err)
    llamaModule = null
    modelInstance = null
    contextInstance = null
    return false
  }
}

export async function isLocalLLMAvailable(): Promise<boolean> {
  return modelInstance !== null && contextInstance !== null
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

function parseLLMResponse(responseText: string, defaultConfirm: boolean): LLMResponse {
  try {
    const jsonMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, responseText]
    const jsonStr = jsonMatch[1]!.trim()
    const start = jsonStr.indexOf('{')
    const end = jsonStr.lastIndexOf('}')
    if (start === -1 || end === -1) throw new Error('No JSON found')
    const parsed = JSON.parse(jsonStr.substring(start, end + 1)) as LLMResponse
    return {
      message: parsed.message || 'すみません、うまく理解できませんでした。',
      commands: Array.isArray(parsed.commands) ? parsed.commands : [],
      requires_confirmation: parsed.requires_confirmation ?? defaultConfirm
    }
  } catch {
    return {
      message: responseText,
      commands: [],
      requires_confirmation: false
    }
  }
}

// キーワードベースの高速マッチ（LLM不要で即応答）
export function tryQuickMatch(message: string, currentDir: string, files: FileEntry[]): LLMResponse | null {
  const msg = message.trim()

  // view commands
  if (/大き[くい]|icon.?large|アイコン大/i.test(msg)) {
    return { message: '大きく表示しますね。', commands: [{ action: 'view', viewMode: 'icon-large' }], requires_confirmation: false }
  }
  if (/リスト|一覧|list|小さ[くい]|元の表示|普通に|前の見方/i.test(msg)) {
    return { message: 'リスト表示にしますね。', commands: [{ action: 'view', viewMode: 'list' }], requires_confirmation: false }
  }
  if (/ちょっと大き|少し大き|icon.?small|アイコン小/i.test(msg)) {
    return { message: '少し大きく表示しますね。', commands: [{ action: 'view', viewMode: 'icon-small' }], requires_confirmation: false }
  }

  // sort commands
  if (/名前[順じ]|あいうえお|名前で並/i.test(msg)) {
    return { message: '名前順に並べますね。', commands: [{ action: 'sort', sortMode: 'name' }], requires_confirmation: false }
  }
  if (/新し[いい]順|最近|日付[順じ]|古[いい]順/i.test(msg)) {
    return { message: '日付順に並べますね。', commands: [{ action: 'sort', sortMode: 'date' }], requires_confirmation: false }
  }
  if (/大き[いい]順|サイズ[順じ]|重[いい]順/i.test(msg)) {
    return { message: 'サイズ順に並べますね。', commands: [{ action: 'sort', sortMode: 'size' }], requires_confirmation: false }
  }
  if (/種類[ごべ]|種類別|同じ種類/i.test(msg)) {
    return { message: '種類ごとに並べますね。', commands: [{ action: 'sort', sortMode: 'type' }], requires_confirmation: false }
  }

  return null
}

export async function callLocalLLM(
  message: string,
  currentDir: string,
  files: FileEntry[]
): Promise<LLMResponse> {
  // まずキーワードマッチで即応答を試みる（速くて確実）
  const quickResult = tryQuickMatch(message, currentDir, files)
  if (quickResult) {
    console.log('[LocalLLM] Quick match:', JSON.stringify(quickResult))
    return quickResult
  }

  if (!contextInstance || !llamaModule) {
    throw new Error('ローカルAIが起動していません。')
  }

  const { LlamaChatSession } = llamaModule

  const fileListText = files
    .map(f => {
      const type = f.isDirectory ? '📁フォルダ' : '📄ファイル'
      const size = f.isDirectory ? '' : ` (${formatSize(f.size)})`
      return `  ${type}: ${f.name}${size}`
    })
    .join('\n')

  const userPrompt = `現在のフォルダ: ${currentDir}
フォルダの中身:
${fileListText || '（空のフォルダです）'}

ユーザーの指示: ${message}`

  const fullSystemPrompt = getSystemPrompt() + getFeedbackPrompt()

  // 毎回新しいセッション（会話履歴の蓄積によるハルシネーション防止）
  const session = new LlamaChatSession({
    contextSequence: contextInstance.getSequence(),
    systemPrompt: fullSystemPrompt
  })

  try {
    const response = await session.prompt(userPrompt, {
      maxTokens: 256,
      temperature: 0.1
    })
    console.log('[LocalLLM] Response:', response)
    return parseLLMResponse(response, true)
  } finally {
    session.dispose()
  }
}
