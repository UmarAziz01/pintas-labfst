import { useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { KeyRound, Save } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { PageHeader } from "@/components/PageHeader"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { normalizeApiError } from "@/core/api/errorHandler"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { usePlatformOverview } from "@/features/auth/api/useAuthMutations"
import {
  useSaveTenantSsoConfig,
  useTenantSsoConfig,
} from "@/features/tenants/api/useTenantAdmin"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function TenantSsoConfigPage() {
  useDocumentTitle("Pengaturan SSO / OIDC")
  const [params] = useSearchParams()
  const { user, tenant } = usePintasAuthStore()
  const overviewQ = usePlatformOverview(Boolean(user?.is_platform_admin))
  const tenants = overviewQ.data?.tenants ?? []

  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    () => params.get("tenantId") || tenant?.id || "",
  )

  useEffect(() => {
    if (!selectedTenantId && tenants.length > 0) {
      setSelectedTenantId(tenants[0].id)
    }
  }, [selectedTenantId, tenants])

  const ssoQ = useTenantSsoConfig(selectedTenantId || null)
  const saveSso = useSaveTenantSsoConfig(selectedTenantId || null)

  const [provider, setProvider] = useState<"keycloak" | "authentik" | "cloudflare" | "google" | "custom_oidc">("keycloak")
  const [displayName, setDisplayName] = useState("")
  const [issuerUrl, setIssuerUrl] = useState("")
  const [clientId, setClientId] = useState("")
  const [clientSecret, setClientSecret] = useState("")
  const [scopes, setScopes] = useState("openid profile email")
  const [autoProvision, setAutoProvision] = useState(true)
  const [isActive, setIsActive] = useState(true)
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null)

  useEffect(() => {
    if (!ssoQ.data) return
    setProvider(ssoQ.data.provider)
    setDisplayName(ssoQ.data.display_name)
    setIssuerUrl(ssoQ.data.issuer_url)
    setClientId(ssoQ.data.client_id)
    setClientSecret("")
    setScopes(ssoQ.data.scopes)
    setAutoProvision(ssoQ.data.auto_provision_user)
    setIsActive(ssoQ.data.is_active)
  }, [ssoQ.data])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    try {
      await saveSso.mutateAsync({
        provider,
        display_name: displayName.trim(),
        issuer_url: issuerUrl.trim(),
        client_id: clientId.trim(),
        client_secret: clientSecret.trim() || undefined,
        scopes: scopes.trim() || "openid profile email",
        auto_provision_user: autoProvision,
        is_active: isActive,
      })
      setClientSecret("")
      setFeedback({ type: "ok", text: "Konfigurasi SSO berhasil disimpan." })
    } catch (err) {
      setFeedback({ type: "err", text: normalizeApiError(err).message })
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="Pengaturan SSO / OIDC"
        subtitle="Konfigurasi Keycloak, Authentik, Google Workspace, atau Custom OIDC per tenant."
        icon={KeyRound}
      />

      {user?.is_platform_admin && tenants.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Pilih Tenant</CardTitle>
            <CardDescription>Pilih organisasi/tenant yang akan diatur konfigurasi SSO-nya.</CardDescription>
          </CardHeader>
          <CardContent>
            <select
              aria-label="Pilih tenant"
              value={selectedTenantId}
              onChange={(e) => setSelectedTenantId(e.target.value)}
              className="w-full h-9 rounded-md border bg-background px-3 text-sm"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.slug})
                </option>
              ))}
            </select>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Konfigurasi Identity Provider</CardTitle>
            <CardDescription>
              {ssoQ.data?.tenant_name
                ? `Tenant: ${ssoQ.data.tenant_name}`
                : "Memuat konfigurasi SSO..."}
            </CardDescription>
          </div>
          {ssoQ.data && (
            <StatusBadge status={ssoQ.data.configured && ssoQ.data.is_active ? "active" : "draft"} />
          )}
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="sso_provider">Provider</Label>
                <select
                  id="sso_provider"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as typeof provider)}
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                >
                  <option value="keycloak">Keycloak</option>
                  <option value="authentik">Authentik</option>
                  <option value="cloudflare">Cloudflare Access</option>
                  <option value="google">Google Workspace</option>
                  <option value="custom_oidc">Custom OIDC</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sso_display_name">Nama Tampilan Tombol</Label>
                <Input
                  id="sso_display_name"
                  placeholder="SSO Kampus UINSA"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sso_issuer">Issuer URL</Label>
              <Input
                id="sso_issuer"
                placeholder="https://sso.sinflab.my.id/realms/SINF-UINSA"
                value={issuerUrl}
                onChange={(e) => setIssuerUrl(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="sso_client_id">Client ID</Label>
                <Input
                  id="sso_client_id"
                  placeholder="sinf-web-client"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sso_client_secret">
                  Client Secret {ssoQ.data?.has_client_secret ? "(tersimpan — kosongkan jika tidak diubah)" : "(Opsional)"}
                </Label>
                <Input
                  id="sso_client_secret"
                  type="password"
                  placeholder="••••••••"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sso_scopes">OIDC Scopes</Label>
              <Input
                id="sso_scopes"
                value={scopes}
                onChange={(e) => setScopes(e.target.value)}
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-6 pt-2">
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <Switch checked={autoProvision} onCheckedChange={setAutoProvision} />
                <span>Auto-provision user baru saat pertama login SSO</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <Switch checked={isActive} onCheckedChange={setIsActive} />
                <span>Aktifkan SSO untuk tenant ini</span>
              </label>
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

            <Button type="submit" disabled={saveSso.isPending || !selectedTenantId}>
              <Save className="h-4 w-4 mr-1.5" />
              {saveSso.isPending ? "Menyimpan..." : "Simpan Konfigurasi SSO"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
