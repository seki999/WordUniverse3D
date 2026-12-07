import { evaluateTranscriptMatch } from '@/utils/linguistics'

export interface VoiceOption {
  name: string
  lang: string
  localService: boolean
  accentTag: 'UK' | 'US' | 'Other EN'
}

export interface SpeechSpeakOptions {
  voiceName?: string
  accent?: 'en-US' | 'en-GB' | 'all'
  rate?: number
  repeatCount?: number
  onEnd?: () => void
  onError?: (err: string) => void
}

export interface RecognitionResultPayload {
  transcript: string
  confidence: number
  matchScore: number
  exactMatch: boolean
  matchedToken: string
  disclaimer: string
}

type SpeechRecognitionCtor = new () => {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous: boolean
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>> }) => void) | null
  onerror: ((ev: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

class SpeechService {
  private continuousQueue: string[] = []
  private continuousActive = false
  private continuousIndex = 0
  private activeRecognition: InstanceType<SpeechRecognitionCtor> | null = null

  isTtsSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window
  }

  isRecognitionSupported(): boolean {
    if (typeof window === 'undefined') return false
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor
      webkitSpeechRecognition?: SpeechRecognitionCtor
    }
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition)
  }

  getEnglishVoices(): VoiceOption[] {
    if (!this.isTtsSupported()) return []
    const voices = window.speechSynthesis.getVoices() || []
    return voices
      .filter((v) => v.lang.toLowerCase().startsWith('en'))
      .map((v) => {
        const l = v.lang.toLowerCase()
        const accentTag: VoiceOption['accentTag'] = l.includes('gb')
          ? 'UK'
          : l.includes('us')
            ? 'US'
            : 'Other EN'
        return {
          name: v.name,
          lang: v.lang,
          localService: v.localService,
          accentTag
        }
      })
  }

  private resolveVoice(voiceName?: string, accent: 'en-US' | 'en-GB' | 'all' = 'en-US'): SpeechSynthesisVoice | null {
    if (!this.isTtsSupported()) return null
    const voices = window.speechSynthesis.getVoices() || []
    if (voiceName) {
      const exact = voices.find((v) => v.name === voiceName)
      if (exact) return exact
    }
    if (accent !== 'all') {
      const byAccent = voices.find((v) => v.lang.toLowerCase().startsWith(accent.toLowerCase()))
      if (byAccent) return byAccent
    }
    return voices.find((v) => v.lang.toLowerCase().startsWith('en')) || null
  }

  stop(): void {
    this.continuousActive = false
    this.continuousQueue = []
    if (this.isTtsSupported()) {
      window.speechSynthesis.cancel()
    }
  }

  speak(text: string, options: SpeechSpeakOptions = {}): void {
    if (!this.isTtsSupported() || !text.trim()) {
      options.onError?.('当前浏览器不支持 Web Speech 语音合成')
      return
    }
    window.speechSynthesis.cancel()

    const repeatCount = Math.max(1, Math.min(5, options.repeatCount ?? 1))
    const rate = Math.max(0.5, Math.min(1.8, options.rate ?? 1.0))
    const voice = this.resolveVoice(options.voiceName, options.accent)

    let spoken = 0
    const speakNext = () => {
      if (spoken >= repeatCount) {
        options.onEnd?.()
        return
      }
      spoken++
      const utter = new SpeechSynthesisUtterance(text)
      if (voice) {
        utter.voice = voice
        utter.lang = voice.lang
      } else {
        utter.lang = options.accent && options.accent !== 'all' ? options.accent : 'en-US'
      }
      utter.rate = rate
      utter.onend = () => {
        if (spoken < repeatCount) {
          setTimeout(speakNext, 260)
        } else {
          options.onEnd?.()
        }
      }
      utter.onerror = (ev) => {
        options.onError?.(ev.error || 'speech_error')
      }
      window.speechSynthesis.speak(utter)
    }

    speakNext()
  }

  startContinuousReading(
    items: string[],
    options: SpeechSpeakOptions & { onItemStart?: (text: string, index: number) => void } = {}
  ): void {
    this.stop()
    if (!items.length || !this.isTtsSupported()) return
    this.continuousQueue = items
    this.continuousActive = true
    this.continuousIndex = 0

    const next = () => {
      if (!this.continuousActive || this.continuousIndex >= this.continuousQueue.length) {
        this.continuousActive = false
        options.onEnd?.()
        return
      }
      const idx = this.continuousIndex
      const text = this.continuousQueue[idx]
      options.onItemStart?.(text, idx)
      this.speak(text, {
        ...options,
        onEnd: () => {
          if (!this.continuousActive) return
          this.continuousIndex++
          setTimeout(next, 550)
        }
      })
    }

    next()
  }

  /**
   * Starts browser SpeechRecognition for speaking practice.
   * Returns normalized word transcript match score — explicitly NOT phoneme pronunciation scoring.
   */
  listenAndMatch(
    targetText: string,
    lang: string,
    callbacks: {
      onResult: (payload: RecognitionResultPayload) => void
      onError: (msg: string) => void
      onEnd?: () => void
    }
  ): void {
    this.stopListening()
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor
      webkitSpeechRecognition?: SpeechRecognitionCtor
    }
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!Ctor) {
      callbacks.onError('当前浏览器不支持 Web Speech Recognition 语音识别（推荐使用 Edge / Chrome 桌面版）')
      return
    }

    const rec = new Ctor()
    this.activeRecognition = rec
    rec.lang = lang === 'all' ? 'en-US' : lang
    rec.interimResults = false
    rec.maxAlternatives = 3
    rec.continuous = false

    rec.onresult = (ev) => {
      let best: RecognitionResultPayload | null = null
      const firstResult = ev.results[0]
      for (let i = 0; i < firstResult.length; i++) {
        const alt = firstResult[i]
        const evalRes = evaluateTranscriptMatch(targetText, alt.transcript)
        const payload: RecognitionResultPayload = {
          transcript: alt.transcript,
          confidence: Math.round((alt.confidence || 0) * 100),
          matchScore: evalRes.score,
          exactMatch: evalRes.exactMatch,
          matchedToken: evalRes.matchedToken,
          disclaimer: evalRes.disclaimer
        }
        if (!best || payload.matchScore > best.matchScore) {
          best = payload
        }
      }
      if (best) callbacks.onResult(best)
    }

    rec.onerror = (ev) => {
      callbacks.onError(`语音识别失败: ${ev.error}`)
    }

    rec.onend = () => {
      this.activeRecognition = null
      callbacks.onEnd?.()
    }

    try {
      rec.start()
    } catch (e) {
      callbacks.onError(e instanceof Error ? e.message : '无法启动麦克风语音识别')
    }
  }

  stopListening(): void {
    if (this.activeRecognition) {
      try {
        this.activeRecognition.stop()
      } catch {
        // ignore
      }
      this.activeRecognition = null
    }
  }
}

export const speechService = new SpeechService()
