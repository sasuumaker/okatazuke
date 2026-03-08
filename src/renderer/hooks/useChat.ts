import { useState, useCallback, useRef } from 'react'
import type { ChatMessage, FileCommand, FileEntry, GeminiResponse, ViewMode, SortMode } from '../types'

let messageIdCounter = 0
function nextId(): string {
  return `msg-${Date.now()}-${++messageIdCounter}`
}

// ユーザーが修正・訂正している時のキーワード
const CORRECTION_KEYWORDS = [
  'そうじゃなくて', '違う', 'ちがう', '違います', 'そうじゃない',
  'じゃなくて', 'ではなくて', 'そっちじゃない', 'それじゃない',
  'やめて', 'キャンセル', '戻して', '間違', 'まちが'
]

function isCorrection(text: string): boolean {
  return CORRECTION_KEYWORDS.some(kw => text.includes(kw))
}

interface LastExchange {
  userMessage: string
  aiAction: string // AIがやったことの要約
  commands: FileCommand[]
}

// 「これ」「それ」など選択ファイルを指す指示語
const KORE_KEYWORDS = ['これ', 'これを', 'これの', 'こいつ', 'このファイル', 'このフォルダ', 'この子']

// 「これ何？」系の単純な質問パターン（操作指示を含まない）
const KORE_QUESTION_PATTERNS = [
  /^これ(なに|何|は|って)[？?]?$/,
  /^これ(なに|何)(？|\?|$)/,
  /^これは(なに|何)(？|\?|$)/,
  /^これって(なに|何)(？|\?|$)/,
  /^これ(わかる|分かる)(？|\?|$)/,
  /^これに意識できる(？|\?|$)/,
]

