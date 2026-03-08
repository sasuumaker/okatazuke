import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  fileList: (dirPath: string) => ipcRenderer.invoke('file:list', dirPath),
  fileCreateFolder: (dirPath: string) => ipcRenderer.invoke('file:create-folder', dirPath),
  fileRename: (oldPath: string, newPath: string) => ipcRenderer.invoke('file:rename', oldPath, newPath),
  fileMove: (from: string, to: string) => ipcRenderer.invoke('file:move', from, to),
  fileDelete: (filePath: string) => ipcRenderer.invoke('file:delete', filePath),
  fileOpen: (filePath: string) => ipcRenderer.invoke('file:open', filePath),
  fileSearch: (dirPath: string, query: string) => ipcRenderer.invoke('file:search', dirPath, query),
  getHomeDir: () => ipcRenderer.invoke('get-home-dir'),
  askGemini: (message: string, currentDir: string, files: unknown[]) =>
    ipcRenderer.invoke('ask-gemini', message, currentDir, files),
  askVision: (message: string, imagePath: string) =>
    ipcRenderer.invoke('ask-vision', message, imagePath),
  getApiKey: () => ipcRenderer.invoke('config:get-api-key'),
  setApiKey: (key: string) => ipcRenderer.invoke('config:set-api-key', key),
  validateApiKey: (key: string) => ipcRenderer.invoke('config:validate-api-key', key),
  getApiKeyVision: () => ipcRenderer.invoke('config:get-api-key-vision'),
  setApiKeyVision: (key: string) => ipcRenderer.invoke('config:set-api-key-vision', key),
  getThumbnail: (filePath: string) => ipcRenderer.invoke('file:thumbnail', filePath),
  addFeedback: (userSaid: string, aiAction: string, correction: string, correctAction: string) =>
    ipcRenderer.invoke('feedback:add', userSaid, aiAction, correction, correctAction),
  fileUndo: () => ipcRenderer.invoke('file:undo'),
  fileCanUndo: () => ipcRenderer.invoke('file:can-undo'),
})
