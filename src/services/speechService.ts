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

export interface BilingualQueueItem {
  wordId: string
  enText: string
  zhText?: string
  collocationEn?: string
  collocationZh?: string
  exampleEn?: string
  exampleZh?: string
}

export type BilingualPhase = 'en_word' | 'zh_meaning' | 'en_coll' | 'zh_coll' | 'en_ex' | 'zh_ex'

export interface RichSpeechSegment {
  lang: 'en' | 'zh'
  text: string
  label: string
}

export interface BilingualPlayerCallbacks {
  onItemChange?: (item: BilingualQueueItem, index: number, phase: BilingualPhase) => void
  onStateChange?: (state: 'idle' | 'playing' | 'paused') => void
  onComplete?: () => void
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

  // Bilingual structured group player state
  private biQueue: BilingualQueueItem[] = []
  private biIndex = 0
  private biState: 'idle' | 'playing' | 'paused' = 'idle'
  private biLoop = false
  private biRate = 1.0
  private biRepeat = 1
  private biAccent: 'en-US' | 'en-GB' | 'all' = 'en-US'
  private biVoiceName = ''
  private biIncludeZh = true
  private biCallbacks: BilingualPlayerCallbacks = {}
  private biTimer: ReturnType<typeof setTimeout> | null = null
  private biRunToken = 0

  private activeRecognition: InstanceType<SpeechRecognitionCtor> | null = null
  private richRunToken = 0
  private richTimer: ReturnType<typeof setTimeout> | null = null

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

  private resolveChineseVoice(): SpeechSynthesisVoice | null {
    if (!this.isTtsSupported()) return null
    const voices = window.speechSynthesis.getVoices() || []
    return voices.find((v) => v.lang.toLowerCase().startsWith('zh')) || null
  }

  stop(): void {
    this.continuousActive = false
    this.continuousQueue = []
    this.stopRichSequence()
    this.stopBilingualQueue()
    if (this.isTtsSupported()) {
      window.speechSynthesis.cancel()
    }
  }

  stopRichSequence(): void {
    this.richRunToken++
    if (this.richTimer) {
      clearTimeout(this.richTimer)
      this.richTimer = null
    }
    if (this.isTtsSupported()) {
      window.speechSynthesis.cancel()
    }
  }

  /**
   * Reads a multi-segment EN/ZH sequence (e.g. a word's full content:
   * word -> senses -> collocations -> all 3 examples -> etymology/usage/mnemonic).
   */
  speakRichSequence(
    segments: RichSpeechSegment[],
    options: {
      voiceName?: string
      accent?: 'en-US' | 'en-GB' | 'all'
      rate?: number
      onStep?: (seg: RichSpeechSegment, index: number, total: number) => void
      onEnd?: () => void
    } = {}
  ): void {
    this.stop()
    const cleanSegs = segments.filter((s) => s.text.trim())
    if (!cleanSegs.length || !this.isTtsSupported()) {
      options.onEnd?.()
      return
    }

    const token = ++this.richRunToken
    const rate = Math.max(0.5, Math.min(1.8, options.rate ?? 1.0))
    let idx = 0

    const next = () => {
      if (token !== this.richRunToken) return
      if (idx >= cleanSegs.length) {
        options.onEnd?.()
        return
      }
      const seg = cleanSegs[idx]
      options.onStep?.(seg, idx, cleanSegs.length)
      window.speechSynthesis.cancel()
      try {
        window.speechSynthesis.resume()
      } catch {
        // ignore
      }

      const utter = new SpeechSynthesisUtterance(seg.text)
      if (seg.lang === 'en') {
        const enVoice = this.resolveVoice(options.voiceName, options.accent)
        if (enVoice) {
          utter.voice = enVoice
          utter.lang = enVoice.lang
        } else {
          utter.lang = options.accent && options.accent !== 'all' ? options.accent : 'en-US'
        }
        utter.rate = rate
      } else {
        const zhVoice = this.resolveChineseVoice()
        if (zhVoice) utter.voice = zhVoice
        utter.lang = 'zh-CN'
        utter.rate = Math.min(1.35, rate)
      }

      utter.onend = () => {
        if (token !== this.richRunToken) return
        idx++
        this.richTimer = setTimeout(next, 240)
      }
      utter.onerror = () => {
        if (token !== this.richRunToken) return
        idx++
        this.richTimer = setTimeout(next, 180)
      }
      window.speechSynthesis.speak(utter)
    }

    this.richTimer = setTimeout(next, 30)
  }

