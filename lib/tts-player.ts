export interface SpeechPlaybackController {
  audio: HTMLAudioElement | null
  sessionId: number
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
      activeAudio.src = ''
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
  onEnd?: () => void
  onError?: () => void
}

/**
 * Plays spoken briefing audio using ScanSafe's /api/tts studio voice (Gemini Aoede)
 * and automatically falls back to browser speechSynthesis only if audio playback fails.
 */
export function startSpeechPlayback({
  controller,
  text,
  lang = 'en',
  voice = 'Aoede',
  onEnd,
  onError,
}: StartSpeechOptions): void {
  stopSpeechPlayback(controller)
  const activeSession = controller.sessionId
  const cleanText = text.trim().slice(0, 1000)

  if (!cleanText) {
    onEnd?.()
    return
  }

  let fallbackTriggered = false
  const fallbackToBrowserSpeech = () => {
    if (fallbackTriggered || controller.sessionId !== activeSession) return
    fallbackTriggered = true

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

  const ttsUrl = `/api/tts?text=${encodeURIComponent(cleanText)}&lang=${encodeURIComponent(lang)}&voice=${encodeURIComponent(voice)}`
  const audio = new Audio(ttsUrl)
  controller.audio = audio

  audio.onended = () => {
    if (controller.sessionId !== activeSession) return
    controller.audio = null
    onEnd?.()
  }
  audio.onerror = () => {
    fallbackToBrowserSpeech()
  }

  try {
    const playPromise = audio.play()
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        fallbackToBrowserSpeech()
      })
    }
  } catch {
    fallbackToBrowserSpeech()
  }
}
