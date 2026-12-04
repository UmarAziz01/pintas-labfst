import { useState } from "react"
import {
  Volume2,
  Play,
  Square,
  Plus,
  Trash2,
  ShieldAlert,
  Send,
  Users,
  Check,
  X,
  History,
  RotateCcw,
} from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { useNotification } from "@/components/notification-provider"

// -------------------------------------------------------------
// TEMPLATE LENGKAP TATA TERTIB LAB
// -------------------------------------------------------------
const VIOLATION_TEMPLATES = [
  {
    label: "Membawa Makanan / Minuman di Lab",
    type: "warning" as const,
    presetId: "warn-pulse",
    mode: "3s" as const,
    title: "Peringatan Tata Tertib Laboratorium",
    message:
      "Dilarang membawa makanan/minuman di dekat perangkat komputer lab. Mohon simpan di loker depan.",
  },
  {
    label: "Instalasi Software Ilegal / Game",
    type: "danger" as const,
    presetId: "danger-siren",
    mode: "full" as const,
    title: "Pelanggaran Keamanan: Software Tak Diizinkan",
    message:
      "Terdeteksi aktivitas pemasangan berkas ilegal pada PC Node Lab. Segera hentikan atau sesi Anda ditutup paksa!",
  },
  {
    label: "Waktu Reservasi Ruang Lab Habis",
    type: "info" as const,
    presetId: "info-chime",
    mode: "3s" as const,
    title: "Sesi Peminjaman Lab Selesai",
    message:
      "Waktu reservasi ruang laboratorium Anda telah habis dalam 5 menit ke depan. Mohon rapikan kembali peralatan.",
  },
  {
    label: "Kerusakan Fisik / Pembongkaran Hardware",
    type: "danger" as const,
    presetId: "critical-buzzer",
    mode: "full" as const,
    title: "DARURAT LAB: Pelanggaran Keras Hardware",
    message:
      "Alarm sensor workstation berbunyi. Mahasiswa di PC bersangkutan harap segera melapor ke meja laboran!",
  },
]

