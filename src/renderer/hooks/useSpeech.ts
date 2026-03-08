import { useState, useRef, useCallback } from 'react'

export function useSpeech() {
  const [isRecording, setIsRecording] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Float32Array[]>([])
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null)

  const startRecording = useCallback(async () => {
    try {
      console.log('[Speech] Requesting microphone access...')
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1 }
      })
      console.log('[Speech] Microphone access granted')
      mediaStreamRef.current = stream

      const audioContext = new AudioContext()
      audioContextRef.current = audioContext
      console.log('[Speech] AudioContext sampleRate:', audioContext.sampleRate)

      const source = audioContext.createMediaStreamSource(stream)
      sourceRef.current = source

      // ScriptProcessorNode でPCMデータをキャプチャ
      const processor = audioContext.createScriptProcessor(4096, 1, 1)
      processorRef.current = processor
      chunksRef.current = []

      processor.onaudioprocess = (e) => {
        const data = e.inputBuffer.getChannelData(0)
        chunksRef.current.push(new Float32Array(data))
      }

      source.connect(processor)
      processor.connect(audioContext.destination)
      setIsRecording(true)
      console.log('[Speech] Recording started')
    } catch (err) {
      console.error('[Speech] Failed to start recording:', err)
      throw err
    }
  }, [])

  const stopRecording = useCallback(async (): Promise<string> => {
    setIsRecording(false)

    // 録音を停止
    processorRef.current?.disconnect()
    sourceRef.current?.disconnect()
    const sampleRate = audioContextRef.current?.sampleRate || 48000
    audioContextRef.current?.close()
    mediaStreamRef.current?.getTracks().forEach(t => t.stop())

    // PCMチャンクを結合
    const chunks = chunksRef.current
    const totalLength = chunks.reduce((acc, c) => acc + c.length, 0)

    console.log('[Speech] Total PCM samples:', totalLength, 'sampleRate:', sampleRate)
    if (totalLength === 0) {
      console.log('[Speech] No audio data captured')
      return ''
    }

    const merged = new Float32Array(totalLength)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.length
    }

    // 16kHzにリサンプリング
    const resampled = resample(merged, sampleRate, 16000)

    // WAVに変換
    const wavBuffer = float32ToWav(resampled, 16000)

    console.log('[Speech] WAV buffer size:', wavBuffer.length, 'bytes, resampled samples:', resampled.length)

    // メインプロセスに送信して文字起こし
    setIsTranscribing(true)
    try {
      console.log('[Speech] Sending to main process for transcription...')
      const text = await window.electronAPI.transcribeAudio(wavBuffer)
      console.log('[Speech] Transcription result:', text)
      return text || ''
    } catch (err) {
      console.error('[Speech] Transcription failed:', err)
      return ''
    } finally {
      setIsTranscribing(false)
    }
  }, [])

  return { isRecording, isTranscribing, startRecording, stopRecording }
}

/**
 * 線形補間によるリサンプリング
 */
function resample(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return samples
  const ratio = fromRate / toRate
  const newLength = Math.round(samples.length / ratio)
  const result = new Float32Array(newLength)
  for (let i = 0; i < newLength; i++) {
    const srcIndex = i * ratio
    const low = Math.floor(srcIndex)
    const high = Math.min(low + 1, samples.length - 1)
    const frac = srcIndex - low
    result[i] = samples[low] * (1 - frac) + samples[high] * frac
  }
  return result
}

/**
 * Float32 PCMデータをWAV形式に変換（16bit, mono）
 */
function float32ToWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)

  // RIFF header
  writeString(view, 0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeString(view, 8, 'WAVE')

  // fmt chunk
  writeString(view, 12, 'fmt ')
  view.setUint32(16, 16, true)       // chunk size
  view.setUint16(20, 1, true)        // PCM format
  view.setUint16(22, 1, true)        // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true)        // block align
  view.setUint16(34, 16, true)       // bits per sample

  // data chunk
  writeString(view, 36, 'data')
  view.setUint32(40, samples.length * 2, true)

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true)
  }

  return new Uint8Array(buffer)
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i))
  }
}
