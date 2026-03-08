import { useState, useEffect } from 'react'
import type { FileEntry, ViewMode } from '../types'

interface FileItemProps {
  file: FileEntry
  isSelected?: boolean
  onNavigate: (path: string) => void
  onOpen: (path: string) => void
  onToggleSelect: (file: FileEntry) => void
  showFullPath?: boolean
  viewMode?: ViewMode
}

const FILE_ICONS: Record<string, string> = {
  '.jpg': '🖼️', '.jpeg': '🖼️', '.png': '🖼️', '.gif': '🖼️', '.bmp': '🖼️', '.webp': '🖼️',
  '.pdf': '📕', '.doc': '📘', '.docx': '📘', '.xls': '📗', '.xlsx': '📗',
  '.ppt': '📙', '.pptx': '📙',
  '.txt': '📝', '.csv': '📝', '.log': '📝',
  '.mp3': '🎵', '.wav': '🎵', '.m4a': '🎵',
  '.mp4': '🎬', '.avi': '🎬', '.mov': '🎬', '.mkv': '🎬',
  '.zip': '📦', '.rar': '📦', '.7z': '📦',
  '.exe': '⚙️', '.msi': '⚙️',
  '.html': '🌐', '.htm': '🌐',
}

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'])

function getIcon(file: FileEntry): string {
  if (file.isDirectory) return '📁'
  return FILE_ICONS[file.extension] || '📄'
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}

function getParentPath(fullPath: string): string {
  const sep = fullPath.includes('\\') ? '\\' : '/'
  const parts = fullPath.split(/[\\/]/)
  parts.pop()
  return parts.join(sep)
}

export default function FileItem({ file, isSelected, onNavigate, onOpen, onToggleSelect, showFullPath, viewMode = 'list' }: FileItemProps) {
  const [thumbnail, setThumbnail] = useState<string | null>(null)
  const isImage = !file.isDirectory && IMAGE_EXTENSIONS.has(file.extension)
  const isIconView = viewMode === 'icon-small' || viewMode === 'icon-large'

  useEffect(() => {
    if (isImage) {
      window.electronAPI.getThumbnail(file.path).then(t => setThumbnail(t))
    }
  }, [file.path, isImage])

  // シングルクリック = 選択トグル（複数選択対応）
  const handleClick = () => {
    onToggleSelect(file)
  }

  // ダブルクリック = フォルダ移動 or ファイルを開く
  const handleDoubleClick = () => {
    if (showFullPath) {
      onNavigate(file.isDirectory ? file.path : getParentPath(file.path))
    } else if (file.isDirectory) {
      onNavigate(file.path)
    } else {
      onOpen(file.path)
    }
  }

  if (isIconView) {
    return (
      <div
        className={`file-tile ${file.isDirectory ? 'is-dir' : ''} ${viewMode === 'icon-large' ? 'tile-large' : ''} ${isSelected ? 'selected' : ''}`}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
      >
        {thumbnail ? (
          <img src={thumbnail} alt={file.name} className={`tile-thumb ${viewMode === 'icon-large' ? 'tile-thumb-large' : ''}`} />
        ) : (
          <span className={`tile-icon ${viewMode === 'icon-large' ? 'tile-icon-large' : ''}`}>{getIcon(file)}</span>
        )}
        <span className="tile-name">{file.name}</span>
      </div>
    )
  }

  return (
    <div
      className={`file-item ${file.isDirectory ? 'is-dir' : ''} ${isSelected ? 'selected' : ''}`}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
    >
      {thumbnail ? (
        <img src={thumbnail} alt={file.name} className="file-thumb" />
      ) : (
        <span className="file-icon">{getIcon(file)}</span>
      )}
      <span className="file-name-col">
        <span className="file-name">{file.name}</span>
        {showFullPath && <span className="file-path-hint">{getParentPath(file.path)}</span>}
      </span>
      {!file.isDirectory && <span className="file-size">{formatSize(file.size)}</span>}
      <span className="file-date">{formatDate(file.modifiedAt)}</span>
    </div>
  )
}