  speak(text: string, options: SpeechSpeakOptions = {}): void {
    if (!this.isTtsSupported() || !text.trim()) {
      options.onError?.('当前浏览器不支持 Web Speech 语音合成')
      return
    }
    const wasBusy = window.speechSynthesis.speaking || window.speechSynthesis.pending
    window.speechSynthesis.cancel()
    try {
      window.speechSynthesis.resume()
    } catch {
      // ignore resume errors in some browsers
    }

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

    if (wasBusy) {
      setTimeout(speakNext, 25)
    } else {
      speakNext()
    }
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

  /* ===== V2 BILINGUAL ALTERNATING GROUP CONTINUOUS PLAYER ===== */

  startBilingualQueue(
    items: BilingualQueueItem[],
    options: {
      startIndex?: number
      rate?: number
      repeatCount?: number
      loop?: boolean
      includeZh?: boolean
      accent?: 'en-US' | 'en-GB' | 'all'
      voiceName?: string
      callbacks?: BilingualPlayerCallbacks
    } = {}
  ): void {
    this.stopBilingualQueue()
    if (!items.length || !this.isTtsSupported()) return

    this.biQueue = [...items]
    this.biIndex = Math.max(0, Math.min(items.length - 1, options.startIndex ?? 0))
    this.biRate = Math.max(0.5, Math.min(1.8, options.rate ?? 1.0))
    this.biRepeat = Math.max(1, Math.min(5, options.repeatCount ?? 1))
    this.biLoop = Boolean(options.loop)
    this.biIncludeZh = options.includeZh !== false
    this.biAccent = options.accent ?? 'en-US'
    this.biVoiceName = options.voiceName ?? ''
    this.biCallbacks = options.callbacks ?? {}
    this.biState = 'playing'
    this.biCallbacks.onStateChange?.('playing')

    this.playCurrentBiItem(++this.biRunToken)
  }

  updateBilingualSettings(patch: {
    rate?: number
    repeatCount?: number
    loop?: boolean
    includeZh?: boolean
    accent?: 'en-US' | 'en-GB' | 'all'
    voiceName?: string
  }): void {
    if (patch.rate !== undefined) this.biRate = Math.max(0.5, Math.min(1.8, patch.rate))
    if (patch.repeatCount !== undefined) this.biRepeat = Math.max(1, Math.min(5, patch.repeatCount))
    if (patch.loop !== undefined) this.biLoop = patch.loop
    if (patch.includeZh !== undefined) this.biIncludeZh = patch.includeZh
    if (patch.accent !== undefined) this.biAccent = patch.accent
    if (patch.voiceName !== undefined) this.biVoiceName = patch.voiceName
  }

  pauseBilingualQueue(): void {
    if (this.biState !== 'playing') return
    this.biState = 'paused'
    this.biRunToken++
    if (this.biTimer) clearTimeout(this.biTimer)
    if (this.isTtsSupported()) window.speechSynthesis.cancel()
    this.biCallbacks.onStateChange?.('paused')
  }

  resumeBilingualQueue(): void {
    if (this.biState !== 'paused' || !this.biQueue.length) return
    this.biState = 'playing'
    this.biCallbacks.onStateChange?.('playing')
    this.playCurrentBiItem(++this.biRunToken)
  }

  prevBilingualItem(): void {
    if (!this.biQueue.length) return
    this.biIndex = this.biIndex > 0 ? this.biIndex - 1 : this.biQueue.length - 1
    if (this.biState === 'playing' || this.biState === 'paused') {
      this.biState = 'playing'
      this.biCallbacks.onStateChange?.('playing')
      this.playCurrentBiItem(++this.biRunToken)
    }
  }

  nextBilingualItem(): void {
    if (!this.biQueue.length) return
    this.biIndex = (this.biIndex + 1) % this.biQueue.length
    if (this.biState === 'playing' || this.biState === 'paused') {
      this.biState = 'playing'
      this.biCallbacks.onStateChange?.('playing')
      this.playCurrentBiItem(++this.biRunToken)
    }
  }

  stopBilingualQueue(): void {
    this.biRunToken++
    if (this.biTimer) {
      clearTimeout(this.biTimer)
      this.biTimer = null
    }
    this.biState = 'idle'
    this.biQueue = []
    this.biIndex = 0
    if (this.isTtsSupported()) window.speechSynthesis.cancel()
    this.biCallbacks.onStateChange?.('idle')
  }

  private playCurrentBiItem(token: number): void {
    if (token !== this.biRunToken || this.biState !== 'playing') return
    const item = this.biQueue[this.biIndex]
    if (!item) {
      this.stopBilingualQueue()
      return
    }

    // Build 6-step sequence: 英文单词 -> 中文释义 -> 英文搭配 -> 中文搭配 -> 英文例句 -> 中文翻译
    const steps: Array<{ lang: 'en' | 'zh'; text: string; phase: BilingualPhase; repeat: number }> = [
      { lang: 'en', text: item.enText, phase: 'en_word', repeat: this.biRepeat }
    ]
    if (this.biIncludeZh && item.zhText?.trim()) {
      steps.push({ lang: 'zh', text: item.zhText.trim(), phase: 'zh_meaning', repeat: 1 })
    }
    if (item.collocationEn?.trim()) {
      steps.push({ lang: 'en', text: item.collocationEn.trim(), phase: 'en_coll', repeat: 1 })
      if (this.biIncludeZh && item.collocationZh?.trim()) {
        steps.push({ lang: 'zh', text: item.collocationZh.trim(), phase: 'zh_coll', repeat: 1 })
      }
    }
    if (item.exampleEn?.trim()) {
      steps.push({ lang: 'en', text: item.exampleEn.trim(), phase: 'en_ex', repeat: 1 })
      if (this.biIncludeZh && item.exampleZh?.trim()) {
        steps.push({ lang: 'zh', text: item.exampleZh.trim(), phase: 'zh_ex', repeat: 1 })
      }
    }

    let stepIdx = 0
    let repDone = 0

    const runStep = () => {
      if (token !== this.biRunToken || this.biState !== 'playing') return
      if (stepIdx >= steps.length) {
        advanceQueue()
        return
      }
      const st = steps[stepIdx]
      if (repDone >= st.repeat) {
        stepIdx++
        repDone = 0
        this.biTimer = setTimeout(runStep, 220)
        return
      }
      repDone++
      this.biCallbacks.onItemChange?.(item, this.biIndex, st.phase)
      window.speechSynthesis.cancel()

      const utter = new SpeechSynthesisUtterance(st.text)
      if (st.lang === 'en') {
        const enVoice = this.resolveVoice(this.biVoiceName, this.biAccent)
        if (enVoice) {
          utter.voice = enVoice
          utter.lang = enVoice.lang
        } else {
          utter.lang = this.biAccent === 'all' ? 'en-US' : this.biAccent
        }
        utter.rate = this.biRate
      } else {
        const zhVoice = this.resolveChineseVoice()
        if (zhVoice) utter.voice = zhVoice
        utter.lang = 'zh-CN'
        utter.rate = Math.min(1.4, this.biRate)
      }

      utter.onend = () => {
        if (token !== this.biRunToken || this.biState !== 'playing') return
        this.biTimer = setTimeout(runStep, 240)
      }
      utter.onerror = () => {
        if (token !== this.biRunToken || this.biState !== 'playing') return
        stepIdx++
        repDone = 0
        this.biTimer = setTimeout(runStep, 180)
      }
      window.speechSynthesis.speak(utter)
    }

    const advanceQueue = () => {
      if (token !== this.biRunToken || this.biState !== 'playing') return
      if (this.biIndex + 1 < this.biQueue.length) {
        this.biIndex++
        this.biTimer = setTimeout(() => this.playCurrentBiItem(token), 520)
      } else if (this.biLoop) {
        this.biIndex = 0
        this.biTimer = setTimeout(() => this.playCurrentBiItem(token), 650)
      } else {
        this.biState = 'idle'
        this.biCallbacks.onStateChange?.('idle')
        this.biCallbacks.onComplete?.()
      }
    }

    runStep()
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
