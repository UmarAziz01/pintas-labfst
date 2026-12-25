import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  FileText,
  LayoutList,
  List,
  Mail,
  MessageCircle,
  MoreVertical,
  Search,
  Share2,
  Sparkles,
  X,
} from "lucide-react"
import { SERVICE_CATALOG } from "@/features/service-requests/data/serviceCatalog"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import LaunchOverlay, { type LaunchTarget } from "@/features/service-requests/components/LaunchOverlay"
import VoiceAssistantDock from "@/features/service-requests/components/VoiceAssistantDock"
import { useVoiceAssistant } from "@/features/service-requests/hooks/useVoiceAssistant"
import { playSound, SOUND_NOTIFICATION, SOUND_WELCOME } from "@/features/service-requests/lib/sound"
import { keywordMatches, matchDescription, matchTitle } from "@/features/service-requests/lib/serviceMatching"

type ViewMode = "SIMPLE" | "FULL"

/** Cara halaman tujuan dibuka. */
type LaunchKind = "spa" | "tab" | "same"

/** Sapaan pembuka yang dibacakan assistant (suara perempuan). */
const GREETING_FULL =
  "Assalamualaikum, Selamat datang di PINTAS Lab FST. Ucapkan dan pilih layanan yang kamu butuhkan."
/** Sapaan singkat untuk masih jam kerja (sebelum pukul 17.00). */
const GREETING_SHORT = "Ucapkan dan pilih layanan yang kamu butuhkan."

/** Jam lokal setelah sapaan penuh dibacakan. */
const GREETING_FULL_HOUR = 17

type GreetingMode = "full" | "short"

interface GreetingRecord {
  /** Tanggal lokal saat sapaan pertama hari itu dibacakan. */
  date: string
  mode: GreetingMode
}

/** Penyimpanan sapaan per hari, agar sapaan penuh tidak muncul lagi. */
const GREETING_STORAGE_KEY = "pintas.voice.greeting.v1"

function getGreetingMode(now: Date = new Date()): GreetingMode {
  return now.getHours() >= GREETING_FULL_HOUR ? "full" : "short"
}

function greetingText(mode: GreetingMode): string {
  return mode === "full" ? GREETING_FULL : GREETING_SHORT
}

