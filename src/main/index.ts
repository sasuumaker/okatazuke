import { app, BrowserWindow, session, globalShortcut } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { registerFileOperations } from './ipc/file-operations'
import { registerGeminiHandlers } from './ipc/gemini'
import { registerConfigHandlers } from './ipc/config'
import { registerFeedbackHandlers } from './ipc/feedback'
import { initLocalLLM } from './ipc/local-llm'

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 700,
    minWidth: 800,
    minHeight: 500,
    title: 'おかたづけ',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  // F12でDevToolsを開けるようにする（デバッグ用）
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.key === 'F12') {
      mainWindow.webContents.toggleDevTools()
    }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  // マイクのパーミッションを自動許可
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media') {
      callback(true)
    } else {
      callback(true)
    }
  })

  registerConfigHandlers()
  registerFileOperations()
  registerGeminiHandlers()
  registerFeedbackHandlers()
  createWindow()

  // ローカルLLMをバックグラウンドで初期化（起動を遅延させない）
  initLocalLLM().then(ok => {
    console.log('[Main] Local LLM ready:', ok)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