function isKoreQuestion(text: string): boolean {
  const t = text.trim()
  return KORE_QUESTION_PATTERNS.some(p => p.test(t))
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

function resolveKore(text: string, selectedFiles: FileEntry[]): { resolved: string; injected: boolean } {
  if (selectedFiles.length === 0) return { resolved: text, injected: false }
  const hasKore = KORE_KEYWORDS.some(kw => text.includes(kw))
  if (!hasKore) return { resolved: text, injected: false }
  return { resolved: text, injected: true }
}

export function useChat(
  currentDir: string,
  files: FileEntry[],
  onCommandsExecuted: () => void,
  navigateTo: (path: string) => void,
  showSearchResults: (results: FileEntry[], query: string) => void,
  goBack: () => boolean,
  setViewMode: (mode: ViewMode) => void,
  setSortMode: (mode: SortMode) => void,
  selectedFiles: FileEntry[]
) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'こんにちは！ファイルの整理をお手伝いします。\n何をしたいか教えてくださいね。',
      timestamp: Date.now()
    }
  ])
  const [isThinking, setIsThinking] = useState(false)
  const [pendingCommands, setPendingCommands] = useState<FileCommand[] | null>(null)
  const [pendingMessageId, setPendingMessageId] = useState<string | null>(null)
  const lastExchangeRef = useRef<LastExchange | null>(null)

  const addMessage = useCallback((msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    const newMsg: ChatMessage = { ...msg, id: nextId(), timestamp: Date.now() }
    setMessages(prev => [...prev, newMsg])
    return newMsg.id
  }, [])

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || isThinking) return

    // 修正検出: ユーザーが前回の結果を訂正している場合、フィードバックを保存
    if (isCorrection(text) && lastExchangeRef.current) {
      const last = lastExchangeRef.current
      const correctAction = guessCorrectAction(text, last)
      await window.electronAPI.addFeedback(
        last.userMessage,
        last.aiAction,
        text,
        correctAction
      )
    }

    addMessage({ role: 'user', content: text })
    setIsThinking(true)

    try {
      // 「これ」が含まれていて選択ファイルがあれば、AIに伝えるメッセージに情報を付加
      const { injected } = resolveKore(text, selectedFiles)

      // 「これ何？」「これなに？」等の単純な質問は、AIを呼ばずにローカルで回答
      if (injected && selectedFiles.length > 0 && isKoreQuestion(text)) {
        if (selectedFiles.length === 1) {
          const sf = selectedFiles[0]
          const fileType = sf.isDirectory ? 'フォルダ' : 'ファイル'
          const sizeInfo = sf.isDirectory ? '' : `（サイズ: ${formatFileSize(sf.size)}）`
          let desc = `「${sf.name}」は${fileType}ですよ。${sizeInfo}`
          if (sf.isDirectory) {
            desc += '\n中身を見てみますか？'
            const msgId = addMessage({ role: 'confirm', content: desc, commands: [{ action: 'list' as const, path: sf.path }] })
            setPendingCommands([{ action: 'list' as const, path: sf.path }])
            setPendingMessageId(msgId)
          } else {
            desc += '\n開いてみますか？'
            const msgId = addMessage({ role: 'confirm', content: desc, commands: [{ action: 'open' as const, path: sf.path }] })
            setPendingCommands([{ action: 'open' as const, path: sf.path }])
            setPendingMessageId(msgId)
          }
        } else {
          const names = selectedFiles.map(f => `${f.isDirectory ? '📁' : '📄'} ${f.name}`).join('\n')
          addMessage({ role: 'assistant', content: `${selectedFiles.length}件選択されていますよ。\n${names}\nこれらをどうしますか？` })
        }
        setIsThinking(false)
        return
      }

      let aiMessage = text
      if (injected && selectedFiles.length > 0) {
        const fileList = selectedFiles.map(f => {
          const t = f.isDirectory ? 'フォルダ' : 'ファイル'
          return `${t}: ${f.name}（パス: ${f.path}）`
        }).join('\n')
        aiMessage = `【選択中（${selectedFiles.length}件）:\n${fileList}】\n${text}`
      }

      const response: GeminiResponse = await window.electronAPI.askGemini(aiMessage, currentDir, files)
      console.log('[AI Response]', JSON.stringify(response, null, 2))

      // 今回のやり取りを記録
      const actionSummary = response.commands.length > 0
        ? response.commands.map(c => `${c.action}コマンド`).join(', ')
        : '質問/説明のみ'
      lastExchangeRef.current = {
        userMessage: text,
        aiAction: actionSummary,
        commands: response.commands
      }

      // 破壊的操作は LLM の判定に関わらず必ず確認を求める
      // AIの返答が質問形（〜ますか？〜しょうか？等）の場合もコマンドを即実行しない
      const DANGEROUS_ACTIONS = ['move', 'delete', 'rename', 'create_folder']
      const QUESTION_PATTERNS = /(?:ますか|ましょうか|しょうか|でしょうか|しますか|ですか|かね)\s*[？?。]?\s*$/
      const hasDangerousCmd = response.commands.some(c => DANGEROUS_ACTIONS.includes(c.action))
      const isAiAsking = QUESTION_PATTERNS.test(response.message.trim())
      const needsConfirm = response.requires_confirmation || hasDangerousCmd || isAiAsking

      if (needsConfirm && response.commands.length > 0) {
        const msgId = addMessage({
          role: 'confirm',
          content: response.message,
          commands: response.commands
        })
        setPendingCommands(response.commands)
        setPendingMessageId(msgId)
      } else if (response.commands.length > 0) {
        addMessage({ role: 'assistant', content: response.message })
        await executeCommands(response.commands)
      } else {
        addMessage({ role: 'assistant', content: response.message })
      }
    } catch (err) {
      addMessage({
        role: 'assistant',
        content: `すみません、エラーが発生しました: ${err instanceof Error ? err.message : '不明なエラー'}`
      })
    } finally {
      setIsThinking(false)
    }
  }, [currentDir, files, isThinking, addMessage])

  const executeCommands = useCallback(async (commands: FileCommand[]) => {
    let skipRefresh = false
    for (const cmd of commands) {
      console.log('[CMD] Executing:', JSON.stringify(cmd))
      try {
        switch (cmd.action) {
          case 'list':
            if (cmd.path) {
              let targetPath = cmd.path
              console.log('[CMD] list - original path:', cmd.path)
              console.log('[CMD] list - currentDir:', currentDir)
              console.log('[CMD] list - files:', files.map(f => f.name).join(', '))

              // 相対パス（フォルダ名だけ）の場合、現在のディレクトリと結合
              const isAbsolute = targetPath.startsWith('/') || /^[A-Za-z]:[\\\/]/.test(targetPath)
              if (!isAbsolute) {
                const sep = currentDir.includes('\\') ? '\\' : '/'
                targetPath = currentDir + sep + targetPath
              }
              // 現在のファイル一覧からフォルダ名で一致するものを探す（パスの確実性向上）
              const folderName = cmd.path.replace(/[\\/]$/, '').split(/[\\/]/).pop() || ''
              const matchingFolder = files.find(
                f => f.isDirectory && f.name.toLowerCase() === folderName.toLowerCase()
              )
              if (matchingFolder) {
                targetPath = matchingFolder.path
              } else {
                // 現在の一覧にない場合、よくあるフォルダ名を日本語→英語でマッピング
                const KNOWN_FOLDERS: Record<string, string> = {
                  'ダウンロード': 'Downloads', 'デスクトップ': 'Desktop',
                  'ドキュメント': 'Documents', 'ピクチャ': 'Pictures',
                  'ミュージック': 'Music', 'ビデオ': 'Videos',
                  'downloads': 'Downloads', 'desktop': 'Desktop',
                  'documents': 'Documents', 'pictures': 'Pictures',
                }
                const mapped = KNOWN_FOLDERS[folderName] || KNOWN_FOLDERS[folderName.toLowerCase()]
                if (mapped) {
                  const homeDir = await window.electronAPI.getHomeDir()
                  const sep = homeDir.includes('\\') ? '\\' : '/'
                  targetPath = homeDir + sep + mapped
                  console.log('[CMD] list - mapped to known folder:', targetPath)
                } else {
                  // それでも見つからなければ、ホームディレクトリから検索
                  console.log('[CMD] list - searching for folder:', folderName)
                  const homeDir = await window.electronAPI.getHomeDir()
                  const results = await window.electronAPI.fileSearch(homeDir, folderName)
                  const foundFolder = results.find(r => r.isDirectory)
                  if (foundFolder) {
                    targetPath = foundFolder.path
                    console.log('[CMD] list - found via search:', targetPath)
                  }
                }
              }
              console.log('[CMD] list - final targetPath:', targetPath)
              navigateTo(targetPath)
              skipRefresh = true
            }
            break
          case 'create_folder':
            if (cmd.path) await window.electronAPI.fileCreateFolder(cmd.path)
            break
          case 'rename':
            if (cmd.from && cmd.to) await window.electronAPI.fileRename(cmd.from, cmd.to)
            break
          case 'move':
            if (cmd.from && cmd.to) await window.electronAPI.fileMove(cmd.from, cmd.to)
            break
          case 'delete':
            if (cmd.path) await window.electronAPI.fileDelete(cmd.path)
            break
          case 'open':
            if (cmd.path) await window.electronAPI.fileOpen(cmd.path)
            break
          case 'search':
            if (cmd.query) {
              const searchDir = cmd.path || currentDir
              const results = await window.electronAPI.fileSearch(searchDir, cmd.query)
              if (results.length === 0) {
                addMessage({ role: 'assistant', content: `「${cmd.query}」は見つかりませんでした。` })
              } else {
                showSearchResults(results, cmd.query)
                addMessage({
                  role: 'assistant',
                  content: `「${cmd.query}」で${results.length}件見つかりました。右側に表示しています。`
                })
              }
              skipRefresh = true
            }
            break
          case 'view':
            if (cmd.viewMode) {
              setViewMode(cmd.viewMode)
              skipRefresh = true
            }
            break
          case 'sort':
            if (cmd.sortMode) {
              setSortMode(cmd.sortMode)
              skipRefresh = true
            }
            break
        }
      } catch (err) {
        addMessage({
          role: 'assistant',
          content: `操作に失敗しました: ${err instanceof Error ? err.message : '不明なエラー'}`
        })
        return
      }
    }
    // list/searchは既にファイルパネルを更新するのでrefresh不要
    if (!skipRefresh) {
      onCommandsExecuted()
    }
  }, [addMessage, onCommandsExecuted, navigateTo, showSearchResults, currentDir])

  const confirmAction = useCallback(async (confirmed: boolean) => {
    if (!pendingCommands) return

    if (confirmed) {
      addMessage({ role: 'assistant', content: '了解しました。実行しますね。' })
      await executeCommands(pendingCommands)
      addMessage({ role: 'assistant', content: '完了しました！' })
    } else {
      addMessage({ role: 'assistant', content: 'わかりました。やめておきますね。' })
      // 「いいえ」を押した場合もフィードバックとして記録
      if (lastExchangeRef.current) {
        const last = lastExchangeRef.current
        await window.electronAPI.addFeedback(
          last.userMessage,
          last.aiAction,
          'ユーザーが操作を拒否しました',
          'unknown'
        )
      }
    }

    setPendingCommands(null)
    setPendingMessageId(null)
  }, [pendingCommands, addMessage, executeCommands])

  const undoLastAction = useCallback(async () => {
    // まずファイル操作の履歴を確認
    const { canUndo } = await window.electronAPI.fileCanUndo()
    if (canUndo) {
      const result = await window.electronAPI.fileUndo()
      addMessage({ role: 'assistant', content: result })
      onCommandsExecuted()
      return
    }
    // ファイル操作がなければフォルダ移動を戻す
    const wentBack = goBack()
    if (wentBack) {
      addMessage({ role: 'assistant', content: '前のフォルダに戻りました。' })
    } else {
      addMessage({ role: 'assistant', content: '戻せる操作がありません。' })
    }
  }, [addMessage, onCommandsExecuted, goBack])

  return {
    messages,
    isThinking,
    pendingMessageId,
    sendMessage,
    confirmAction,
    undoLastAction
  }
}

// 修正文から正しいアクションを推測
function guessCorrectAction(correction: string, last: LastExchange): string {
  if (correction.includes('移動') && correction.includes('フォルダ')) return 'list'
  if (correction.includes('開') || correction.includes('見')) return 'list'
  if (correction.includes('消') || correction.includes('捨て') || correction.includes('ゴミ箱')) return 'delete'
  if (correction.includes('名前')) return 'rename'
  if (correction.includes('作')) return 'create_folder'

  // 前回listだったのに修正された → 多分moveが正解
  if (last.commands.some(c => c.action === 'list')) return 'move'
  // 前回moveだったのに修正された → 多分listが正解
  if (last.commands.some(c => c.action === 'move')) return 'list'

  return 'unknown'
}
