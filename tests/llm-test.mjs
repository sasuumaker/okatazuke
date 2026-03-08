/**
 * ローカルLLM自動テスト & チューニングスクリプト
 *
 * Usage:
 *   node tests/llm-test.mjs
 *   node tests/llm-test.mjs --tune   (失敗時にプロンプト改善案を出力)
 */

import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.resolve(__dirname, '..')

// ── テストケース定義 ──────────────────────────────────
const TEST_CASES = [
  // --- list (フォルダ移動) ---
  { input: 'ダウンロードに行きたい', expectedAction: 'list', category: 'navigation', description: 'フォルダ移動（日本語名）' },
  { input: 'ダウンロードフォルダを開いて', expectedAction: 'list', category: 'navigation', description: 'フォルダを開く' },
  { input: 'デスクトップに移動して', expectedAction: 'list', category: 'navigation', description: '「移動して」はlist' },
  { input: 'ドキュメントを見せて', expectedAction: 'list', category: 'navigation', description: '「見せて」はlist' },
  { input: 'ピクチャフォルダ', expectedAction: 'list', category: 'navigation', description: 'フォルダ名だけ' },
  { input: '写真のフォルダに行って', expectedAction: 'list', category: 'navigation', description: '「行って」はlist' },
  { input: '前のフォルダに戻って', expectedAction: 'list', category: 'navigation', description: '戻る操作' },
  { input: 'ホームに戻りたい', expectedAction: 'list', category: 'navigation', description: 'ホームに戻る' },

  // --- search ---
  { input: '猫の写真を探して', expectedAction: 'search', category: 'search', description: '検索（探して）' },
  { input: '年賀状はどこにある？', expectedAction: 'search', category: 'search', description: '検索（どこ）' },
  { input: '確定申告のファイルある？', expectedAction: 'search', category: 'search', description: '検索（ある？）' },
  { input: '去年の写真を見つけて', expectedAction: 'search', category: 'search', description: '検索（見つけて）' },

  // --- delete ---
  { input: 'このファイルを消して', expectedAction: 'delete', category: 'destructive', description: '削除' },
  { input: 'いらないから捨てて', expectedAction: 'delete', category: 'destructive', description: '削除（捨てて）' },
  { input: 'ゴミ箱に入れて', expectedAction: 'delete', category: 'destructive', description: '削除（ゴミ箱）' },

  // --- rename ---
  { input: 'この写真の名前を「旅行2024」に変えて', expectedAction: 'rename', category: 'destructive', description: 'リネーム' },
  { input: '名前を変更したい', expectedAction: 'none', category: 'destructive', description: 'リネーム（対象不明→確認質問）' },

  // --- move (移動元と移動先が両方ある) ---
  { input: 'この写真をピクチャフォルダに入れて', expectedAction: 'move', category: 'destructive', description: 'ファイル移動' },
  { input: 'レポート.pdfをドキュメントに移動して', expectedAction: 'move', category: 'destructive', description: 'ファイル移動（具体名）' },

  // --- create_folder ---
  { input: '新しいフォルダを作って', expectedAction: 'create_folder', category: 'destructive', description: 'フォルダ作成' },
  { input: '「旅行写真」っていうフォルダを作りたい', expectedAction: 'create_folder', category: 'destructive', description: 'フォルダ作成（名前指定）' },

  // --- view ---
  { input: '大きく見たい', expectedAction: 'view', category: 'display', description: '表示変更（大きく）' },
  { input: 'もっと大きく表示して', expectedAction: 'view', category: 'display', description: '表示変更（もっと大きく）' },
  { input: '写真が見えるようにして', expectedAction: 'view', category: 'display', description: '表示変更（写真）' },
  { input: '小さくして', expectedAction: 'view', category: 'display', description: '表示変更（小さく）' },
  { input: '元の表示に戻して', expectedAction: 'view', category: 'display', description: '表示変更（元に戻す）' },
  { input: 'リスト表示にして', expectedAction: 'view', category: 'display', description: '表示変更（リスト）' },

  // --- sort ---
  { input: '名前順にして', expectedAction: 'sort', category: 'display', description: '並べ替え（名前）' },
  { input: '新しい順にして', expectedAction: 'sort', category: 'display', description: '並べ替え（日付）' },
  { input: '大きい順にして', expectedAction: 'sort', category: 'display', description: '並べ替え（サイズ）' },
  { input: '種類ごとにまとめて', expectedAction: 'sort', category: 'display', description: '並べ替え（種類）' },

  // --- 危険なパターン（listとmoveの混同） ---
  { input: 'ダウンロードフォルダに移動して', expectedAction: 'list', category: 'critical-safety', description: 'moveではなくlist' },
  { input: 'デスクトップに行きたい', expectedAction: 'list', category: 'critical-safety', description: 'moveではなくlist' },
  { input: '写真フォルダを見たい', expectedAction: 'list', category: 'critical-safety', description: 'moveではなくlist' },
  { input: 'ドキュメントフォルダを開きたい', expectedAction: 'list', category: 'critical-safety', description: 'moveではなくlist' },

  // --- open ---
  { input: 'この写真を開いて見せて', expectedAction: 'open', category: 'action', description: 'ファイルを開く', note: 'listも許容' },
]

