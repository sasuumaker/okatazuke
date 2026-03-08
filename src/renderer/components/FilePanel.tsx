import type { FileEntry, ViewMode } from '../types'
import BreadcrumbNav from './BreadcrumbNav'
import FileItem from './FileItem'

interface FilePanelProps {
  files: FileEntry[]
  breadcrumbs: Array<{ name: string; path: string }>
  loading: boolean
  error: string | null
  searchQuery: string | null
  viewMode: ViewMode
  selectedPaths: string[]
  onNavigate: (path: string) => void
  onOpen: (path: string) => void
  onToggleSelect: (file: FileEntry) => void
}

export default function FilePanel({ files, breadcrumbs, loading, error, searchQuery, viewMode, selectedPaths, onNavigate, onOpen, onToggleSelect }: FilePanelProps) {
  return (
    <>
      {searchQuery ? (
        <div className="file-header">
          <span className="search-label">🔍 「{searchQuery}」の検索結果</span>
          <button onClick={() => onNavigate(breadcrumbs[breadcrumbs.length - 1]?.path || '')} className="search-clear">
            ✕ 戻る
          </button>
        </div>
      ) : (
        <BreadcrumbNav breadcrumbs={breadcrumbs} onNavigate={onNavigate} />
      )}

      <div className={`file-list ${viewMode !== 'list' ? 'file-grid' : ''} ${viewMode === 'icon-large' ? 'file-grid-large' : ''}`}>
        {loading && <div className="file-empty">読み込み中...</div>}
        {error && <div className="file-empty" style={{ color: '#ef4444' }}>{error}</div>}
        {!loading && !error && files.length === 0 && (
          <div className="file-empty">{searchQuery ? '見つかりませんでした' : 'このフォルダは空です'}</div>
        )}
        {!loading && !error && files.map(file => (
          <FileItem key={file.path} file={file} isSelected={selectedPaths.includes(file.path)} onNavigate={onNavigate} onOpen={onOpen} onToggleSelect={onToggleSelect} showFullPath={!!searchQuery} viewMode={viewMode} />
        ))}
      </div>

      <div className="file-footer">
        {searchQuery ? `${files.length} 件の検索結果` : `${files.length} 個のアイテム`}
      </div>
    </>
  )
}
