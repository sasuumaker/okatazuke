import { useState, useEffect, useCallback, useRef } from 'react'
import type { FileEntry, ViewMode, SortMode } from '../types'

export function useFileSystem() {
  const [currentDir, setCurrentDir] = useState('')
  const [files, setFiles] = useState<FileEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('icon-large')
  const [sortMode, setSortMode] = useState<SortMode>('name')
  const dirHistoryRef = useRef<string[]>([])

  const loadFiles = useCallback(async (dirPath: string) => {
    console.log('[loadFiles] Loading:', dirPath)
    setLoading(true)
    setError(null)
    setSearchQuery(null)
    try {
      const entries = await window.electronAPI.fileList(dirPath)
      console.log('[loadFiles] Success:', entries.length, 'items in', dirPath)
      setFiles(entries)
      setCurrentDir(dirPath)
    } catch (err) {
      console.log('[loadFiles] Error:', err)
      setError(err instanceof Error ? err.message : 'ファイルの読み込みに失敗しました')
    } finally {
      setLoading(false)
    }
  }, [])

  const navigateTo = useCallback((dirPath: string) => {
    // 現在のディレクトリを履歴に積む（戻る用）
    if (currentDir && currentDir !== dirPath) {
      dirHistoryRef.current.push(currentDir)
    }
    loadFiles(dirPath)
  }, [loadFiles, currentDir])

  const goBack = useCallback(() => {
    const prev = dirHistoryRef.current.pop()
    if (prev) {
      loadFiles(prev)
      return true
    }
    return false
  }, [loadFiles])

  const canGoBack = useCallback(() => {
    return dirHistoryRef.current.length > 0
  }, [])

  const refresh = useCallback(() => {
    if (currentDir) loadFiles(currentDir)
  }, [currentDir, loadFiles])

  const showSearchResults = useCallback((results: FileEntry[], query: string) => {
    setFiles(results)
    setSearchQuery(query)
    setError(null)
    setLoading(false)
  }, [])

  // Initialize with home directory
  useEffect(() => {
    window.electronAPI.getHomeDir().then(home => loadFiles(home))
  }, [loadFiles])

  // Sort files (directories always first)
  const sortedFiles = (() => {
    const sorted = [...files]
    sorted.sort((a, b) => {
      // Directories always first
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
      switch (sortMode) {
        case 'date':
          return new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime()
        case 'size':
          return b.size - a.size
        case 'type':
          if (a.extension !== b.extension) return a.extension.localeCompare(b.extension)
          return a.name.localeCompare(b.name, 'ja')
        case 'name':
        default:
          return a.name.localeCompare(b.name, 'ja')
      }
    })
    return sorted
  })()

  // Build breadcrumb parts (Windows: C:\Users\... / Mac: /Users/...)
  const breadcrumbs = (() => {
    if (!currentDir) return []
    const sep = currentDir.includes('\\') ? '\\' : '/'
    const parts = currentDir.split(/[\\/]/).filter(Boolean)
    return parts.map((part, i, arr) => {
      const pathParts = arr.slice(0, i + 1)
      let fullPath: string
      if (currentDir.startsWith('/')) {
        // Mac/Linux: /Users/sasou/...
        fullPath = '/' + pathParts.join('/')
      } else {
        // Windows: C:\Users\sasou\...
        fullPath = pathParts.join(sep)
      }
      return { name: part, path: fullPath }
    })
  })()

  return {
    currentDir,
    files: sortedFiles,
    loading,
    error,
    breadcrumbs,
    searchQuery,
    viewMode,
    setViewMode,
    sortMode,
    setSortMode,
    navigateTo,
    goBack,
    canGoBack,
    refresh,
    showSearchResults
  }
}
