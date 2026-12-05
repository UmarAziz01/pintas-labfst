import { useQuery } from "@tanstack/react-query"
import { CreditCard } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { apiClient } from "@/core/api/client"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

interface SubscriptionUsage {
  tenant_id: string
  plan_code: string
  status: string
  limits: Record<string, number>
  features: Record<string, boolean>
  expires_at: string | null
  usage: {
    users: number
    org_units: number
  }
}

export default function SubscriptionPage() {
  useDocumentTitle("Paket Langganan")
  const { isAuthenticated, tenant } = usePintasAuthStore()

  const subscriptionQ = useQuery({
    queryKey: ["tenant", "subscription", tenant?.slug ?? "none"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: SubscriptionUsage }>("/tenant/subscription")
      return resp.data.data
    },
    enabled: Boolean(isAuthenticated && tenant?.slug),
  })

  const sub = subscriptionQ.data

  return (
    <div className="space-y-6">
      <PageHeader
        title="Paket Langganan"
        subtitle="Kuota paket SaaS tenant aktif, fitur yang diaktifkan, dan pemakaian saat ini."
        icon={CreditCard}
      />

      {subscriptionQ.isLoading && (
        <Card>
          <CardContent>
            <p className="text-sm text-muted-foreground py-6 text-center">Memuat data langganan...</p>
          </CardContent>
        </Card>
      )}

      {subscriptionQ.isError && (
        <Card className="border-red-200 dark:border-red-900/40">
          <CardHeader>
            <CardTitle className="text-base text-destructive">Gagal memuat paket langganan</CardTitle>
            <CardDescription>
              Endpoint `/tenant/subscription` menolak permintaan ini. Pastikan tenant aktif dan akun
              Anda memiliki izin yang sesuai.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {sub && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs">Paket</CardDescription>
                <CardTitle className="text-xl">{sub.plan_code}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs">Status</CardDescription>
                <CardTitle className="text-xl">
                  <StatusBadge status={sub.status} />
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs">Anggota terpakai</CardDescription>
                <CardTitle className="text-xl">
                  {sub.usage.users}
                  <span className="text-sm font-normal text-muted-foreground">
                    {" "}
                    / {sub.limits.max_users ?? "-"}
                  </span>
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="text-xs">Unit organisasi</CardDescription>
                <CardTitle className="text-xl">
                  {sub.usage.org_units}
                  <span className="text-sm font-normal text-muted-foreground">
                    {" "}
                    / {sub.limits.max_org_units ?? "-"}
                  </span>
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Kuota Paket</CardTitle>
                <CardDescription>Batas maksimum yang diizinkan oleh paket aktif.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 text-sm">
                  {Object.entries(sub.limits).map(([key, value]) => (
                    <div key={key} className="flex justify-between py-1 border-b last:border-0">
                      <span className="text-muted-foreground">{key}</span>
                      <span className="font-medium">{value}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Fitur Paket</CardTitle>
                <CardDescription>Fitur yang aktif pada paket {sub.plan_code}.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 text-sm">
                  {Object.entries(sub.features).map(([key, value]) => (
                    <div key={key} className="flex justify-between py-1 border-b last:border-0">
                      <span className="text-muted-foreground">{key}</span>
                      <span className="font-medium">{value ? "Aktif" : "Nonaktif"}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {sub.expires_at && (
            <Card>
              <CardContent className="pt-6">
                <p className="text-xs text-muted-foreground">
                  Masa aktif paket berakhir pada{" "}
                  <span className="font-medium text-foreground">
                    {new Date(sub.expires_at).toLocaleDateString("id-ID", {
                      dateStyle: "long",
                    })}
                  </span>
                  .
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
