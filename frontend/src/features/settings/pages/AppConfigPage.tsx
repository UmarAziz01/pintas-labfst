import { useState } from "react"
import { Settings2 } from "lucide-react"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/Spinner"
import { normalizeApiError } from "@/core/api/errorHandler"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { usePlatformOverview } from "@/features/auth/api/useAuthMutations"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { AppConfigForm } from "@/features/settings/components/AppConfigForm"
import {
  useAppConfig,
  useAppConfigCatalog,
  useSaveAppConfig,
  type AppConfigScopeMode,
} from "@/features/settings/api/useAppConfig"

const PLATFORM_SCOPE = "platform"

export default function AppConfigPage() {
  useDocumentTitle("Pengaturan Aplikasi")
  const { user, tenant } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)

  const overviewQ = usePlatformOverview(isPlatform)
  const tenants = overviewQ.data?.tenants ?? []

  const [scopeValue, setScopeValue] = useState<string>(PLATFORM_SCOPE)
  const scope: AppConfigScopeMode = scopeValue.startsWith("tenant:") ? "tenant" : "platform"
  const scopeTenantId = scopeValue.startsWith("tenant:")
    ? scopeValue.slice("tenant:".length)
    : null

  const catalogQ = useAppConfigCatalog()
  const configQ = useAppConfig(scope, scopeTenantId)
  const save = useSaveAppConfig(scope, scopeTenantId)
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null)

  const handleSubmit = async (payload: {
    values: Record<string, unknown>
    reset: string[]
  }) => {
    setFeedback(null)
    try {
      await save.mutateAsync(payload)
      setFeedback({
        type: "ok",
        text:
          scope === "platform"
            ? "Konfigurasi platform berhasil disimpan."
            : "Konfigurasi tenant berhasil disimpan.",
      })
    } catch (err) {
      setFeedback({ type: "err", text: normalizeApiError(err).message })
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Pengaturan Aplikasi"
        subtitle="Branding, halaman login, SSO, logging, CORS, SMTP, dan seluruh env backend & frontend."
        // icon={Settings2}
      />

      {isPlatform ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Cakupan Pengaturan</CardTitle>
            <CardDescription>
              Platform admin dapat mengubah default global maupun override milik tiap
              tenant.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Label htmlFor="appconfig_scope" className="text-xs">
              Yang akan diubah
            </Label>
            <select
              id="appconfig_scope"
              value={scopeValue}
              onChange={(e) => setScopeValue(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value={PLATFORM_SCOPE}>Platform (default global)</option>
              {tenants.map((t) => (
                <option key={t.id} value={`tenant:${t.id}`}>
                  Tenant — {t.name} ({t.slug})
                </option>
              ))}
            </select>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Cakupan Pengaturan</CardTitle>
            <CardDescription>
              Perubahan di sini hanya berlaku untuk tenant Anda
              {tenant?.name ? ` (${tenant.name})` : ""} dan menimpa default platform.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {catalogQ.isLoading || configQ.isLoading || !catalogQ.data || !configQ.data ? (
        <div className="flex min-h-[240px] items-center justify-center">
          <Spinner size="md" />
        </div>
      ) : (
        <AppConfigForm
          key={`${scope}:${scopeTenantId ?? "platform"}`}
          scope={scope}
          catalog={catalogQ.data}
          entries={configQ.data.settings}
          isSaving={save.isPending}
          onSubmit={handleSubmit}
          feedback={feedback}
        />
      )}
    </div>
  )
}
