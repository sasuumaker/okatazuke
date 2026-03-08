/**
 * Whisper Worker Process
 * electron-viteのバンドラーを通さず、生のNode.jsで@huggingface/transformersを実行する。
 * メインプロセスからfork()で起動し、IPC経由で通信する。
 */

const { pipeline, env, read_audio } = require('@huggingface/transformers')
const fs = require('fs')

let transcriber = null

async function loadModel(cacheDir) {
  if (transcriber) return

  env.cacheDir = cacheDir
  console.log('[Whisper Worker] Loading whisper-tiny model... (cache:', cacheDir, ')')

  transcriber = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', {
    dtype: 'fp32',
  })

  console.log('[Whisper Worker] Model loaded successfully')
}

/**
 * WAVファイルからFloat32Array PCMデータを抽出（16kHz mono前提）
 */
function readWavAsFloat32(wavPath) {
  const buf = fs.readFileSync(wavPath)

  // WAVヘッダーを解析
  const dataView = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)

  // 'data' チャンクを探す
  let dataOffset = 12
  while (dataOffset < buf.length - 8) {
    const chunkId = String.fromCharCode(buf[dataOffset], buf[dataOffset+1], buf[dataOffset+2], buf[dataOffset+3])
    const chunkSize = dataView.getUint32(dataOffset + 4, true)
    if (chunkId === 'data') {
      dataOffset += 8
      // 16bit PCM → Float32に変換
      const numSamples = chunkSize / 2
      const float32 = new Float32Array(numSamples)
      for (let i = 0; i < numSamples; i++) {
        const sample = dataView.getInt16(dataOffset + i * 2, true)
        float32[i] = sample / 32768.0
      }
      return float32
    }
    dataOffset += 8 + chunkSize
  }

  throw new Error('WAV data chunk not found')
}

process.on('message', async (msg) => {
  try {
    if (msg.type === 'init') {
      await loadModel(msg.cacheDir)
      process.send({ type: 'init', success: true })
    } else if (msg.type === 'transcribe') {
      if (!transcriber) {
        await loadModel(msg.cacheDir)
      }

      // WAVファイルからPCMデータを読み取り、Float32Arrayとして渡す
      const audioData = readWavAsFloat32(msg.wavPath)
      console.log('[Whisper Worker] Audio samples:', audioData.length, '(', (audioData.length / 16000).toFixed(1), 'sec)')

      const result = await transcriber(
        audioData,
        { language: 'japanese', task: 'transcribe' }
      )
      const text = (result.text || '').trim()
      console.log('[Whisper Worker] Result:', text)
      process.send({ type: 'result', id: msg.id, text })
    }
  } catch (err) {
    console.error('[Whisper Worker] Error:', err.message)
    process.send({ type: 'error', id: msg.id, error: err.message })
  }
})

process.send({ type: 'ready' })
