import { useState } from "react"
import { AxiosError } from "axios"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { useAuthStore } from "@/stores/useAuthStore"
import { useChangePassword, useMe } from "@/api/hooks"

function initialsOf(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
}

function formatEpoch(epoch: number) {
  if (!epoch || epoch <= 0) return "—"
  return new Date(epoch * 1000).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" })
}

export default function ProfilePage() {
  const { user: sessionUser, updateUser } = useAuthStore()

  // Fetch fresh user data from /auth/me; falls back to session cache while loading.
  const meQ = useMe()
  const user = meQ.data?.user ?? sessionUser

  const changePw = useChangePassword()
  const [oldPw, setOldPw] = useState("")
  const [newPw, setNewPw] = useState("")
  const [pwMessage, setPwMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null)

  // Whenever /auth/me returns, sinkronkan ke store agar sidebar selalu update.
  if (meQ.data?.user && sessionUser && meQ.data.user.id === sessionUser.id && meQ.data.user.updated_at !== sessionUser.updated_at) {
    updateUser(meQ.data.user)
  }

  async function onChangePassword(e: React.FormEvent) {
    e.preventDefault()
    setPwMessage(null)
    if (newPw.length < 8) {
      setPwMessage({ type: "err", text: "Password baru minimal 8 karakter." })
      return
    }
    try {
      await changePw.mutateAsync({ old_password: oldPw, new_password: newPw })
      setPwMessage({ type: "ok", text: "Password berhasil diperbarui." })
      setOldPw("")
      setNewPw("")
    } catch (err) {
      if (err instanceof AxiosError) {
        const body = err.response?.data as { message?: string } | undefined
        setPwMessage({ type: "err", text: body?.message ?? "Gagal mengubah password." })
      } else {
        setPwMessage({ type: "err", text: "Gagal mengubah password." })
      }
    }
  }

  if (!user) {
    return (
      <div className="space-y-6">
        <PageHeader
          breadcrumbs={[{ label: "One Gate", href: "/dashboard" }, { label: "Profil" }]}
          title="Profil Pengguna"
        />
        <p className="text-sm text-muted-foreground">Memuat data pengguna…</p>
      </div>
    )
  }

  const initials = initialsOf(user.full_name || user.username)

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Autentikasi & Akun" },
          { label: "Profil" },
        ]}
        title="Profil Pengguna"
        description="Data identitas akun yang sedang login di One Gate."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader className="flex flex-col items-center text-center gap-3 pb-2">
            <Avatar className="h-24 w-24">
              <AvatarFallback className="text-2xl bg-primary text-primary-foreground">
                {initials || "?"}
              </AvatarFallback>
            </Avatar>
            <div>
              <CardTitle className="text-lg">{user.full_name}</CardTitle>
              <CardDescription>@{user.username}</CardDescription>
            </div>
            <Badge variant="secondary">{user.user_type}</Badge>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-2">
            <div>
              <span className="font-medium text-foreground">User ID:</span>{" "}
              <span className="font-mono text-xs">{user.id}</span>
            </div>
            <div>
              <span className="font-medium text-foreground">Email:</span> {user.email}
            </div>
            <div>
              <span className="font-medium text-foreground">Dibuat:</span>{" "}
              {formatEpoch(user.created_at)}
            </div>
            <div>
              <span className="font-medium text-foreground">Diperbarui:</span>{" "}
              {formatEpoch(user.updated_at)}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Keamanan Akun</CardTitle>
            <CardDescription>
              Ubah password Anda secara berkala untuk menjaga keamanan.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onChangePassword} className="space-y-4 max-w-sm">
              <div className="space-y-2">
                <Label htmlFor="old-password">Password Lama</Label>
                <Input
                  id="old-password"
                  type="password"
                  autoComplete="current-password"
                  value={oldPw}
                  onChange={(e) => setOldPw(e.target.value)}
                  required
                />
              </div>
              <Separator />
              <div className="space-y-2">
                <Label htmlFor="new-password">Password Baru</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Minimal 8 karakter"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  required
                  minLength={8}
                />
              </div>
              {pwMessage && (
                <div
                  className={`rounded-md border px-3 py-2 text-xs ${
                    pwMessage.type === "ok"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300"
                      : "border-red-200 bg-red-50 text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
                  }`}
                >
                  {pwMessage.text}
                </div>
              )}
              <Button type="submit" disabled={changePw.isPending}>
                {changePw.isPending ? "Menyimpan..." : "Perbarui Password"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
