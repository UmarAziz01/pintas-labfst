import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Pembungkus Web Speech API (SpeechRecognition + speechSynthesis).
 *
 * Seluruh proses pengenalan suara dan sintesis suara berjalan sepenuhnya di
 * browser pengguna — tidak ada request ke server.
 */

export type VoiceStatus =
  | "idle"
  | "starting"
  | "listening"
  | "denied"
  | "unsupported"
  | "error"

interface SpeechRecognitionAlternativeLike {
  transcript: string
  confidence: number
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
  length: number
}

interface SpeechRecognitionResultListLike {
  length: number
  [index: number]: SpeechRecognitionResultLike
}

interface SpeechRecognitionEventLike {
  results: SpeechRecognitionResultListLike
  resultIndex: number
}

interface SpeechRecognitionErrorEventLike {
  error: string
  message: string
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onstart: (() => void) | null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null
  const scope = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

/** Petunjuk nama voice yang umumnya dipakai untuk suara perempuan. */
const FEMALE_VOICE_HINTS = [
  "female",
  "woman",
  "wanita",
  "perempuan",
  "damayanti",
  "gadisni",
  "siti",
  "kartika",
  "dewi",
  "aria",
  "zira",
  "samantha",
  "victoria",
  "susan",
]

/**
 * Memecah teks panjang menjadi potongan pendek per kalimat agar seluruh
 * jawaban tetap dibacakan tanpa terpotong.
 */
function chunkText(text: string, maxLength = 180): string[] {
  const parts = text
    .split(/(?<=[.;!])\s+/)
    .flatMap((part) => (part.length > maxLength ? part.split(/(?<=,)\s+/) : [part]))

  const chunks: string[] = []
  let current = ""

  for (const part of parts) {
    const candidate = current ? `${current} ${part}` : part
    if (candidate.length > maxLength && current) {
      chunks.push(current.trim())
      current = part
    } else {
      current = candidate
    }
  }
  if (current.trim()) chunks.push(current.trim())

  return chunks.length > 0 ? chunks : [text]
}

/**
 * Memilih voice perempuan seasap mungkin: utamakan bahasa Indonesia, lalu
 * bahasa Inggris, dan terakhir voice bawaan browser.
 */
function pickPreferredVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  if (voices.length === 0) return undefined

  const femaleScore = (voice: SpeechSynthesisVoice) => {
    const name = voice.name.toLowerCase()
    return FEMALE_VOICE_HINTS.reduce((score, hint) => (name.includes(hint) ? score + 1 : score), 0)
  }

  const idVoices = voices.filter((voice) => voice.lang?.toLowerCase().startsWith("id"))
  const idFemale = idVoices.filter((voice) => femaleScore(voice) > 0)
  if (idFemale.length > 0) return idFemale[0]
  if (idVoices.length > 0) return idVoices[0]

  const enVoices = voices.filter((voice) => voice.lang?.toLowerCase().startsWith("en"))
  const enFemale = enVoices.filter((voice) => femaleScore(voice) > 0)
  if (enFemale.length > 0) return enFemale[0]
  if (enVoices.length > 0) return enVoices[0]

  const anyFemale = voices.filter((voice) => femaleScore(voice) > 0)
  if (anyFemale.length > 0) return anyFemale[0]

  return voices.find((voice) => voice.default) ?? voices[0]
}

export interface UseVoiceAssistantOptions {
  lang?: string
  /** Mulai mendengarkan otomatis saat hook dimuat (butuh izin mikrofon). */
  autoStart?: boolean
  onFinalTranscript?: (transcript: string) => void
  onInterimTranscript?: (transcript: string) => void
  /** Dipanggil saat TTS selesai membacakan seluruh jawabannya. */
  onSpeechEnd?: () => void
}

export interface VoiceAssistant {
  supported: boolean
  /** Browser menyediakan sintesis suara (speechSynthesis). */
  canSpeak: boolean
  status: VoiceStatus
  interimTranscript: string
  finalTranscript: string
  speaking: boolean
  /** Mikrofon dijeda sementara karena TTS sedang berbicara. */
  micPaused: boolean
  muted: boolean
  start: () => void
  stop: () => void
  toggle: () => void
  speak: (text: string) => void
  cancelSpeech: () => void
  toggleMute: () => void
}

/**
 * Mikrofon "siap dengar" (looping) dengan TTS untuk umpan balik.
 */
