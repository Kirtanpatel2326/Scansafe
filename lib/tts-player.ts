export interface SpeechPlaybackController {
  audio: HTMLAudioElement | null
  sessionId: number
}

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='

const audioUrlCache = new Map<string, string>()
const inflightRequests = new Map<string, Promise<string>>()
const MAX_CACHED_CLIPS = 20

/** Strips markdown/control artifacts and caps text length for crisp, fast studio narration. */
export function normalizeSpeechText(rawText: string, maxChars = 650): string {
  const cleaned = rawText
    .replace(/[*_`#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned.length <= maxChars) return cleaned
  const sliced = cleaned.slice(0, maxChars)
  const lastSentenceEnd = Math.max(sliced.lastIndexOf('. '), sliced.lastIndexOf('! '), sliced.lastIndexOf('? '))
  if (lastSentenceEnd > Math.floor(maxChars * 0.55)) {
    return sliced.slice(0, lastSentenceEnd + 1).trim()
  }
  const lastSpace = sliced.lastIndexOf(' ')
  return `${(lastSpace > 0 ? sliced.slice(0, lastSpace) : sliced).trim()}.`
}

function getCacheKey(cleanText: string, lang: string, voice: string): string {
  return `${voice}::${lang}::${cleanText}`
}

async function fetchStudioAudioUrl(cleanText: string, lang: string, voice: string): Promise<string> {
  const key = getCacheKey(cleanText, lang, voice)
  const existing = audioUrlCache.get(key)
  if (existing) return existing

  const inflight = inflightRequests.get(key)
  if (inflight) return inflight

  const requestPromise = (async () => {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanText, lang, voice }),
    })
    if (!res.ok) {
      throw new Error(`TTS request failed (${res.status})`)
    }
    const blob = await res.blob()
    if (blob.size < 100) {
      throw new Error('TTS returned empty audio payload')
    }
    const blobUrl = URL.createObjectURL(blob)

    if (audioUrlCache.size >= MAX_CACHED_CLIPS) {
      const oldestKey = audioUrlCache.keys().next().value
      if (oldestKey) {
        const oldUrl = audioUrlCache.get(oldestKey)
        audioUrlCache.delete(oldestKey)
        if (oldUrl) URL.revokeObjectURL(oldUrl)
      }
    }
    audioUrlCache.set(key, blobUrl)
    return blobUrl
  })().finally(() => {
    inflightRequests.delete(key)
  })

  inflightRequests.set(key, requestPromise)
  return requestPromise
}

/** Warms the studio voice audio cache in the background so Listen starts instantly on click. */
export function prefetchSpeechAudio(text: string, lang = 'en', voice = 'Aoede'): void {
  if (typeof window === 'undefined') return
  const cleanText = normalizeSpeechText(text)
  if (!cleanText || cleanText.length < 4) return
  void fetchStudioAudioUrl(cleanText, lang, voice).catch(() => {
    // Silent background prefetch failure; click handler still retries/falls back cleanly
  })
}

/** Creates a fresh controller for managing studio TTS and fallback speech playback. */
export function createSpeechController(): SpeechPlaybackController {
  return { audio: null, sessionId: 0 }
}

/** Stops any active /api/tts audio stream or browser speechSynthesis utterance cleanly. */
export function stopSpeechPlayback(controller: SpeechPlaybackController): void {
  controller.sessionId += 1
  if (controller.audio) {
    const activeAudio = controller.audio
    controller.audio = null
    activeAudio.onended = null
    activeAudio.onerror = null
    try {
      activeAudio.pause()
      activeAudio.removeAttribute('src')
    } catch {
      // Ignore cleanup errors on detached audio elements
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
}

export interface StartSpeechOptions {
  controller: SpeechPlaybackController
  text: string
  lang?: string
  voice?: string
  onLoadingChange?: (loading: boolean) => void
  onEnd?: () => void
  onError?: () => void
}

/**
 * Plays spoken briefing audio using ScanSafe's /api/tts studio voice (Gemini Aoede),
 * unlocking HTMLAudio inside the click gesture for Safari/iOS while fetching if uncached,
 * and falling back to browser speechSynthesis only if studio synthesis fails.
 */
export function startSpeechPlayback({
  controller,
  text,
  lang = 'en',
  voice = 'Aoede',
  onLoadingChange,
  onEnd,
  onError,
}: StartSpeechOptions): void {
  stopSpeechPlayback(controller)
  const activeSession = controller.sessionId
  const cleanText = normalizeSpeechText(text)

  if (!cleanText) {
    onLoadingChange?.(false)
    onEnd?.()
    return
  }

  let fallbackTriggered = false
  const fallbackToBrowserSpeech = () => {
    if (fallbackTriggered || controller.sessionId !== activeSession) return
    fallbackTriggered = true
    onLoadingChange?.(false)

    if (controller.audio) {
      controller.audio.onended = null
      controller.audio.onerror = null
      controller.audio = null
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(cleanText)
      utterance.lang = lang || 'en-US'
      utterance.rate = 1.0
      utterance.onend = () => {
        if (controller.sessionId === activeSession) onEnd?.()
      }
      utterance.onerror = () => {
        if (controller.sessionId === activeSession) {
          onError ? onError() : onEnd?.()
        }
      }
      window.speechSynthesis.speak(utterance)
      return
    }

    onError ? onError() : onEnd?.()
  }

  const key = getCacheKey(cleanText, lang, voice)
  const cachedUrl = audioUrlCache.get(key)

  const audio = new Audio()
  controller.audio = audio

  if (cachedUrl) {
    onLoadingChange?.(false)
    audio.src = cachedUrl
    audio.onended = () => {
      if (controller.sessionId !== activeSession) return
      controller.audio = null
      onEnd?.()
    }
    audio.onerror = () => {
      fallbackToBrowserSpeech()
    }
    void audio.play().catch(() => {
      fallbackToBrowserSpeech()
    })
    return
  }

  // Unlock this HTMLAudioElement synchronously inside the user tap gesture before awaiting fetch
  try {
    audio.src = SILENT_WAV_DATA_URI
    const unlockPromise = audio.play()
    if (unlockPromise && typeof unlockPromise.catch === 'function') {
      unlockPromise.catch(() => {})
    }
  } catch {
    // Ignore silent unlock issues on strict desktop setups
  }

  onLoadingChange?.(true)

  void fetchStudioAudioUrl(cleanText, lang, voice)
    .then((blobUrl) => {
      if (controller.sessionId !== activeSession) return
      onLoadingChange?.(false)
      audio.pause()
      audio.src = blobUrl
      audio.currentTime = 0
      audio.onended = () => {
        if (controller.sessionId !== activeSession) return
        controller.audio = null
        onEnd?.()
      }
      audio.onerror = () => {
        fallbackToBrowserSpeech()
      }
      return audio.play()
    })
    .catch(() => {
      fallbackToBrowserSpeech()
    })
}
