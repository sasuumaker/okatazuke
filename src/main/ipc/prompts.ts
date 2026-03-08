import { app } from 'electron'
import { readFileSync } from 'fs'
import { join } from 'path'

let cachedPrompt: string | null = null

export function getSystemPrompt(): string {
  if (cachedPrompt) return cachedPrompt
  const promptPath = app.isPackaged
    ? join(process.resourcesPath, 'prompts', 'system-prompt.txt')
    : join(app.getAppPath(), 'prompts', 'system-prompt.txt')
  try {
    cachedPrompt = readFileSync(promptPath, 'utf-8')
    return cachedPrompt
  } catch (err) {
    console.error('[Prompts] Failed to load system prompt:', err)
    return 'あなたはファイル整理アシスタントです。ユーザーの指示をJSON形式で返してください。'
  }
}
