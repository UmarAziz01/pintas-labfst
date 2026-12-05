import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Building2, ImageIcon, Save, X } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/PageHeader"
import { normalizeApiError } from "@/core/api/errorHandler"
import { apiClient } from "@/core/api/client"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { StorageAssetPicker } from "@/features/storage/components/StorageAssetPicker"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

interface TenantProfile {
  id: string
  code: string
  slug: string
  name: string
  institution_type: string
  address?: string | null
  phone?: string | null
  email?: string | null
  logo_url?: string | null
  custom_domain?: string | null
  is_active: boolean
}

const INSTITUTION_TYPES: Array<{ value: string; label: string }> = [
  { value: "university", label: "Universitas" },
  { value: "school", label: "Sekolah" },
  { value: "company", label: "Perusahaan" },
  { value: "government", label: "Instansi Pemerintah" },
]

export default function TenantProfilePage() {
  useDocumentTitle("Profil Tenant")
  const { isAuthenticated, tenant } = usePintasAuthStore()

  const profileQ = useQuery({
    queryKey: ["tenant", "settings", tenant?.slug ?? "none"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: TenantProfile }>("/tenant/settings")
      return resp.data.data
    },
    enabled: Boolean(isAuthenticated && tenant?.slug),
    retry: false,
  })

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="Profil Tenant"
        subtitle="Identitas institusi, kontak resmi, dan domain kustom tenant aktif."
        icon={Building2}
      />

      {profileQ.isError && (
        <Card className="border-red-200 dark:border-red-900/40">
          <CardHeader>
            <CardTitle className="text-base text-destructive">Gagal memuat profil tenant</CardTitle>
            <CardDescription>
              Endpoint `/tenant/settings` menolak permintaan ini. Akun Anda memerlukan izin
              `tenant:manage` dan tenant harus sudah dipilih.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {profileQ.data && <TenantProfileForm key={profileQ.data.id} profile={profileQ.data} />}
    </div>
  )
}

/**
 * Formulir profil tenant.
 *
 * Di-mount ulang (`key`) setiap tenant berganti, sehingga state form
 * ter-initialize langsung dari props tanpa perlu menyinkronkan lewat effect.
 */
function TenantProfileForm({ profile }: { profile: TenantProfile }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState({
    name: profile.name ?? "",
    institution_type: profile.institution_type ?? "university",
    email: profile.email ?? "",
    phone: profile.phone ?? "",
    address: profile.address ?? "",
    custom_domain: profile.custom_domain ?? "",
    logo_url: profile.logo_url ?? "",
  })
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null)
  const [assetPickerOpen, setAssetPickerOpen] = useState(false)

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name.trim(),
        institution_type: form.institution_type,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        custom_domain: form.custom_domain.trim() || null,
        logo_url: form.logo_url.trim() || null,
      }
      const resp = await apiClient.patch<{ data: TenantProfile }>("/tenant/settings", payload)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tenant", "settings"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
      setFeedback({ type: "ok", text: "Profil tenant berhasil disimpan." })
    },
    onError: (err) => {
      setFeedback({ type: "err", text: normalizeApiError(err).message })
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    saveMutation.mutate()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Informasi Institusi</CardTitle>
        <CardDescription>
          Kode dan slug tenant tidak dapat diubah setelah tenant dibuat.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="tenant_code">Kode Tenant</Label>
              <Input id="tenant_code" value={profile.code ?? "-"} disabled readOnly />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tenant_slug">Slug Tenant</Label>
              <Input id="tenant_slug" value={profile.slug ?? "-"} disabled readOnly />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tenant_name">Nama Institusi</Label>
            <Input
              id="tenant_name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Universitas Islam Negeri Sunan Ampel"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tenant_institution_type">Jenis Institusi</Label>
            <select
              id="tenant_institution_type"
              value={form.institution_type}
              onChange={(e) => setForm((f) => ({ ...f, institution_type: e.target.value }))}
              className="w-full h-9 rounded-md border bg-background px-3 text-sm"
            >
              {INSTITUTION_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="tenant_email">Email Instansi</Label>
              <Input
                id="tenant_email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="info@uinsa.ac.id"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tenant_phone">Telepon</Label>
              <Input
                id="tenant_phone"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="031123456"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tenant_address">Alamat</Label>
            <Input
              id="tenant_address"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              placeholder="Jl. Raya Darmo, Surabaya"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tenant_custom_domain">Domain Kustom</Label>
            <Input
              id="tenant_custom_domain"
              value={form.custom_domain}
              onChange={(e) => setForm((f) => ({ ...f, custom_domain: e.target.value }))}
              placeholder="lab.institusi.ac.id"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Logo Tenant</Label>
            <div className="flex items-center gap-3">
              {form.logo_url ? (
                <img
                  src={form.logo_url}
                  alt="Logo tenant"
                  className="h-12 w-12 shrink-0 rounded-md border border-border object-contain"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground">
                  <ImageIcon className="h-5 w-5" />
                </div>
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAssetPickerOpen(true)}
                >
                  Pilih dari Aset Web
                </Button>
                {form.logo_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setForm((f) => ({ ...f, logo_url: "" }))}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
            <Input
              value={form.logo_url}
              onChange={(e) => setForm((f) => ({ ...f, logo_url: e.target.value }))}
              placeholder="https://… (link publik aset web)"
            />
            <p className="text-xs text-muted-foreground">
              Pakai link permanen aset yang sudah dipublish agar logo bisa dimuat
              tanpa login.
            </p>
          </div>

          {feedback && (
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                feedback.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300"
                  : "border-red-200 bg-red-50 text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <Button type="submit" disabled={saveMutation.isPending}>
            <Save className="h-4 w-4 mr-1.5" />
            {saveMutation.isPending ? "Menyimpan..." : "Simpan Profil Tenant"}
          </Button>
        </form>
      </CardContent>

      <StorageAssetPicker
        open={assetPickerOpen}
        onOpenChange={setAssetPickerOpen}
        onSelect={(asset) => {
          if (asset.url) {
            setForm((f) => ({ ...f, logo_url: asset.url as string }))
          }
        }}
      />
    </Card>
  )
}