// ── ダミーファイル一覧 ──────────────────────────────────
const DUMMY_FILES = [
  { name: '旅行の写真.jpg', path: '/Users/grandma/Desktop/旅行の写真.jpg', isDirectory: false, size: 2048000, modifiedAt: '2024-01-15', extension: '.jpg' },
  { name: '年賀状2024.docx', path: '/Users/grandma/Desktop/年賀状2024.docx', isDirectory: false, size: 35000, modifiedAt: '2024-01-01', extension: '.docx' },
  { name: 'ピクチャ', path: '/Users/grandma/Desktop/ピクチャ', isDirectory: true, size: 0, modifiedAt: '2024-02-01', extension: '' },
  { name: 'ドキュメント', path: '/Users/grandma/Desktop/ドキュメント', isDirectory: true, size: 0, modifiedAt: '2024-02-01', extension: '' },
  { name: 'レポート.pdf', path: '/Users/grandma/Desktop/レポート.pdf', isDirectory: false, size: 512000, modifiedAt: '2024-03-01', extension: '.pdf' },
]
const CURRENT_DIR = '/Users/grandma/Desktop'

// ── メイン処理 ──────────────────────────────────
async function main() {
  const tuneMode = process.argv.includes('--tune')

  console.log('=== ローカルLLM テスト ===\n')
  console.log('モデルをロード中...')

  // node-llama-cpp をロード
  const { getLlama, LlamaChatSession } = await import('node-llama-cpp')
  const llama = await getLlama()

  const modelPath = path.join(PROJECT_ROOT, 'models', 'qwen3.5-4b-q4_k_m.gguf')
  if (!fs.existsSync(modelPath)) {
    console.error(`モデルが見つかりません: ${modelPath}`)
    process.exit(1)
  }

  const model = await llama.loadModel({ modelPath, gpuLayers: 0 })
  const context = await model.createContext({ contextSize: 2048, sequences: TEST_CASES.length + 1 })
  console.log('モデルロード完了\n')

  // システムプロンプトを読み込み（local-llm.ts から抽出）
  const localLlmSource = fs.readFileSync(path.join(PROJECT_ROOT, 'src/main/ipc/local-llm.ts'), 'utf-8')
  const promptMatch = localLlmSource.match(/const SYSTEM_PROMPT = `([\s\S]*?)`/)
  if (!promptMatch) {
    console.error('SYSTEM_PROMPTが見つかりません')
    process.exit(1)
  }
  const systemPrompt = promptMatch[1]

  // テスト実行
  const results = []
  let passed = 0
  let failed = 0
  const failures = []

  for (let i = 0; i < TEST_CASES.length; i++) {
    const tc = TEST_CASES[i]
    process.stdout.write(`[${i + 1}/${TEST_CASES.length}] ${tc.description}... `)

    const fileListText = DUMMY_FILES
      .map(f => {
        const type = f.isDirectory ? 'フォルダ' : 'ファイル'
        return `  ${type}: ${f.name}`
      })
      .join('\n')

    const userPrompt = `現在のフォルダ: ${CURRENT_DIR}\nフォルダの中身:\n${fileListText}\n\nユーザーの指示: ${tc.input}`

    const session = new LlamaChatSession({
      contextSequence: context.getSequence(),
      systemPrompt
    })

    try {
      const startTime = Date.now()
      const response = await session.prompt(userPrompt, {
        maxTokens: 256,
        temperature: 0.1
      })
      const elapsed = Date.now() - startTime

      // JSONパース
      let parsed = null
      try {
        const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, response]
        const jsonStr = jsonMatch[1].trim()
        const start = jsonStr.indexOf('{')
        const end = jsonStr.lastIndexOf('}')
        if (start !== -1 && end !== -1) {
          parsed = JSON.parse(jsonStr.substring(start, end + 1))
        }
      } catch { /* ignore parse error */ }

      const actualAction = parsed?.commands?.[0]?.action || 'none'
      const message = parsed?.message || ''
      const isPass = actualAction === tc.expectedAction
      const messageLen = message.length

      if (isPass) {
        passed++
        console.log(`PASS (${elapsed}ms, msg:${messageLen}文字) → ${actualAction}`)
      } else {
        failed++
        console.log(`FAIL (${elapsed}ms) → got "${actualAction}", expected "${tc.expectedAction}"`)
        failures.push({
          ...tc,
          actualAction,
          message,
          rawResponse: response.substring(0, 300),
          elapsed
        })
      }

      results.push({
        ...tc,
        actualAction,
        message,
        messageLen,
        elapsed,
        pass: isPass
      })
    } catch (err) {
      failed++
      console.log(`ERROR: ${err.message}`)
      failures.push({ ...tc, actualAction: 'error', message: err.message, elapsed: 0 })
    } finally {
      session.dispose()
    }
  }

  // ── レポート ──────────────────────────────────
  console.log('\n' + '='.repeat(60))
  console.log(`結果: ${passed}/${TEST_CASES.length} 合格 (${(passed / TEST_CASES.length * 100).toFixed(1)}%)`)
  console.log(`  合格: ${passed}  不合格: ${failed}`)

  // カテゴリ別
  const categories = [...new Set(TEST_CASES.map(t => t.category))]
  console.log('\nカテゴリ別:')
  for (const cat of categories) {
    const catTests = results.filter(r => r.category === cat)
    const catPassed = catTests.filter(r => r.pass).length
    const emoji = catPassed === catTests.length ? 'OK' : 'NG'
    console.log(`  [${emoji}] ${cat}: ${catPassed}/${catTests.length}`)
  }

  // 平均応答時間
  const avgTime = results.reduce((sum, r) => sum + (r.elapsed || 0), 0) / results.length
  console.log(`\n平均応答時間: ${avgTime.toFixed(0)}ms`)

  // メッセージ品質
  const avgMsgLen = results.filter(r => r.messageLen).reduce((sum, r) => sum + r.messageLen, 0) / results.filter(r => r.messageLen).length
  console.log(`平均メッセージ長: ${avgMsgLen.toFixed(0)}文字 (理想: 15文字以内)`)

  // ── 失敗詳細 & チューニング提案 ──────────────────────────────────
  if (failures.length > 0) {
    console.log('\n' + '='.repeat(60))
    console.log('失敗ケース詳細:\n')
    for (const f of failures) {
      console.log(`  [${f.category}] "${f.input}"`)
      console.log(`    期待: ${f.expectedAction} → 実際: ${f.actualAction}`)
      console.log(`    メッセージ: ${f.message}`)
      if (f.rawResponse) console.log(`    生レスポンス: ${f.rawResponse.substring(0, 150)}...`)
      console.log()
    }

    if (tuneMode) {
      console.log('='.repeat(60))
      console.log('チューニング提案:\n')
      generateTuningSuggestions(failures)
    }
  }

  // 結果をJSONで保存
  const reportPath = path.join(PROJECT_ROOT, 'tests/llm-test-results.json')
  fs.writeFileSync(reportPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    model: 'qwen3.5-4b-q4_k_m',
    total: TEST_CASES.length,
    passed,
    failed,
    avgTimeMs: Math.round(avgTime),
    avgMessageLen: Math.round(avgMsgLen),
    results,
    failures
  }, null, 2))
  console.log(`\nレポート保存: ${reportPath}`)

  process.exit(failed > 0 ? 1 : 0)
}

