import { ipcMain, shell, nativeImage } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'
import { assertPathSafe } from './safety'

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'])

interface FileEntry {
  name: string
  path: string
  isDirectory: boolean
  size: number
  modifiedAt: string
  extension: string
}

// 操作履歴（元に戻す用）
interface UndoEntry {
  action: 'move' | 'rename' | 'create_folder' | 'delete'
  from: string
  to: string
  description: string
  timestamp: number
}

const undoStack: UndoEntry[] = []
const MAX_UNDO = 20

function pushUndo(entry: Omit<UndoEntry, 'timestamp'>): void {
  undoStack.push({ ...entry, timestamp: Date.now() })
  if (undoStack.length > MAX_UNDO) undoStack.shift()
}

export function registerFileOperations(): void {
  ipcMain.handle('file:list', async (_event, dirPath: string): Promise<FileEntry[]> => {
    assertPathSafe(dirPath)
    const entries = await fs.readdir(dirPath, { withFileTypes: true })
    const results: FileEntry[] = []

    for (const entry of entries) {
      // Skip hidden files/folders
      if (entry.name.startsWith('.')) continue

      const fullPath = path.join(dirPath, entry.name)
      try {
        const stat = await fs.stat(fullPath)
        results.push({
          name: entry.name,
          path: fullPath,
          isDirectory: entry.isDirectory(),
          size: stat.size,
          modifiedAt: stat.mtime.toISOString(),
          extension: entry.isDirectory() ? '' : path.extname(entry.name).toLowerCase()
        })
      } catch {
        // Skip files we can't stat (permissions, etc.)
      }
    }

    // Sort: directories first, then alphabetically
    results.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
      return a.name.localeCompare(b.name, 'ja')
    })

    return results
  })

  ipcMain.handle('file:create-folder', async (_event, dirPath: string): Promise<void> => {
    assertPathSafe(dirPath)
    await fs.mkdir(dirPath, { recursive: true })
    pushUndo({
      action: 'create_folder',
      from: dirPath,
      to: '',
      description: `フォルダ作成: ${path.basename(dirPath)}`
    })
  })

  ipcMain.handle('file:rename', async (_event, oldPath: string, newPath: string): Promise<void> => {
    assertPathSafe(oldPath)
    assertPathSafe(newPath)
    await fs.rename(oldPath, newPath)
    pushUndo({
      action: 'rename',
      from: oldPath,
      to: newPath,
      description: `名前変更: ${path.basename(oldPath)} → ${path.basename(newPath)}`
    })
  })

  ipcMain.handle('file:move', async (_event, from: string, to: string): Promise<void> => {
    assertPathSafe(from)
    assertPathSafe(to)

    // Ensure destination directory exists
    const destDir = path.dirname(to)
    await fs.mkdir(destDir, { recursive: true })

    await fs.rename(from, to)
    pushUndo({
      action: 'move',
      from: from,
      to: to,
      description: `移動: ${path.basename(from)}`
    })
  })

  ipcMain.handle('file:delete', async (_event, filePath: string): Promise<void> => {
    assertPathSafe(filePath)
    // Always use trash (recoverable)
    await shell.trashItem(filePath)
    // deleteはゴミ箱行きなので、undoでは「ゴミ箱から手動で戻してね」と案内
    pushUndo({
      action: 'delete',
      from: filePath,
      to: '',
      description: `削除（ゴミ箱）: ${path.basename(filePath)}`
    })
  })

  // 元に戻す
  ipcMain.handle('file:undo', async (): Promise<string> => {
    const entry = undoStack.pop()
    if (!entry) return 'NO_HISTORY'

    try {
      switch (entry.action) {
        case 'rename':
          assertPathSafe(entry.to)
          assertPathSafe(entry.from)
          await fs.rename(entry.to, entry.from)
          return `元に戻しました: ${path.basename(entry.to)} → ${path.basename(entry.from)}`

        case 'move':
          assertPathSafe(entry.to)
          assertPathSafe(entry.from)
          const destDir = path.dirname(entry.from)
          await fs.mkdir(destDir, { recursive: true })
          await fs.rename(entry.to, entry.from)
          return `元に戻しました: ${path.basename(entry.from)} を元の場所に戻しました`

        case 'create_folder':
          assertPathSafe(entry.from)
          // 空フォルダの場合のみ削除
          const contents = await fs.readdir(entry.from)
          if (contents.length === 0) {
            await fs.rmdir(entry.from)
            return `元に戻しました: フォルダ「${path.basename(entry.from)}」を削除しました`
          } else {
            return `フォルダ「${path.basename(entry.from)}」は中にファイルがあるため削除できませんでした`
          }

        case 'delete':
          return `「${path.basename(entry.from)}」はゴミ箱にあります。ゴミ箱から手動で戻してください`
      }
    } catch (err) {
      // 失敗した場合はエントリを戻さない（もう存在しない等）
      return `元に戻せませんでした: ${err instanceof Error ? err.message : '不明なエラー'}`
    }
  })

  // 戻せる操作があるか
  ipcMain.handle('file:can-undo', async (): Promise<{ canUndo: boolean; description: string }> => {
    if (undoStack.length === 0) return { canUndo: false, description: '' }
    const last = undoStack[undoStack.length - 1]
    return { canUndo: true, description: last.description }
  })

  ipcMain.handle('file:open', async (_event, filePath: string): Promise<void> => {
    assertPathSafe(filePath)
    await shell.openPath(filePath)
  })

  ipcMain.handle('get-home-dir', async (): Promise<string> => {
    return os.homedir()
  })

  ipcMain.handle('file:search', async (_event, dirPath: string, query: string, maxDepth = 5): Promise<FileEntry[]> => {
    assertPathSafe(dirPath)
    const results: FileEntry[] = []
    const lowerQuery = query.toLowerCase()
    const MAX_RESULTS = 50

    async function walk(dir: string, depth: number): Promise<void> {
      if (depth > maxDepth || results.length >= MAX_RESULTS) return
      let entries
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return // permission denied等
      }

      for (const entry of entries) {
        if (results.length >= MAX_RESULTS) break
        if (entry.name.startsWith('.')) continue

        const fullPath = path.join(dir, entry.name)
        const nameMatches = entry.name.toLowerCase().includes(lowerQuery)

        if (nameMatches) {
          try {
            const stat = await fs.stat(fullPath)
            results.push({
              name: entry.name,
              path: fullPath,
              isDirectory: entry.isDirectory(),
              size: stat.size,
              modifiedAt: stat.mtime.toISOString(),
              extension: entry.isDirectory() ? '' : path.extname(entry.name).toLowerCase()
            })
          } catch {
            // skip
          }
        }

        if (entry.isDirectory()) {
          await walk(fullPath, depth + 1)
        }
      }
    }

    await walk(dirPath, 0)
    results.sort((a, b) => a.name.localeCompare(b.name, 'ja'))
    return results
  })

  ipcMain.handle('file:thumbnail', async (_event, filePath: string): Promise<string | null> => {
    try {
      assertPathSafe(filePath)
      const ext = path.extname(filePath).toLowerCase()
      if (!IMAGE_EXTENSIONS.has(ext)) return null

      const stat = await fs.stat(filePath)
      // Skip very large files (>20MB)
      if (stat.size > 20 * 1024 * 1024) return null

      const img = nativeImage.createFromPath(filePath)
      if (img.isEmpty()) return null

      // Resize to thumbnail (max 120px)
      const resized = img.resize({ width: 120, height: 120 })
      return `data:image/png;base64,${resized.toPNG().toString('base64')}`
    } catch {
      return null
    }
  })
}
