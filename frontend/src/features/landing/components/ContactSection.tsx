import {
  AtSign,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Video,
} from "lucide-react"
import { useReveal } from "@/hooks/useReveal"
import { INFO_ITEMS } from "@/features/landing/data/pintasLandingData"
import { useLandingContent } from "@/features/landing/api/useLandingContent"

const SOCIAL_ICONS = {
  whatsapp: MessageCircle,
  instagram: AtSign,
  youtube: Video,
} as const

export function ContactSection() {
  const ref = useReveal<HTMLDivElement>()
  const { content } = useLandingContent()
  const { contact, socialLinks } = content
  const phoneDigits = contact.phone.replace(/[^0-9]/g, "")

  return (
    <section id="informasi" className="scroll-mt-24">
      <div ref={ref} className="reveal grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Informasi & Pengumuman */}
        <div className="space-y-3 lg:col-span-7">
          <h2 className="text-lg font-bold">Informasi &amp; Pengumuman</h2>
          {INFO_ITEMS.map((info) => (
            <div
              key={info.title}
              className="rounded-2xl border bg-card p-4 shadow-sm transition hover:border-blue-500/40 hover:shadow-md"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400 break-words">
                {info.category} • {info.date}
              </div>
              <p className="mt-1 text-sm font-semibold leading-snug break-words">{info.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground break-words">{info.summary}</p>
            </div>
          ))}
        </div>

        {/* Kontak, sosial media, dan peta */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <h3 className="text-base font-bold">Kontak Layanan Lab</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Bantuan administrasi, jadwal praktikum, dan verifikasi layanan.
            </p>

            <div className="mt-4 space-y-3 text-xs leading-relaxed">
              <div className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <span className="break-words min-w-0">{contact.address}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Mail className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <div className="flex flex-col break-all min-w-0">
                  <a href={`mailto:${contact.email}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-blue-600 hover:underline">
                    {contact.email}
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <a href={`https://api.whatsapp.com/send?phone=${phoneDigits}&text=Halo%20admin`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-blue-600 hover:underline">
                  {contact.phone}
                </a>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
              {socialLinks.map((s) => {
                const Icon = SOCIAL_ICONS[s.key as keyof typeof SOCIAL_ICONS] ?? AtSign
                return (
                  <a
                    key={s.key}
                    href={s.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-[11px] font-semibold transition hover:border-blue-500/50 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"
                  >
                    <Icon className="h-3.5 w-3.5" /> {s.label}
                  </a>
                )
              })}
            </div>
          </div>

          {/* Peta lokasi */}
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <iframe
              src={contact.mapEmbed}
              title="LokasiLaboratorium Fakultas Sains dan Teknologi"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="h-56 w-full border-0"
            />
            <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
              <div className="text-[11px] leading-snug text-muted-foreground">
                Lokasi Fakultas Sains dan Teknologi
              </div>
              <a
                href={contact.mapLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Buka di Google Maps <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