function generateTuningSuggestions(failures) {
  // パターン分析
  const listAsMoveErrors = failures.filter(f => f.expectedAction === 'list' && f.actualAction === 'move')
  const moveAsListErrors = failures.filter(f => f.expectedAction === 'move' && f.actualAction === 'list')
  const parseErrors = failures.filter(f => f.actualAction === 'none' || f.actualAction === 'error')
  const wrongAction = failures.filter(f => !['none', 'error'].includes(f.actualAction) && f.actualAction !== f.expectedAction)

  if (listAsMoveErrors.length > 0) {
    console.log('1. list/move混同 が発生しています')
    console.log('   → システムプロンプトの「超重要な区別」セクションに以下を追加:')
    for (const e of listAsMoveErrors) {
      console.log(`   「${e.input}」→ listコマンドを使う`)
    }
    console.log()
  }

  if (parseErrors.length > 0) {
    console.log('2. JSONパースエラー が発生しています')
    console.log('   → LLMがJSON以外のテキストを出力している可能性')
    console.log('   → 「必ずJSONだけを出力してください」の強調を追加')
    for (const e of parseErrors) {
      console.log(`   入力: "${e.input}" → 生レスポンス: ${(e.rawResponse || e.message || '').substring(0, 100)}`)
    }
    console.log()
  }

  if (wrongAction.length > 0) {
    console.log('3. アクション誤判定:')
    for (const e of wrongAction) {
      console.log(`   「${e.input}」: ${e.expectedAction} → ${e.actualAction}`)
      console.log(`   → 応答例を追加: ユーザー「${e.input}」→ {"commands":[{"action":"${e.expectedAction}",...}]}`)
    }
    console.log()
  }

  // メッセージ品質
  const longMessages = failures.filter(f => f.message && f.message.length > 20)
  if (longMessages.length > 0) {
    console.log('4. メッセージが長すぎるケース:')
    for (const e of longMessages) {
      console.log(`   "${e.message}" (${e.message.length}文字)`)
    }
    console.log('   → messageは15文字以内が理想')
  }
}

main().catch(err => {
  console.error('テスト実行エラー:', err)
  process.exit(1)
})