export default function NotificationSimulatorPage() {
  const {
    triggerNotification,
    stopAllAudio,
    isPlaying,
    presets,
    addPreset,
    deletePreset,
    alertHistory,
    clearHistory,
  } = useNotification()

  // State Form
  const [targetUsersInput, setTargetUsersInput] = useState(
    "PC-01, PC-04, Semua Mahasiswa Jaringan"
  )
  const [violationType, setViolationType] = useState(VIOLATION_TEMPLATES[0].label)
  const [title, setTitle] = useState(VIOLATION_TEMPLATES[0].title)
  const [message, setMessage] = useState(VIOLATION_TEMPLATES[0].message)
  const [severity, setSeverity] = useState<"info" | "warning" | "danger">("warning")
  const [soundMode, setSoundMode] = useState<"3s" | "full">("3s")
  const [selectedAudioUrl, setSelectedAudioUrl] = useState(
    presets[1]?.url || presets[0]?.url
  )
  const [hideStopButton, setHideStopButton] = useState(false)

  // State CRUD Preset Modal
  const [isAddingPreset, setIsAddingPreset] = useState(false)
  const [newPresetName, setNewPresetName] = useState("")
  const [newPresetUrl, setNewPresetUrl] = useState("")
  const [newPresetType, setNewPresetType] = useState<"info" | "warning" | "danger">("warning")
  const [newPresetDesc, setNewPresetDesc] = useState("")

  // Terapkan Template Pelanggaran
  const applyTemplate = (tpl: (typeof VIOLATION_TEMPLATES)[0]) => {
    setViolationType(tpl.label)
    setTitle(tpl.title)
    setMessage(tpl.message)
    setSeverity(tpl.type)
    setSoundMode(tpl.mode)
    const matchPreset = presets.find((p) => p.id === tpl.presetId)
    if (matchPreset) setSelectedAudioUrl(matchPreset.url)
  }

  // Simpan Preset Baru
  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newPresetName || !newPresetUrl) return
    addPreset({
      name: newPresetName,
      url: newPresetUrl,
      type: newPresetType,
      desc: newPresetDesc || "Preset kustom admin",
    })
    setSelectedAudioUrl(newPresetUrl)
    setNewPresetName("")
    setNewPresetUrl("")
    setNewPresetDesc("")
    setIsAddingPreset(false)
  }

  // Kirim Notifikasi
  const handleSendNotification = () => {
    const targets = targetUsersInput
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0)

    triggerNotification(
      {
        title,
        message,
        severity,
        soundMode,
        targetUsers: targets.length > 0 ? targets : ["Semua Pengguna (Broadcast)"],
        violationType,
        hideStopButton,
      },
      selectedAudioUrl
    )
  }

  return (
    <div className="flex flex-col gap-6 pb-12">
      {/* ------------------------------------------------------------- */}
      {/* HEADER & OVERRIDE STOP BUTTON */}
      {/* ------------------------------------------------------------- */}
      <header className="flex flex-col gap-2">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="/dashboard">One Gate</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Manajemen Notifikasi Lab</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <ShieldAlert className="h-7 w-7 text-primary" /> Kirim Teguran & Notifikasi Lab
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
              Konsol Admin untuk memicu alarm audio, mengirim peringatan multi-target, dan melacak log pelanggaran.
            </p>
          </div>

          {isPlaying && (
            <Button
              variant="destructive"
              onClick={stopAllAudio}
              className="gap-2 shadow-lg animate-pulse"
            >
              <Square className="h-4 w-4 fill-current" /> Admin Override: Matikan Suara Global
            </Button>
          )}
        </div>
      </header>

      {/* ------------------------------------------------------------- */}
      {/* UI TEMPLATE PELANGGARAN STANDAR (UTUH DALAM KARTU GRID) */}
      {/* ------------------------------------------------------------- */}
      <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-3">
        <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block">
          Template Skenario Pelanggaran Standar Laboratorium:
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {VIOLATION_TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:border-primary hover:bg-primary/5 text-left transition-all group"
            >
              <span
                className={`text-[10px] font-bold uppercase tracking-wider block ${
                  tpl.type === "danger"
                    ? "text-red-600 dark:text-red-400"
                    : tpl.type === "warning"
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-blue-600 dark:text-blue-400"
                }`}
              >
                {tpl.type} • {tpl.mode === "3s" ? "3 Detik" : "Loop"}
              </span>
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-1 mt-1 group-hover:text-primary transition-colors">
                {tpl.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* FORMULIR UTAMA & PRESET SUARA */}
      {/* ------------------------------------------------------------- */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Formulir Distribusi Notifikasi */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm lg:col-span-2 space-y-5">
          <div className="border-b pb-3 border-zinc-100 dark:border-zinc-800">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Send className="h-4 w-4 text-primary" /> Formulir Distribusi Notifikasi
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" /> Target Penerima (Pisahkan dengan koma)
              </label>
              <Input
                value={targetUsersInput}
                onChange={(e) => setTargetUsersInput(e.target.value)}
                placeholder="PC-01, PC-02, Mahasiswa Jaringan..."
                className="mt-1 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Kategori / Tag Log
              </label>
              <Input
                value={violationType}
                onChange={(e) => setViolationType(e.target.value)}
                placeholder="Jenis teguran..."
                className="mt-1 text-xs"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Judul Notifikasi
              </label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Isi Pesan Teguran
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-2.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1.5">
                Tingkat Sanksi
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "info" as const, label: "Info", color: "border-blue-500 bg-blue-500/10 text-blue-600" },
                  { id: "warning" as const, label: "Peringatan", color: "border-amber-500 bg-amber-500/10 text-amber-600" },
                  { id: "danger" as const, label: "Bahaya", color: "border-red-500 bg-red-500/10 text-red-600" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSeverity(s.id)}
                    className={`py-2 rounded-lg border text-xs font-semibold transition-all ${
                      severity === s.id
                        ? `${s.color} ring-1 ring-offset-1`
                        : "border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1.5">
                  Mode Bunyi
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSoundMode("3s")}
                    className={`p-2 rounded-lg border text-left text-xs transition-all ${
                      soundMode === "3s"
                        ? "border-primary bg-primary/10 text-primary font-medium"
                        : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                    }`}
                  >
                    <span className="font-semibold block">3 Detik Saja</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundMode("full")}
                    className={`p-2 rounded-lg border text-left text-xs transition-all ${
                      soundMode === "full"
                        ? "border-red-500 bg-red-500/10 text-red-600 font-medium"
                        : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                    }`}
                  >
                    <span className="font-semibold block">Loop Nonstop</span>
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer p-2 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/20 text-xs">
                <input
                  type="checkbox"
                  checked={hideStopButton}
                  onChange={(e) => setHideStopButton(e.target.checked)}
                  className="w-4 h-4 accent-red-600 rounded"
                />
                <span className="font-semibold text-red-700 dark:text-red-400">
                  Force Alert: Sembunyikan Tombol "Matikan Suara" di Popup Klien
                </span>
              </label>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <Button
              onClick={handleSendNotification}
              className="flex-1 gap-2 bg-primary text-primary-foreground font-semibold shadow-md hover:opacity-90"
            >
              <Play className="h-4 w-4 fill-current" /> Kirimkan Notifikasi ke Target
            </Button>
            {isPlaying && (
              <Button variant="destructive" onClick={stopAllAudio} className="gap-2">
                <Square className="h-4 w-4 fill-current" /> Hentikan
              </Button>
            )}
          </div>
        </div>

        {/* Panel Preset Suara */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm flex flex-col space-y-4 max-h-[660px]">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-primary" /> Audio Terpilih
            </h3>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsAddingPreset(!isAddingPreset)}
              className="h-7 text-[10px] px-2 gap-1"
            >
              {isAddingPreset ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
              {isAddingPreset ? "Batal" : "Buat Baru"}
            </Button>
          </div>

          <Input
            value={selectedAudioUrl}
            onChange={(e) => setSelectedAudioUrl(e.target.value)}
            className="h-8 text-xs font-mono"
            title="URL Suara Saat Ini"
          />

          {isAddingPreset && (
            <form
              onSubmit={handleSavePreset}
              className="p-3 rounded-lg border border-primary/30 bg-primary/5 space-y-2 text-xs shrink-0"
            >
              <Input
                placeholder="Nama Preset"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                className="h-8 text-xs bg-white dark:bg-zinc-900"
                required
              />
              <Input
                placeholder="URL MP3/YouTube"
                value={newPresetUrl}
                onChange={(e) => setNewPresetUrl(e.target.value)}
                className="h-8 text-xs font-mono bg-white dark:bg-zinc-900"
                required
              />
              <div className="flex items-center gap-2 pt-1">
                <select
                  value={newPresetType}
                  onChange={(e) => setNewPresetType(e.target.value as any)}
                  className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs flex-1"
                >
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                  <option value="danger">Danger</option>
                </select>
                <Button size="sm" type="submit" className="h-8 text-xs px-3">
                  Simpan
                </Button>
              </div>
            </form>
          )}

          <div className="space-y-2 overflow-y-auto pr-1 flex-1">
            {presets.map((preset) => {
              const isSelected = selectedAudioUrl === preset.url
              return (
                <div
                  key={preset.id}
                  onClick={() => {
                    setSelectedAudioUrl(preset.url)
                    setSeverity(preset.type)
                  }}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all ${
                    isSelected
                      ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                      : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {preset.name}
                      </span>
                      {isSelected && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                    </div>
                    <div className="flex items-center gap-1">
                      <span
                        className={`text-[9px] px-1 py-0.5 rounded font-bold uppercase ${
                          preset.type === "danger"
                            ? "bg-red-500/10 text-red-600"
                            : preset.type === "warning"
                            ? "bg-amber-500/10 text-amber-600"
                            : "bg-blue-500/10 text-blue-600"
                        }`}
                      >
                        {preset.type}
                      </span>
                      {preset.isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            deletePreset(preset.id)
                          }}
                          className="text-zinc-400 hover:text-red-500 p-0.5"
                          title="Hapus Preset Kustom"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-1">
                    {preset.desc}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* TABEL RIWAYAT NOTIFIKASI DENGAN TOMBOL "BUNYIKAN LAGI" */}
      {/* ------------------------------------------------------------- */}
      <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm mt-2">
        <div className="flex items-center justify-between border-b pb-3 mb-4 border-zinc-100 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <History className="h-4 w-4 text-primary" /> Riwayat Pengiriman Notifikasi
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Daftar seluruh peringatan yang telah dipancarkan. Gunakan tombol Bunyikan Lagi untuk memutar ulang.
            </p>
          </div>
          {alertHistory.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={clearHistory}
              className="h-8 text-xs text-red-600 border-red-200 hover:bg-red-50 dark:border-red-900/40 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Bersihkan Riwayat
            </Button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-600 dark:text-zinc-400">
            <thead className="bg-zinc-50 dark:bg-zinc-800/80 text-zinc-900 dark:text-zinc-100">
              <tr>
                <th className="px-3 py-2.5 font-semibold rounded-tl-lg">Waktu</th>
                <th className="px-3 py-2.5 font-semibold">Tujuan / Target</th>
                <th className="px-3 py-2.5 font-semibold">Level & Durasi</th>
                <th className="px-3 py-2.5 font-semibold">Judul Notifikasi</th>
                <th className="px-3 py-2.5 font-semibold text-center">Force Mode</th>
                <th className="px-3 py-2.5 font-semibold text-center rounded-tr-lg">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {alertHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-zinc-400">
                    Belum ada riwayat notifikasi yang dikirimkan.
                  </td>
                </tr>
              ) : (
                alertHistory.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-zinc-100 dark:border-zinc-800/60 last:border-0 hover:bg-zinc-50/50 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <td className="px-3 py-3 font-mono whitespace-nowrap">{log.timestamp}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {log.targetUsers?.map((t, i) => (
                          <span
                            key={i}
                            className="px-1.5 py-0.5 bg-zinc-100 dark:bg-zinc-800 rounded border border-zinc-200 dark:border-zinc-700 truncate max-w-[130px] inline-block font-mono text-[10px]"
                            title={t}
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold uppercase text-[9px] mr-1.5 ${
                          log.severity === "danger"
                            ? "bg-red-500/10 text-red-600"
                            : log.severity === "warning"
                            ? "bg-amber-500/10 text-amber-600"
                            : "bg-blue-500/10 text-blue-600"
                        }`}
                      >
                        {log.severity}
                      </span>
                      <span className="font-mono text-zinc-500">
                        {log.soundMode === "3s" ? "3 Detik" : "Loop"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-zinc-800 dark:text-zinc-200 line-clamp-1">
                        {log.title}
                      </p>
                      <p className="text-[10px] opacity-75 line-clamp-1">{log.violationType}</p>
                    </td>
                    <td className="px-3 py-3 text-center">
                      {log.hideStopButton ? (
                        <span className="inline-flex items-center justify-center px-1.5 py-0.5 bg-red-500/10 text-red-600 border border-red-200 dark:border-red-900/40 rounded text-[9px] font-bold">
                          TERKUNCI
                        </span>
                      ) : (
                        <span className="text-[10px] text-zinc-400">-</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const { id, timestamp, audioUrl, ...alertData } = log
                          triggerNotification(
                            alertData as any,
                            audioUrl || selectedAudioUrl || presets[0].url
                          )
                        }}
                        className="h-7 text-[11px] gap-1 px-2.5 font-medium border border-zinc-200 dark:border-zinc-700 hover:border-primary hover:text-primary transition-colors"
                      >
                        <RotateCcw className="h-3 w-3" /> Bunyikan Lagi
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}