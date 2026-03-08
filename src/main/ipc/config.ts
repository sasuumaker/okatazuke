import { ipcMain, app } from 'electron'
import fs from 'fs'
import path from 'path'

const CONFIG_FILE = path.join(app.getPath('userData'), 'config.json')

interface AppConfig {
  apiKey?: string
  apiKeyVision?: string
}

function readConfig(): AppConfig {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
    }
  } catch {
    // corrupted file, reset
  }
  return {}
}

function writeConfig(config: AppConfig): void {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8')
}

export function getApiKey(): string | null {
  return readConfig().apiKey || null
}

export function getApiKeyVision(): string | null {
  return readConfig().apiKeyVision || null
}

export function registerConfigHandlers(): void {
  ipcMain.handle('config:get-api-key', async (): Promise<string | null> => {
    return getApiKey()
  })

  ipcMain.handle('config:set-api-key', async (_event, key: string): Promise<void> => {
    const config = readConfig()
    config.apiKey = key
    writeConfig(config)
  })

  ipcMain.handle('config:get-api-key-vision', async (): Promise<string | null> => {
    return getApiKeyVision()
  })

  ipcMain.handle('config:set-api-key-vision', async (_event, key: string): Promise<void> => {
    const config = readConfig()
    config.apiKeyVision = key
    writeConfig(config)
  })

  ipcMain.handle('config:validate-api-key', async (_event, key: string): Promise<boolean> => {
    // キーの形式チェックのみ（ネットワーク不要）
    // Z.AI APIキーは十分な長さがあればOKとする
    const trimmed = key.trim()
    if (!trimmed || trimmed.length < 10) return false
    return true
  })
}
