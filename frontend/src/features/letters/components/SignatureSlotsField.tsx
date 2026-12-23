/**
 * @features/letters/components/SignatureSlotsField
 *
 * Pemilih tanda tangan untuk slot tanda tangan pada template HTML.
 *
 * Slot diambil dari `template_mappings.signatures` versi template, mis.
 * `{"TTD Dosen": "dosen", "TTD Kalab": "kalab"}`. Pilihan disimpan pada
 * `body_data.signatures[slot]` dengan bentuk
 * `{"profile_id": "...", "mode": "image" | "qr"}` — bentuk inilah yang
 * dibaca backend saat menyisipkan tanda tangan ke placeholder.
 */

import { useMemo } from "react"
import { Link } from "react-router-dom"
import { PenLine } from "lucide-react"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import { Button } from "@/components/ui/button"
import { useMemberProfiles } from "@/features/tenants/api/useMemberIdentities"
import {
  useSignatureProfilesOf,
  type SignatureMode,
} from "@/features/signatures/api/useSignatures"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { hasPermission } from "@/core/auth/navigation"

export interface SignatureSlotValue {
  profile_id?: string
  mode?: SignatureMode
  /** Pemilik profil — disimpan agar pilihan tidak hilang saat form dibuka lagi. */
  owner_user_id?: string
}

export interface SignatureSlotsFieldProps {
  /** Slot tanda tangan template: `{"TTD Dosen": "dosen"}`. */
  slots: Record<string, string>
  value: Record<string, SignatureSlotValue>
  onChange: (next: Record<string, SignatureSlotValue>) => void
}

export function SignatureSlotsField({
  slots,
  value,
  onChange,
}: SignatureSlotsFieldProps) {
  const permissions = useEffectivePermissions()
  const canReadMembers = hasPermission(permissions, ["member:read"])
  const membersQ = useMemberProfiles(canReadMembers)
  const members = useMemo(() => membersQ.data ?? [], [membersQ.data])

  const slotEntries = useMemo(
    () =>
      Object.entries(slots ?? {}).map(([placeholder, slot]) => ({
        placeholder,
        slot,
      })),
    [slots],
  )

  if (slotEntries.length === 0) return null

  const update = (slot: string, patch: SignatureSlotValue) => {
    onChange({ ...value, [slot]: { ...(value[slot] ?? {}), ...patch } })
  }

  return (
    <div className="space-y-4">
      {slotEntries.map(({ placeholder, slot }) => (
        <SignatureSlotRow
          key={slot}
          placeholder={placeholder}
          slot={slot}
          members={members}
          canReadMembers={canReadMembers}
          value={value[slot] ?? {}}
          onChange={(patch) => update(slot, patch)}
        />
      ))}
    </div>
  )
}

interface MemberOption {
  user_id: string
  full_name: string
  nip: string | null
  nim: string | null
}

function SignatureSlotRow({
  placeholder,
  slot,
  members,
  canReadMembers,
  value,
  onChange,
}: {
  placeholder: string
  slot: string
  members: MemberOption[]
  canReadMembers: boolean
  value: SignatureSlotValue
  onChange: (patch: SignatureSlotValue) => void
}) {
  const ownerUserId = value.owner_user_id ?? ""
  const profilesQ = useSignatureProfilesOf(ownerUserId || null, Boolean(ownerUserId))
  const profiles = useMemo(() => profilesQ.data ?? [], [profilesQ.data])

  const signerOptions = useMemo(
    () => [
      { value: "", label: "Tanpa tanda tangan" },
      ...members.map((member) => ({
        value: member.user_id,
        label: member.full_name,
        description: member.nip
          ? `NIP ${member.nip}`
          : member.nim
            ? `NIM ${member.nim}`
            : undefined,
      })),
    ],
    [members],
  )

  const profileOptions = useMemo(
    () => [
      { value: "", label: "— belum dipilih —" },
      ...profiles.map((profile) => ({
        value: profile.id,
        label: profile.label,
      })),
    ],
    [profiles],
  )

  return (
    <div className="rounded-lg border p-3 space-y-3">
      <div className="flex items-center gap-2">
        <PenLine className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-medium">{placeholder}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={`sig-owner-${slot}`}>Penanda Tangan</Label>
          <OptionSelect
            id={`sig-owner-${slot}`}
            value={ownerUserId}
            onChange={(next) =>
              onChange({ owner_user_id: next, profile_id: undefined })
            }
            options={signerOptions}
            placeholder="Pilih penanda tangan..."
            disabled={!canReadMembers}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`sig-profile-${slot}`}>Profil Tanda Tangan</Label>
          <OptionSelect
            id={`sig-profile-${slot}`}
            value={value.profile_id ?? ""}
            onChange={(next) => onChange({ profile_id: next || undefined })}
            options={profileOptions}
            placeholder="Pilih profil..."
            disabled={!ownerUserId || profilesQ.isLoading}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`sig-mode-${slot}`}>Bentuk</Label>
          <OptionSelect
            id={`sig-mode-${slot}`}
            value={value.mode ?? "image"}
            onChange={(next) => onChange({ mode: next as SignatureMode })}
            options={[
              { value: "image", label: "Tanda tangan (gambar)" },
              { value: "qr", label: "QR verifikasi tanda tangan" },
            ]}
          />
        </div>
      </div>

      {!canReadMembers ? (
        <p className="text-xs text-muted-foreground">
          Penanda tangan hanya bisa dipilih dari profil milik sendiri bila Anda tidak
          memiliki akses ke data anggota.
        </p>
      ) : null}

      {ownerUserId && profiles.length === 0 && !profilesQ.isLoading ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Belum ada profil tanda tangan untuk orang ini.</span>
          <Button variant="link" size="sm" className="h-auto p-0" render={<Link to="/profile" />}>
            Kelola di halaman Profil
          </Button>
        </div>
      ) : null}
    </div>
  )
}