function readGreetingRecord(): GreetingRecord | null {
  try {
    const raw = window.localStorage.getItem(GREETING_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as GreetingRecord
    if (!parsed?.date || (parsed.mode !== "full" && parsed.mode !== "short")) return null
    return parsed
  } catch {
    return null
  }
}

function writeGreetingRecord(record: GreetingRecord) {
  try {
    window.localStorage.setItem(GREETING_STORAGE_KEY, JSON.stringify(record))
  } catch {
    // Penyimpanan ditolak/penuh — sapaan tetap berjalan tanpa disimpan.
  }
}

interface LinkEntry {
  id: string
  title: string
  description: string
  href: string
  badge: string
  tag: string
  icon?: "doc" | "calendar" | "wa" | "mail"
  kind: LaunchKind
}

/** Gambar OG yang dipakai untuk pratinjau kartu saat tautan dibagikan. */
export const OG_IMAGE =
  "https://s3.sinflab.my.id/pintas-media-public/docs/tenants/fst-uinsa/web_assets/83243e86-Screenshot-2026-12-25-171423.png"

const INFO_LINKS: LinkEntry[] = [
  {
    id: "sop-inoverselab",
    title: "SOP InoverseLab FST UINSA",
    description:
      "Dokumen Standar Operasional Prosedur penggunaan dan layanan InoverseLab FST UINSA.",
    href: "https://drive.google.com/file/d/1cBr5-X4mbN-JkjqYbhSZ7jstdP_GnBaR/view?usp=sharing",
    badge: "Google Drive",
    tag: "SOP",
    icon: "doc",
    kind: "tab",
  },
  {
    id: "jadwal-google",
    title: "Jadwal Laboratorium FST UINSA - Google",
    description:
      "Kalender peminjaman dan jadwal ruang laboratorium FST UINSA berbasis Google Calendar.",
    href: "https://bit.ly/KalenderPeminjamanRuangLaboratoriumFSTUINSA",
    badge: "Google Calendar",
    tag: "Jadwal",
    icon: "calendar",
    kind: "tab",
  },
  {
    id: "jadwal-v2",
    title: "Jadwal Laboratorium FST UINSA - v2 Modern",
    description:
      "Tampilan kalender ruang laboratorium interaktif versi terbaru dengan filter cepat.",
    href: "/public/calendar",
    badge: "Portal Web",
    tag: "v2 Modern",
    icon: "calendar",
    kind: "spa",
  },
]

const CONTACT_LINKS: LinkEntry[] = [
  {
    id: "whatsapp-admin",
    title: "WhatsApp Admin Lab-FST",
    description: "Hubungi admin secara langsung jika membutuhkan bantuan layanan.",
    href: "https://api.whatsapp.com/send?phone=6282140762545&text=Halo%20admin%2C%20saya%20butuh%20bantuan",
    badge: "0821-4076-2545",
    tag: "WhatsApp",
    icon: "wa",
    kind: "tab",
  },
  {
    id: "email-admin",
    title: "Email labfst@uinsa.ac.id",
    description: "Kirim pertanyaan atau dokumen resmi melalui email laboratorium.",
    href: "mailto:labfst@uinsa.ac.id?subject=Bantuan%20Layanan%20Lab-FST&body=Halo%20Admin%20Lab-FST%2C%20saya%20butuh%20bantuan%20terkait%20...",
    badge: "labfst@uinsa.ac.id",
    tag: "Email",
    icon: "mail",
    kind: "same",
  },
]

interface MatchResult {
  info: LinkEntry[]
  contacts: LinkEntry[]
  services: typeof SERVICE_CATALOG
  /** Hasil yang cocok pada keterangan, bukan judul. */
  infoByDescription: LinkEntry[]
  contactsByDescription: LinkEntry[]
  servicesByDescription: typeof SERVICE_CATALOG
}

/**
 * Pencarian: sebuah entri tampil bila SELURUH kata kunci ada di judulnya
 * (cocok judul) atau di keterangannya (cocok keterangan).
 */
function scoreEntry(
  query: string,
  title: string,
  description: string,
): { reason: "title" | "description"; score: number } | null {
  const titleMatch = matchTitle(query, title, { ignoreNoise: true })
  if (titleMatch.matched) {
    return { reason: "title", score: titleMatch.score }
  }
  if (matchDescription(query, description)) {
    return { reason: "description", score: 0.3 }
  }
  return null
}

function matchAll(query: string): MatchResult {
  if (!query.trim()) {
    return {
      info: INFO_LINKS,
      contacts: CONTACT_LINKS,
      services: SERVICE_CATALOG,
      infoByDescription: [],
      contactsByDescription: [],
      servicesByDescription: [],
    }
  }

  const split = <T,>(items: T[], title: (item: T) => string, description: (item: T) => string) => {
    const byTitle: T[] = []
    const byDescription: T[] = []
    for (const item of items) {
      const scored = scoreEntry(query, title(item), description(item))
      if (!scored) continue
      if (scored.reason === "title") byTitle.push(item)
      else byDescription.push(item)
    }
    return { byTitle, byDescription }
  }

  const info = split(INFO_LINKS, (item) => item.title, (item) => item.description)
  const contacts = split(CONTACT_LINKS, (item) => item.title, (item) => item.description)
  const services = split(
    SERVICE_CATALOG,
    (item) => item.title,
    (item) => item.description,
  )

  return {
    info: info.byTitle,
    contacts: contacts.byTitle,
    services: services.byTitle,
    infoByDescription: info.byDescription,
    contactsByDescription: contacts.byDescription,
    servicesByDescription: services.byDescription,
  }
}

/** Target yang bisa dibuka lewat perintah suara. */
interface VoiceTarget {
  title: string
  description: string
  href: string
  kind: LaunchKind
  /** Posisi pada teks yang dipakai pencocokan (judul + info tambahan). */
  matchText: string
  /** Minimal bagian judul yang harus diucapkan agar dianggap yakin. */
  threshold: number
  /** Dicocokkan lewat label saja (mis. "WhatsApp", "Email"). */
  matchByLabel?: boolean
}

const VOICE_TARGETS: VoiceTarget[] = [
  ...SERVICE_CATALOG.map((service) => ({
    title: service.title,
    description: service.description,
    href: `/forms/${service.slug}`,
    kind: "spa" as LaunchKind,
    matchText: service.title,
    threshold: 0.6,
  })),
  ...INFO_LINKS.map((item) => ({
    title: item.title,
    description: item.description,
    href: item.href,
    kind: item.kind,
    matchText: `${item.title} ${item.tag}`,
    threshold: 0.2,
  })),
  ...CONTACT_LINKS.map((item) => ({
    title: item.title,
    description: item.description,
    href: item.href,
    kind: item.kind,
    matchText: item.tag,
    threshold: 0.2,
    matchByLabel: true,
  })),
]

/**
 * Mencari target yang judulnya cocok dengan perintah suara.
 * Skor memakai kata khas judul, sehingga perintah yang hanya menyentuh
 * sebagian judul tidak langsung memicu navigasi.
 */
function findVoiceTarget(query: string): VoiceTarget | null {
  let best: { target: VoiceTarget; score: number } | null = null

  for (const target of VOICE_TARGETS) {
    if (target.matchByLabel) {
      if (!keywordMatches(query, target.matchText)) continue
      if (!best) best = { target, score: 1 }
      continue
    }

    const match = matchTitle(query, target.matchText, { ignoreNoise: true })
    if (!match.matched || match.score < target.threshold) continue
    if (!best || match.score > best.score) {
      best = { target, score: match.score }
    }
  }

  return best?.target ?? null
}

/**
 * Wrapper animasi reveal yang elegan saat card masuk ke viewport (scroll).
 */
function RevealItem({
  children,
  delay = 0,
}: {
  children: React.ReactNode
  delay?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.unobserve(el)
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -24px 0px" },
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`transform transition-all duration-700 ease-out will-change-transform ${
        visible ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0"
      }`}
    >
      {children}
    </div>
  )
}

