export interface FileEntry {
  name: string
  path: string
  isDirectory: boolean
  size: number
  modifiedAt: string
  extension: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'confirm'
  content: string
  commands?: FileCommand[]
  timestamp: number
}

export type FileAction = 'list' | 'create_folder' | 'rename' | 'move' | 'delete' | 'open' | 'search' | 'view' | 'sort'

export type ViewMode = 'list' | 'icon-small' | 'icon-large'
export type SortMode = 'name' | 'date' | 'size' | 'type'

export interface FileCommand {
  action: FileAction
  path?: string
  from?: string
  to?: string
  newName?: string
  query?: string
  viewMode?: ViewMode
  sortMode?: SortMode
}

export interface GeminiResponse {
  message: string
  commands: FileCommand[]
  requires_confirmation: boolean
}

export interface ElectronAPI {
  fileList: (dirPath: string) => Promise<FileEntry[]>
  fileCreateFolder: (dirPath: string) => Promise<void>
  fileRename: (oldPath: string, newPath: string) => Promise<void>
  fileMove: (from: string, to: string) => Promise<void>
  fileDelete: (filePath: string) => Promise<void>
  fileOpen: (filePath: string) => Promise<void>
  fileSearch: (dirPath: string, query: string) => Promise<FileEntry[]>
  getHomeDir: () => Promise<string>
  askGemini: (message: string, currentDir: string, files: FileEntry[]) => Promise<GeminiResponse>
  askVision: (message: string, imagePath: string) => Promise<GeminiResponse>
  getApiKey: () => Promise<string | null>
  setApiKey: (key: string) => Promise<void>
  validateApiKey: (key: string) => Promise<boolean>
  getApiKeyVision: () => Promise<string | null>
  setApiKeyVision: (key: string) => Promise<void>
  getThumbnail: (filePath: string) => Promise<string | null>
  addFeedback: (userSaid: string, aiAction: string, correction: string, correctAction: string) => Promise<void>
  fileUndo: () => Promise<string>
  fileCanUndo: () => Promise<{ canUndo: boolean; description: string }>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
