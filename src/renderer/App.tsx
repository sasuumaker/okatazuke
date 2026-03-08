import { useState, useEffect, useCallback, useRef } from 'react'
import ChatPanel from './components/ChatPanel'
import FilePanel from './components/FilePanel'
import ApiKeySetup from './components/ApiKeySetup'
import { useFileSystem } from './hooks/useFileSystem'
import { useChat } from './hooks/useChat'
import type { FileEntry } from './types'

export default function App() {
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [chatWidth, setChatWidth] = useState(400)
  const [selectedFiles, setSelectedFiles] = useState<FileEntry[]>([])
  const isDragging = useRef(false)

  const handleMouseDown = useCallback(() => {
    isDragging.current = true
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [])

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return
      const newWidth = Math.max(280, Math.min(e.clientX, 600))
      setChatWidth(newWidth)
    }
    const handleMouseUp = () => {
      if (isDragging.current) {
        isDragging.current = false
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
      }
    }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [])

  const { currentDir, files, loading, error, breadcrumbs, searchQuery, viewMode, setViewMode, sortMode, setSortMode, navigateTo, goBack, refresh, showSearchResults } = useFileSystem()
  const { messages, isThinking, pendingMessageId, sendMessage, confirmAction, undoLastAction } = useChat(
    currentDir,
    files,
    refresh,
    navigateTo,
    showSearchResults,
    goBack,
    setViewMode,
    setSortMode,
    selectedFiles
  )

  // ディレクトリ移動時に選択をリセット
  useEffect(() => {
    setSelectedFiles([])
  }, [currentDir])

  const handleToggleSelect = useCallback((file: FileEntry) => {
    setSelectedFiles(prev => {
      const exists = prev.some(f => f.path === file.path)
      if (exists) return prev.filter(f => f.path !== file.path)
      return [...prev, file]
    })
  }, [])

  useEffect(() => {
    window.electronAPI.getApiKey().then(key => setHasApiKey(!!key))
  }, [])

  const handleOpenFile = async (path: string) => {
    try {
      await window.electronAPI.fileOpen(path)
    } catch {
      // silently fail
    }
  }

  if (hasApiKey === null) {
    return <div className="loading-screen">読み込み中...</div>
  }

  if (!hasApiKey || showSettings) {
    return (
      <ApiKeySetup
        onSaved={() => {
          setHasApiKey(true)
          setShowSettings(false)
        }}
      />
    )
  }

  return (
    <div className="app-layout">
      <div className="chat-side" style={{ width: chatWidth }}>
        <ChatPanel
          messages={messages}
          isThinking={isThinking}
          pendingMessageId={pendingMessageId}
          selectedFiles={selectedFiles}
          onSend={sendMessage}
          onConfirm={confirmAction}
          onUndo={undoLastAction}
          onOpenSettings={() => setShowSettings(true)}
          onClearSelection={() => setSelectedFiles([])}
        />
      </div>
      <div className="resize-handle" onMouseDown={handleMouseDown} />
      <div className="file-side">
        <FilePanel
          files={files}
          breadcrumbs={breadcrumbs}
          loading={loading}
          error={error}
          searchQuery={searchQuery}
          viewMode={viewMode}
          selectedPaths={selectedFiles.map(f => f.path)}
          onNavigate={navigateTo}
          onOpen={handleOpenFile}
          onToggleSelect={handleToggleSelect}
        />
      </div>
    </div>
  )
}