export function useVoiceAssistant({
  lang = "id-ID",
  autoStart = false,
  onFinalTranscript,
  onInterimTranscript,
  onSpeechEnd,
}: UseVoiceAssistantOptions = {}): VoiceAssistant {
  const [supported] = useState(() => getRecognitionConstructor() !== null)
  const [canSpeak] = useState(
    () => typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined",
  )
  const [status, setStatus] = useState<VoiceStatus>("idle")
  const [interimTranscript, setInterimTranscript] = useState("")
  const [finalTranscript, setFinalTranscript] = useState("")
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMuted] = useState(false)
  const [micPaused, setMicPaused] = useState(false)

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const runningRef = useRef(false)
  const restartTimerRef = useRef<number | null>(null)
  const callbacksRef = useRef({ onFinalTranscript, onInterimTranscript, onSpeechEnd })
  const voicesRef = useRef<SpeechSynthesisVoice[]>([])
  const speakTokenRef = useRef(0)
  const resumeAfterSpeechRef = useRef(false)

  useEffect(() => {
    callbacksRef.current = { onFinalTranscript, onInterimTranscript, onSpeechEnd }
  }, [onFinalTranscript, onInterimTranscript, onSpeechEnd])

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current)
      restartTimerRef.current = null
    }
  }, [])

  const buildRecognition = useCallback(() => {
    const Ctor = getRecognitionConstructor()
    if (!Ctor) return null
    if (recognitionRef.current) return recognitionRef.current

    const recognition = new Ctor()
    recognition.lang = lang
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognition.onstart = () => setStatus("listening")

    recognition.onresult = (event) => {
      let interim = ""
      let final = ""

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const text = result[0]?.transcript ?? ""
        if (result.isFinal) final += text
        else interim += text
      }

      if (interim) {
        setInterimTranscript(interim.trim())
        callbacksRef.current.onInterimTranscript?.(interim.trim())
      }

      if (final) {
        const trimmed = final.trim()
        setInterimTranscript("")
        setFinalTranscript(trimmed)
        callbacksRef.current.onFinalTranscript?.(trimmed)
      }
    }

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        runningRef.current = false
        setStatus("denied")
        return
      }
      if (event.error === "no-speech" || event.error === "aborted") return
      setStatus("error")
    }

    recognition.onend = () => {
      // Loop kembali supaya mikrofon tetap "aktif" selama halaman terbuka.
      if (!runningRef.current) {
        setStatus("idle")
        return
      }
      clearRestartTimer()
      restartTimerRef.current = window.setTimeout(() => {
        try {
          recognition.start()
        } catch {
          setStatus("idle")
        }
      }, 220)
    }

    recognitionRef.current = recognition
    return recognition
  }, [clearRestartTimer, lang])

  const start = useCallback(() => {
    if (!supported) {
      setStatus("unsupported")
      return
    }
    const recognition = buildRecognition()
    if (!recognition) {
      setStatus("unsupported")
      return
    }

    runningRef.current = true
    setStatus("starting")
    try {
      recognition.start()
    } catch {
      // Sudah aktif — aman diabaikan.
      setStatus("listening")
    }
  }, [buildRecognition, supported])

  const stop = useCallback(() => {
    runningRef.current = false
    resumeAfterSpeechRef.current = false
    clearRestartTimer()
    recognitionRef.current?.abort()
    setStatus("idle")
    setInterimTranscript("")
    setMicPaused(false)
  }, [clearRestartTimer])

  const toggle = useCallback(() => {
    if (runningRef.current) stop()
    else start()
  }, [start, stop])

  /** Menyalakan kembali mikrofon setelah ocean TTS selesai. */
  const resumeMic = useCallback(() => {
    if (!resumeAfterSpeechRef.current) return
    resumeAfterSpeechRef.current = false
    const recognition = recognitionRef.current
    if (!recognition) return
    runningRef.current = true
    setStatus("starting")
    try {
      recognition.start()
    } catch {
      setStatus("listening")
    }
  }, [])

  const cancelSpeech = useCallback(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return
    window.speechSynthesis.cancel()
    speakTokenRef.current += 1
    setSpeaking(false)
    setMicPaused(false)
    resumeMic()
  }, [resumeMic])

  const speak = useCallback(
    (text: string) => {
      if (muted || typeof window === "undefined" || !window.speechSynthesis) return
      const clean = text.trim()
      if (!clean) return

      // Mikrofon dijeda selama TTS bicara agar suara assistant tidak ikut
      // tertangkap sebagai perintah pengguna.
      if (runningRef.current) {
        resumeAfterSpeechRef.current = true
        runningRef.current = false
        clearRestartTimer()
        recognitionRef.current?.abort()
        setMicPaused(true)
      }

      window.speechSynthesis.cancel()
      const token = speakTokenRef.current + 1
      speakTokenRef.current = token

      const voices = voicesRef.current.length
        ? voicesRef.current
        : window.speechSynthesis.getVoices()
      const preferred = pickPreferredVoice(voices)

      const finish = () => {
        if (token !== speakTokenRef.current) return
        setSpeaking(false)
        setMicPaused(false)
        resumeMic()
        callbacksRef.current.onSpeechEnd?.()
      }

      // Teks panjang dipecah per kalimat agar tidak terpotong oleh batas
      // durasi utterance browser.
      const chunks = chunkText(clean)
      const speakChunk = (index: number) => {
        if (token !== speakTokenRef.current) return
        const utterance = new SpeechSynthesisUtterance(chunks[index])
        utterance.lang = lang
        utterance.rate = 0.96
        utterance.pitch = 1.05
        if (preferred) utterance.voice = preferred

        utterance.onstart = () => setSpeaking(true)
        utterance.onend = () => {
          if (token !== speakTokenRef.current) return
          if (index + 1 < chunks.length) {
            speakChunk(index + 1)
            return
          }
          finish()
        }
        utterance.onerror = finish

        window.speechSynthesis.speak(utterance)
      }

      speakChunk(0)
    },
    [clearRestartTimer, lang, muted, resumeMic],
  )

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      if (prev) window.speechSynthesis?.cancel()
      return !prev
    })
  }, [])

  // Auto-start dan pembersihan saat unmount.
  useEffect(() => {
    if (autoStart && supported) {
      const timer = window.setTimeout(() => start(), 600)
      return () => {
        window.clearTimeout(timer)
        runningRef.current = false
        clearRestartTimer()
        recognitionRef.current?.abort()
      }
    }
    return () => {
      runningRef.current = false
      clearRestartTimer()
      recognitionRef.current?.abort()
    }
  }, [autoStart, clearRestartTimer, start, supported])

  // Daftar voice dimuat asinkron di sebagian browser (event voiceschanged).
  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return
    const load = () => {
      voicesRef.current = window.speechSynthesis.getVoices()
    }
    load()
    window.speechSynthesis.addEventListener("voiceschanged", load)
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load)
  }, [])

  return {
    supported,
    canSpeak,
    status,
    interimTranscript,
    finalTranscript,
    speaking,
    micPaused,
    muted,
    start,
    stop,
    toggle,
    speak,
    cancelSpeech,
    toggleMute,
  }
}
