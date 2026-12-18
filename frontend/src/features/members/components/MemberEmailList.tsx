import { Mail } from "lucide-react"
import type { MemberEmail } from "@/features/tenants/api/useMemberIdentities"

/**
 * Daftar seluruh alamat email seorang anggota.
 *
 * Menampilkan email akun, alamat email tambahan, alamat "utama" (dipakai di
 * form layanan), serta alamat yang dipakai sebagai tujuan notifikasi.
 */
export function MemberEmailList({
  accountEmail,
  emails,
  notifyAccountEmail,
  compact = false,
}: {
  accountEmail: string
  emails: MemberEmail[]
  /** Apakah email akun ikut dipakai sebagai tujuan notifikasi. */
  notifyAccountEmail: boolean
  /** Tampilkan ringkas (maksimal dua alamat) bila true. */
  compact?: boolean
}) {
  const visible = compact ? emails.slice(0, 2) : emails
  const rest = emails.length - visible.length

  return (
    <div className="flex flex-col gap-0.5">
      <EmailLine
        address={accountEmail}
        badges={[
          { text: "Akun", tone: "muted" },
          ...(notifyAccountEmail ? [{ text: "Notifikasi", tone: "primary" as const }] : []),
        ]}
      />
      {visible.map((email) => (
        <EmailLine
          key={email.id}
          address={email.email_address}
          badges={[
            ...(email.is_primary ? [{ text: "Utama", tone: "primary" as const }] : []),
            ...(email.use_for_notification
              ? [{ text: "Notifikasi", tone: "primary" as const }]
              : []),
          ]}
        />
      ))}
      {rest > 0 ? (
        <span className="text-[11px] text-muted-foreground">+{rest} alamat lainnya</span>
      ) : null}
    </div>
  )
}

function EmailLine({
  address,
  badges,
}: {
  address: string
  badges: { text: string; tone: "muted" | "primary" }[]
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate text-[11px]">{address}</span>
      {badges.map((badge) => (
        <span
          key={badge.text}
          className={
            badge.tone === "primary"
              ? "shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
              : "shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
          }
        >
          {badge.text}
        </span>
      ))}
    </div>
  )
}