function renderIcon(icon?: LinkEntry["icon"]) {
  switch (icon) {
    case "doc":
      return <FileText className="h-4 w-4 shrink-0 text-cyan-300" />
    case "calendar":
      return <Calendar className="h-4 w-4 shrink-0 text-blue-300" />
    case "wa":
      return <MessageCircle className="h-4 w-4 shrink-0 text-emerald-300" />
    case "mail":
      return <Mail className="h-4 w-4 shrink-0 text-sky-300" />
    default:
      return null
  }
}

/**
 * Halaman publik daftar tautan layanan Lab-FST dengan tampilan Linktree + LandingHero vibes.
 */
export default function PublicServiceRequestPage() {
  useDocumentTitle("Layanan Lab-FST")

  const navigate = useNavigate()
  const [searchQuery, setSearchQuery] = useState("")
  const [viewMode, setViewMode] = useState<ViewMode>("SIMPLE")
  const [copied, setCopied] = useState(false)
  const [launching, setLaunching] = useState<(LaunchTarget & { kind: LaunchKind }) | null>(null)
  /** Teks yang terdengar dari pengguna (transkrip). */
  const [heardText, setHeardText] = useState("")
  /** Teks jawaban assistant yang dibacakan dan ditampilkan. */
  const [answerText, setAnswerText] = useState("")

  const launchTimerRef = useRef<number | null>(null)
  const pendingWindowRef = useRef<Window | null>(null)
  const speakRef = useRef<(text: string) => void>(() => {})
  const launchRef = useRef<((target: LaunchTarget & { kind: LaunchKind }) => void) | null>(null)
  /** Target yang akan dibuka setelah assistant selesai menjawab. */
  const pendingNavRef = useRef<VoiceTarget | null>(null)
  const canSpeakRef = useRef(true)
  const mutedRef = useRef(false)

  const {
    info,
    contacts,
    services,
    infoByDescription,
    contactsByDescription,
    servicesByDescription,
  } = useMemo(() => matchAll(searchQuery), [searchQuery])

  const internal = services.filter((s) => s.category === "internal")
  const external = services.filter((s) => s.category === "external")
  const totalMatches =
    info.length +
    contacts.length +
    services.length +
    infoByDescription.length +
    contactsByDescription.length +
    servicesByDescription.length

  /** Membuka halaman layanan yang sudah menunggu jawaban selesai dibacakan. */
  const openPendingTarget = useCallback(() => {
    const target = pendingNavRef.current
    if (!target) return
    pendingNavRef.current = null
    launchRef.current?.({
      title: target.title,
      subtitle: target.description,
      href: target.href,
      kind: target.kind,
    })
  }, [])

  const handleVoiceTranscript = useCallback(
    (transcript: string) => {
      playSound(SOUND_NOTIFICATION, 0.35)
      setHeardText(transcript)

      // 1. Coba cocokkan dengan judul layanan — kalau yakin, arahkan ke halamannya.
      const target = findVoiceTarget(transcript)
      if (target) {
        setSearchQuery(target.title)
        const reply = `Layanan ditemukan: ${target.title}. Membuka halaman layanan.`
        setAnswerText(reply)
        pendingNavRef.current = target
        if (canSpeakRef.current && !mutedRef.current) {
          // Mikrofon dijeda selama menjawab; halaman dibuka setelah selesai bicara.
          speakRef.current(reply)
        } else {
          openPendingTarget()
        }
        return
      }

      // 2. Belum yakin pada judul — tampilkan kandidat hasil pencarian.
      setSearchQuery(transcript)
      const result = matchAll(transcript)
      const names = [
        ...result.services.map((s) => s.title),
        ...result.info.map((i) => i.title),
        ...result.contacts.map((c) => c.title),
      ]

      if (names.length === 0) {
        const allServices = SERVICE_CATALOG.map((s) => s.title)
        const reply = `Tidak menemukan layanan yang cocok. Layanan yang tersedia adalah: ${allServices.join(
          ", ",
        )}. Silakan ucapkan ulang nama layanan yang kamu butuhkan.`
        setAnswerText(reply)
        speakRef.current(reply)
        return
      }

      const reply = `Ditemukan ${names.length} layanan: ${names.join(
        ", ",
      )}. Sebutkan nama layanannya untuk membuka halaman.`
      setAnswerText(reply)
      speakRef.current(reply)
    },
    [openPendingTarget],
  )

  const voice = useVoiceAssistant({
    lang: "id-ID",
    autoStart: true,
    onFinalTranscript: handleVoiceTranscript,
    onSpeechEnd: openPendingTarget,
  })

  useEffect(() => {
    speakRef.current = voice.speak
  }, [voice.speak])

  useEffect(() => {
    canSpeakRef.current = voice.canSpeak
    mutedRef.current = voice.muted
  }, [voice.canSpeak, voice.muted])

  // Sapaan pembuka dibacakan sekali saja (suara perempuan).
  const greetedRef = useRef(false)
  const { canSpeak, muted: voiceMuted, speak: voiceSpeak } = voice
  const greet = useCallback(() => {
    if (greetedRef.current) return
    greetedRef.current = true

    // Sapaan penuh hanya pada kunjungan pertama hari itu. Refresh berikutnya
    // cukup sapaan singkat, sehingga halaman tidak mengulang greeting penuh.
    const today = new Date().toDateString()
    const stored = readGreetingRecord()
    const alreadyGreeted = stored?.date === today
    const mode: GreetingMode = alreadyGreeted ? "short" : getGreetingMode()
    const greeting = greetingText(mode)
    setAnswerText(greeting)
    if (!alreadyGreeted) writeGreetingRecord({ date: today, mode })

    if (canSpeak && !voiceMuted) {
      voiceSpeak(greeting)
      return
    }
    // Tanpa sintesis suara, pakai efek suara sambutan.
    playSound(SOUND_WELCOME, 0.5)
  }, [canSpeak, voiceMuted, voiceSpeak])

  useEffect(() => {
    if (voice.status === "listening") greet()
  }, [greet, voice.status])

  // Cadangan: bila TTS butuh gesture, sapaan tetap dibacakan saat interaksi pertama.
  useEffect(() => {
    const onFirstInteraction = () => greet()
    window.addEventListener("pointerdown", onFirstInteraction, { once: true })
    window.addEventListener("keydown", onFirstInteraction, { once: true })
    return () => {
      window.removeEventListener("pointerdown", onFirstInteraction)
      window.removeEventListener("keydown", onFirstInteraction)
    }
  }, [greet])

  const cancelLaunch = useCallback(() => {
    if (launchTimerRef.current !== null) {
      window.clearTimeout(launchTimerRef.current)
      launchTimerRef.current = null
    }
    pendingWindowRef.current?.close()
    pendingWindowRef.current = null
    setLaunching(null)
  }, [])

  useEffect(() => cancelLaunch, [cancelLaunch])

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Abaikan jika browser memblokir clipboard
    }
  }

  const launch = useCallback(
    (target: { title: string; subtitle?: string; href: string; kind: LaunchKind }) => {
      if (launching) return
      setLaunching(target)
      playSound(SOUND_NOTIFICATION, 0.3)

      // Jendela baru harus dibuka sinkron di dalam gesture pengguna agar tidak
      // diblokir popup blocker.
      const pending =
        target.kind === "tab" ? window.open("", "_blank") : null
      pendingWindowRef.current = pending

      launchTimerRef.current = window.setTimeout(() => {
        launchTimerRef.current = null
        if (target.kind === "spa") {
          navigate(target.href)
        } else if (target.kind === "tab") {
          if (pending) {
            pending.opener = null
            pending.location.href = target.href
          } else {
            window.location.href = target.href
          }
        } else {
          window.location.href = target.href
        }
        pendingWindowRef.current = null
        setLaunching(null)
      }, 1150)
    },
    [launching, navigate],
  )

  useEffect(() => {
    launchRef.current = launch
  }, [launch])

  // Batalkan pengarahan otomatis bila halaman ditinggalkan.
  useEffect(
    () => () => {
      pendingNavRef.current = null
    },
    [],
  )

  const handleToggleVoice = useCallback(() => {
    const wasIdle = voice.status === "idle"
    voice.toggle()
    if (wasIdle) playSound(SOUND_NOTIFICATION, 0.4)
  }, [voice])

  const isSimple = viewMode === "SIMPLE"

  const renderLinkCard = (
    key: string,
    href: string,
    title: string,
    description: string,
    badge: string,
    tag: string,
    delay: number,
    icon?: LinkEntry["icon"],
    kind: LaunchKind = "tab",
  ) => (
    <RevealItem key={key} delay={delay}>
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault()
          launch({ title, subtitle: description, href, kind })
        }}
        className={`group relative flex w-full flex-col overflow-hidden border border-white/25 bg-white/[0.08] text-white backdrop-blur-md transition-all duration-500 ease-out hover:border-blue-300/60 hover:bg-white/[0.15] hover:shadow-lg hover:shadow-blue-950/40 active:scale-[0.99] ${
          isSimple
            ? "min-h-[54px] justify-center rounded-full px-11 py-3.5 text-center"
            : "rounded-2xl px-5 py-4 text-left"
        }`}
      >
        {/* Header Baris Judul */}
        <div
          className={`flex w-full items-center gap-2 transition-all duration-500 ease-out ${
            isSimple ? "justify-center" : "justify-start pr-6"
          }`}
        >
          {icon && renderIcon(icon)}
          <span
            className={`font-semibold leading-snug tracking-wide transition-all duration-500 ${
              isSimple ? "text-sm sm:text-[15px]" : "text-sm sm:text-base"
            }`}
          >
            {title}
          </span>
        </div>

        {/* Deskripsi & Tag dengan transisi tinggi halus (grid-rows) */}
        <div
          className={`grid transition-all duration-500 ease-out ${
            isSimple
              ? "grid-rows-[0fr] opacity-0"
              : "mt-1.5 grid-rows-[1fr] opacity-100"
          }`}
        >
          <div className="overflow-hidden">
            <p className="text-xs leading-relaxed text-blue-100/80 sm:text-sm">
              {description}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-2.5">
              <span className="inline-flex items-center rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/95">
                {badge}
              </span>
              <span className="inline-flex items-center rounded-full bg-cyan-400/20 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-cyan-200">
                {tag}
              </span>
            </div>
          </div>
        </div>

        {/* Ikon aksi kanan */}
        <span
          className={`absolute right-4 text-white/60 transition-all duration-300 group-hover:text-white ${
            isSimple ? "top-1/2 -translate-y-1/2" : "top-4"
          }`}
        >
          {isSimple ? (
            <MoreVertical className="h-4 w-4" />
          ) : (
            <ExternalLink className="h-4 w-4" />
          )}
        </span>
      </a>
    </RevealItem>
  )

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-slate-950 px-3 py-6 text-white sm:px-6 sm:py-10">
      {/* Lapisan latar belakang ala LandingHero: gradien + pola grid + blob beranimasi */}
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-br from-blue-950 via-slate-950 to-indigo-950" />
      <div className="pointer-events-none fixed inset-0 bg-lab-grid opacity-20" />
      <div className="pointer-events-none fixed -left-24 -top-32 h-80 w-80 animate-lab-drift rounded-full bg-blue-500/30 blur-3xl" />
      <div
        className="pointer-events-none fixed -right-20 top-24 h-96 w-96 animate-lab-drift rounded-full bg-indigo-500/25 blur-3xl"
        style={{ animationDelay: "-7s" }}
      />
      <div
        className="pointer-events-none fixed -bottom-24 left-1/4 h-72 w-72 animate-lab-drift rounded-full bg-cyan-400/20 blur-3xl"
        style={{ animationDelay: "-13s" }}
      />

      {/* Container utama bergaya Linktree */}
      <div className="relative mx-auto w-full max-w-[540px] overflow-hidden rounded-[28px] border border-white/15 bg-gradient-to-b from-[#459eb1]/40 via-[#2760a2]/35 to-[#0a237c]/55 px-5 pb-12 pt-5 shadow-2xl shadow-black/40 backdrop-blur-xl sm:px-7">
        {/* Top bar (kembali / share) */}
        <div className="flex items-center justify-between">
          <Link
            to="/"
            title="Kembali ke Halaman Utama"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/25"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <button
            type="button"
            onClick={handleShare}
            title="Salin tautan halaman"
            className="flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/15 px-3 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/25"
          >
            {copied ? (
              <>
                <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                <span>Tersalin</span>
              </>
            ) : (
              <Share2 className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Profil / Logo Header */}
        <div className="mt-4 flex flex-col items-center text-center">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-white/30 bg-white p-2 shadow-lg">
            <img
              src="https://s3.sinflab.my.id/pintas-media-public/web-assets/tenants/fst-uinsa/illustration/5eca6aa6-lab-fst-base.png"
              alt="Logo Lab FST UINSA"
              className="h-full w-full object-contain"
            />
          </div>
          <h1 className="mt-3 text-lg font-bold tracking-tight text-white sm:text-xl">
            @labfst.uinsa
          </h1>
          <p className="mt-1 max-w-sm text-xs text-blue-100/80 sm:text-sm">
            Ajukan penggunaan ruang, alat, atau laboratorium tanpa perlu login.
          </p>
        </div>

        {/* Kartu unggulan OG image dengan efek kaca */}
        {/* <div className="mt-5">
          <a
            href={OG_IMAGE}
            target="_blank"
            rel="noopener noreferrer"
            className="group relative block overflow-hidden rounded-3xl border border-white/25 bg-white/[0.07] shadow-xl shadow-black/30 backdrop-blur-xl transition-all duration-500 hover:border-cyan-300/50 hover:shadow-2xl hover:shadow-cyan-900/40"
          >
            <img
              src={OG_IMAGE}
              alt="Pratinjau layanan Lab-FST UINSA"
              loading="lazy"
              className="h-44 w-full object-cover opacity-85 transition-transform duration-700 group-hover:scale-105 sm:h-52"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-transparent" />
            <div className="pointer-events-none absolute inset-0 bg-white/5 backdrop-blur-[3px] transition-all duration-500 group-hover:bg-white/[0.02]" />

            <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200/30 bg-cyan-400/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-cyan-100">
                <Sparkles className="h-3 w-3" />
                Pratinjau OG
              </span>
              <h2 className="mt-2 text-base font-bold leading-snug tracking-tight text-white sm:text-lg">
                Layanan Lab-FST UINSA
              </h2>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-blue-100/85 sm:text-[13px]">
                Satu tautan untuk ajukan ruang, alat, dan laboratorium, cek jadwal,
                serta hubungi admin — tanpa perlu login.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {["Ruang Laboratorium", "Peminjaman Alat", "Jadwal"].map((chip) => (
                  <span
                    key={chip}
                    className="rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/95 backdrop-blur-md"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </a>
        </div> */}

        {/* Searchbar & Tombol View Mode (#SIMPLE / #FULL) */}
        <div className="mt-6 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-100/70" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari layanan atau kode surat..."
              className="h-10 w-full rounded-full border border-white/25 bg-white/10 pl-10 pr-9 text-sm text-white placeholder:text-blue-100/60 backdrop-blur-sm transition-all focus:border-blue-300/70 focus:bg-white/15 focus:outline-none focus:ring-2 focus:ring-blue-400/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Hapus pencarian"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-100/70 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              setViewMode((prev) => (prev === "SIMPLE" ? "FULL" : "SIMPLE"))
            }
            title={
              isSimple
                ? "Ubah ke tampilan lengkap (judul, keterangan, & tag)"
                : "Ubah ke tampilan ringkas (judul saja)"
            }
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 text-xs font-semibold text-white backdrop-blur-sm transition-all duration-300 hover:bg-white/25 active:scale-95"
          >
            <span className="transition-transform duration-300">
              {isSimple ? (
                <List className="h-4 w-4" />
              ) : (
                <LayoutList className="h-4 w-4" />
              )}
            </span>
            <span>{isSimple ? "#SIMPLE" : "#FULL"}</span>
          </button>
        </div>

        {/* Daftar Menu Layanan & Tautan */}
        <div className="mt-6 space-y-6">
          {totalMatches === 0 ? (
            <div className="rounded-2xl border border-white/20 bg-white/10 px-4 py-8 text-center text-sm text-blue-100/85">
              Tidak ada layanan yang cocok dengan kata kunci{" "}
              <span className="font-semibold text-white">"{searchQuery}"</span>.
            </div>
          ) : (
            <>
              {info.length > 0 && (
                <div className="space-y-3">
                  <div className="px-2 text-center text-[11px] font-semibold uppercase tracking-widest text-cyan-200/80">
                    Informasi & Jadwal
                  </div>
                  <div className="flex flex-col gap-3">
                    {info.map((item, idx) =>
                      renderLinkCard(
                        item.id,
                        item.href,
                        item.title,
                        item.description,
                        item.badge,
                        item.tag,
                        Math.min(idx * 55, 250),
                        item.icon,
                        item.kind,
                      ),
                    )}
                  </div>
                </div>
              )}

              {internal.length > 0 && (
                <div className="space-y-3">
                  <div className="px-2 text-center text-[11px] font-semibold uppercase tracking-widest text-blue-200/75">
                    Layanan Internal
                  </div>
                  <div className="flex flex-col gap-3">
                    {internal.map((entry, idx) =>
                      renderLinkCard(
                        entry.slug,
                        `/forms/${entry.slug}`,
                        entry.title,
                        entry.description,
                        `Kode surat ${entry.code}`,
                        entry.category,
                        Math.min(idx * 55, 300),
                        undefined,
                        "spa",
                      ),
                    )}
                  </div>
                </div>
              )}

              {external.length > 0 && (
                <div className="space-y-3">
                  <div className="px-2 text-center text-[11px] font-semibold uppercase tracking-widest text-blue-200/75">
                    Layanan Eksternal
                  </div>
                  <div className="flex flex-col gap-3">
                    {external.map((entry, idx) =>
                      renderLinkCard(
                        entry.slug,
                        `/forms/${entry.slug}`,
                        entry.title,
                        entry.description,
                        `Kode surat ${entry.code}`,
                        entry.category,
                        Math.min(idx * 55, 300),
                        undefined,
                        "spa",
                      ),
                    )}
                  </div>
                </div>
              )}

              {contacts.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="px-2 text-center text-[11px] font-semibold uppercase tracking-widest text-emerald-200/80">
                    Butuh Bantuan?
                  </div>
                  <div className="flex flex-col gap-3">
                    {contacts.map((item, idx) =>
                      renderLinkCard(
                        item.id,
                        item.href,
                        item.title,
                        item.description,
                        item.badge,
                        item.tag,
                        Math.min(idx * 55, 200),
                        item.icon,
                        item.kind,
                      ),
                    )}
                  </div>
                </div>
              )}

              {(servicesByDescription.length > 0 ||
                infoByDescription.length > 0 ||
                contactsByDescription.length > 0) && (
                <div className="space-y-3 pt-1">
                  <div className="px-2 text-center text-[11px] font-semibold uppercase tracking-widest text-slate-300/70">
                    Cocok pada Keterangan
                  </div>
                  <div className="flex flex-col gap-3">
                    {servicesByDescription.map((entry, idx) =>
                      renderLinkCard(
                        entry.slug,
                        `/forms/${entry.slug}`,
                        entry.title,
                        entry.description,
                        `Kode surat ${entry.code}`,
                        entry.category,
                        Math.min(idx * 55, 250),
                        undefined,
                        "spa",
                      ),
                    )}
                    {infoByDescription.map((item, idx) =>
                      renderLinkCard(
                        item.id,
                        item.href,
                        item.title,
                        item.description,
                        item.badge,
                        item.tag,
                        Math.min((servicesByDescription.length + idx) * 55, 300),
                        item.icon,
                        item.kind,
                      ),
                    )}
                    {contactsByDescription.map((item, idx) =>
                      renderLinkCard(
                        item.id,
                        item.href,
                        item.title,
                        item.description,
                        item.badge,
                        item.tag,
                        Math.min(
                          (servicesByDescription.length + infoByDescription.length + idx) * 55,
                          350,
                        ),
                        item.icon,
                        item.kind,
                      ),
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Overlay animasi saat membuka halaman tujuan */}
      <LaunchOverlay target={launching} onCancel={cancelLaunch} />

      {/* Mikrofon melayang: pencarian layanan lewat suara (TTS di browser) */}
      <VoiceAssistantDock
        supported={voice.supported}
        status={voice.status}
        interimTranscript={voice.interimTranscript}
        transcript={heardText}
        answer={answerText}
        speaking={voice.speaking}
        paused={voice.micPaused}
        muted={voice.muted}
        onToggle={handleToggleVoice}
        onToggleMute={voice.toggleMute}
      />
    </div>
  )
}
