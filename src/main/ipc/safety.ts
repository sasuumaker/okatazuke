import path from 'path'
import os from 'os'

const homeDir = os.homedir()

const BLOCKED_DIRS_WIN = [
  'AppData',
  'Application Data',
  'Local Settings',
  'ntuser',
]

const BLOCKED_DIRS_COMMON = [
  'node_modules',
  '.git',
  '.ssh',
  '.gnupg',
]

const SYSTEM_DIRS_WIN = [
  'C:\\Windows',
  'C:\\Program Files',
  'C:\\Program Files (x86)',
  'C:\\ProgramData',
]

const SYSTEM_DIRS_MAC = [
  '/System',
  '/Library',
  '/usr',
  '/bin',
  '/sbin',
  '/private',
  '/var',
]

export function isPathSafe(targetPath: string): { safe: boolean; reason?: string } {
  const normalized = path.resolve(targetPath)

  // Must be within user home directory
  if (!normalized.startsWith(homeDir)) {
    return { safe: false, reason: 'ユーザーフォルダの外にはアクセスできません' }
  }

  // Check relative path from home
  const relative = path.relative(homeDir, normalized)
  const parts = relative.split(path.sep)

  // Block system/hidden directories
  for (const part of parts) {
    if (BLOCKED_DIRS_WIN.some(d => part.toLowerCase() === d.toLowerCase())) {
      return { safe: false, reason: `${part} はシステムフォルダのためアクセスできません` }
    }
    if (BLOCKED_DIRS_COMMON.some(d => part === d)) {
      return { safe: false, reason: `${part} はシステムフォルダのためアクセスできません` }
    }
  }

  // Block absolute system paths
  const systemDirs = process.platform === 'win32' ? SYSTEM_DIRS_WIN : SYSTEM_DIRS_MAC
  for (const sysDir of systemDirs) {
    if (normalized.startsWith(sysDir)) {
      return { safe: false, reason: 'システムフォルダにはアクセスできません' }
    }
  }

  // Prevent path traversal
  if (relative.includes('..')) {
    return { safe: false, reason: 'パストラバーサルは許可されていません' }
  }

  return { safe: true }
}

export function assertPathSafe(targetPath: string): void {
  const result = isPathSafe(targetPath)
  if (!result.safe) {
    throw new Error(result.reason)
  }
}
