import { Mic, MicOff, Volume2, VolumeX } from "lucide-react"
import type { VoiceStatus } from "../hooks/useVoiceAssistant"

interface VoiceAssistantDockProps {
  supported: boolean
  status: VoiceStatus
  interimTranscript: string
  /** Transkrip terakhir yang terdengar dari pengguna. */
  transcript: string
  /** Teks jawaban assistant. */
  answer: string
  speaking: boolean
  paused: boolean
  muted: boolean
  onToggle: () => void
  onToggleMute: () => void
}

const BARS = [0.55, 0.9, 0.4, 1, 0.65, 0.8, 0.35]

/**
 * Dock mikrofon melayang di bawah tengah halaman: selalu siap mendengar
 * permintaan pengguna tanpa perlu menggulir ke kolom pencarian.
 */
export default function VoiceAssistantDock({
  supported,
  status,
  interimTranscript,
  transcript,
  answer,
  speaking,
  paused,
  muted,
  onToggle,
  onToggleMute,
}: VoiceAssistantDockProps) {
  const isListening = status === "listening" || status === "starting"
  const isDenied = status === "denied" || status === "unsupported"

  const label = !supported
    ? "Browser tidak mendukung perintah suara"
    : status === "denied"
      ? "Izin mikrofon ditolak"
      : status === "starting"
        ? "Mengaktifkan mikrofon..."
        : paused
          ? "Mikrofon dijeda — assistant sedang menjawab"
          : speaking
            ? "Menjawab dengan suara..."
            : isListening
              ? "Mendengarkan — ucapkan layanan yang dicari"
              : "Ketuk mikrofon untuk mencari layanan secara suara"

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 sm:bottom-6">
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        {(transcript || answer) && (
          <div className="w-full max-w-[min(92vw,420px)] rounded-2xl border border-white/20 bg-slate-900/70 px-4 py-3 text-left shadow-lg shadow-black/40 backdrop-blur-xl">
            {transcript && (
              <p className="text-[11px] leading-relaxed text-blue-100/85">
                <span className="font-semibold uppercase tracking-widest text-cyan-200/85">
                  Saya dengar
                </span>
                <span className="ml-1.5 text-white/90">“{transcript}”</span>
              </p>
            )}
            {answer && (
              <p className="mt-1 text-[11px] leading-relaxed text-blue-100/85">
                <span className="font-semibold uppercase tracking-widest text-cyan-200/85">
                  Assistant
                </span>
                <span className="ml-1.5 text-white/90">{answer}</span>
              </p>
            )}
          </div>
        )}

        {interimTranscript && (
          <div className="max-w-[min(92vw,420px)] animate-in fade-in slide-in-from-bottom-2 rounded-2xl border border-white/20 bg-slate-900/70 px-4 py-2 text-center text-xs text-blue-100/90 shadow-lg shadow-black/40 backdrop-blur-xl">
            “{interimTranscript}”
          </div>
        )}

        <div className="flex items-center gap-2 rounded-full border border-white/20 bg-slate-900/70 p-1.5 pl-2 shadow-2xl shadow-black/50 backdrop-blur-2xl">
          <span className="hidden max-w-[220px] truncate text-[11px] text-blue-100/80 sm:block">
            {label}
          </span>

          <button
            type="button"
            onClick={onToggle}
            disabled={!supported || paused}
            aria-label={isListening ? "Hentikan pendengaran" : "Mulai pencarian suara"}
            title={label}
            className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-all duration-300 active:scale-95 disabled:cursor-not-allowed ${
              paused
                ? "border border-amber-200/40 bg-amber-400/15 text-amber-100"
                : isListening
                  ? "bg-gradient-to-br from-cyan-400 to-blue-600 text-white shadow-lg shadow-cyan-500/40"
                  : "border border-white/20 bg-white/10 text-white hover:bg-white/20 disabled:opacity-50"
            }`}
          >
            {isListening && !paused && (
              <>
                <span className="absolute inset-0 animate-lab-pulse-ring rounded-full border border-cyan-300/70" />
                <span className="absolute inset-0 animate-lab-pulse-ring rounded-full border border-cyan-300/50 [animation-delay:-1.5s]" />
              </>
            )}
            {isListening && !paused ? (
              <Mic className="relative h-5 w-5" />
            ) : (
              <MicOff className="relative h-5 w-5" />
            )}
          </button>

          {/* Equalizer saat mikrofon aktif */}
          <div className="flex h-7 items-end gap-[3px] px-1">
            {(isListening && !paused ? BARS : BARS.slice(0, 4)).map((height, index) => (
              <span
                key={index}
                className={`w-[3px] rounded-full transition-all duration-300 ${
                  isListening && !paused
                    ? "animate-lab-voice-bar bg-cyan-300/90"
                    : paused
                      ? "h-[4px] bg-amber-200/60"
                      : "h-[4px] bg-white/25"
                }`}
                style={
                  isListening && !paused
                    ? {
                        height: `${Math.round(height * 100)}%`,
                        animationDelay: `${index * 90}ms`,
                      }
                    : undefined
                }
              />
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? "Aktifkan suara jawaban" : "Matikan suara jawaban"}
            title={muted ? "Suara jawaban mati" : "Suara jawaban aktif"}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all duration-300 active:scale-95 ${
              speaking && !muted ? "ring-2 ring-cyan-300/60" : ""
            } ${
              muted
                ? "border border-white/15 bg-white/5 text-white/40"
                : "border border-white/20 bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {isDenied && (
          <span className="text-[11px] text-amber-200/90">
            Izin mikrofon belum diberikan — gunakan kolom pencarian manual.
          </span>
        )}
      </div>
    </div>
  )
}
