import { ipcMain, app } from 'electron'
import { writeFileSync, unlinkSync, existsSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { fork, type ChildProcess } from 'child_process'

let worker: ChildProcess | null = null
let whisperReady = false
let requestId = 0

// 保留中のリクエスト
const pending = new Map<number, { resolve: (text: string) => void; reject: (err: Error) => void }>()

function getWorkerScriptPath(): string {
  if (!app.isPackaged) {
    // 開発時: プロジェクトルートのscripts/
    return join(__dirname, '../../scripts/whisper-worker.js')
  }
  // 本番時: extraResources に配置される
  return join(process.resourcesPath, 'scripts/whisper-worker.js')
}

function startWorker(): void {
  if (worker) return

  const scriptPath = getWorkerScriptPath()
  console.log('[Whisper] Starting worker:', scriptPath)

  worker = fork(scriptPath, [], {
    stdio: ['pipe', 'inherit', 'inherit', 'ipc'],
    env: { ...process.env }
  })

  worker.on('message', (msg: { type: string; id?: number; text?: string; error?: string; success?: boolean }) => {
    if (msg.type === 'ready') {
      console.log('[Whisper] Worker process started')
    } else if (msg.type === 'init') {
      if (msg.success) {
        whisperReady = true
        console.log('[Whisper] Model ready in worker')
      }
    } else if (msg.type === 'result' && msg.id !== undefined) {
      const p = pending.get(msg.id)
      if (p) {
        pending.delete(msg.id)
        p.resolve(msg.text || '')
      }
    } else if (msg.type === 'error' && msg.id !== undefined) {
      const p = pending.get(msg.id)
      if (p) {
        pending.delete(msg.id)
        p.reject(new Error(msg.error || '音声認識エラー'))
      }
    }
  })

  worker.on('exit', (code) => {
    console.log('[Whisper] Worker exited with code:', code)
    worker = null
    whisperReady = false
    // 保留中のリクエストをすべてエラーにする
    for (const [id, p] of pending) {
      p.reject(new Error('音声認識プロセスが終了しました'))
      pending.delete(id)
    }
  })
}

function transcribe(wavPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!worker) {
      startWorker()
    }

    const id = ++requestId
    const cacheDir = join(app.getPath('userData'), 'whisper-models')

    pending.set(id, { resolve, reject })

    worker!.send({
      type: 'transcribe',
      id,
      wavPath,
      cacheDir
    })

    // 120秒タイムアウト（初回はモデルダウンロードがある）
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id)
        reject(new Error('音声認識がタイムアウトしました'))
      }
    }, 120000)
  })
}

export function registerWhisperHandlers(): void {
  ipcMain.handle('speech:ready', () => whisperReady)

  ipcMain.handle('speech:transcribe', async (_event, wavData: Uint8Array) => {
    // WAVデータを一時ファイルに保存
    const tmpPath = join(tmpdir(), `okatazuke-audio-${Date.now()}.wav`)
    writeFileSync(tmpPath, Buffer.from(wavData))
    console.log('[Whisper] Transcribing:', tmpPath, '(', wavData.length, 'bytes)')

    try {
      const text = await transcribe(tmpPath)
      return text
    } finally {
      try {
        if (existsSync(tmpPath)) unlinkSync(tmpPath)
      } catch { /* ignore */ }
    }
  })
}
