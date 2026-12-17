import { useState } from "react"
import { useNavigate, useSearchParams, Link } from "react-router-dom"
import { Lock, CheckCircle2, ShieldCheck } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { apiClient } from "@/core/api/client"
import { normalizeApiError } from "@/core/api/errorHandler"

export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [email, setEmail] = useState(searchParams.get("email") || "")
  // Token pemulihan dikirim lewat email; link di dalam email sudah membawa
  // parameter `token` sehingga form bisa langsung terisi.
  const [token, setToken] = useState(searchParams.get("token") || "")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    if (newPassword !== confirmPassword) {
      setErrorMsg("Konfirmasi password tidak cocok")
      return
    }

    if (newPassword.length < 8) {
      setErrorMsg("Password minimal harus 8 karakter")
      return
    }

    if (!token.trim()) {
      setErrorMsg("Kode pemulihan tidak boleh kosong")
      return
    }

    setLoading(true)

    try {
      await apiClient.post("/auth/reset-password", {
        token: token.trim(),
        new_password: newPassword,
        email: email.trim() || undefined,
      })

      setSuccess(true)
      setTimeout(() => navigate("/login"), 2500)
    } catch (err) {
      setErrorMsg(normalizeApiError(err).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-muted/20">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Setel Ulang Password</CardTitle>
          <CardDescription>
            Masukkan kode pemulihan dari email dan buat kata sandi baru untuk akun Anda.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {success ? (
            <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 p-4 text-center space-y-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <p className="text-sm font-medium text-emerald-800 dark:text-emerald-200">
                Password berhasil diubah!
              </p>
              <p className="text-xs text-muted-foreground">Mengalihkan ke halaman login...</p>
            </div>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              {errorMsg && (
                <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive">
                  {errorMsg}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="token">Kode Pemulihan</Label>
                <Input
                  id="token"
                  type="text"
                  placeholder="Kode dari email pemulihan password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="font-mono text-xs"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="newPassword">Password Baru</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="newPassword"
                    type="password"
                    placeholder="Minimal 8 karakter"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirmPassword">Konfirmasi Password Baru</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="confirmPassword"
                    type="password"
                    placeholder="Ulangi password baru"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Menyimpan..." : "Simpan Password Baru"}
              </Button>
            </form>
          )}
        </CardContent>
        <CardFooter className="justify-center border-t py-4 text-xs text-muted-foreground">
          Batal dan kembali ke{" "}
          <Link to="/login" className="ml-1 text-primary hover:underline font-medium">
            Login
          </Link>
        </CardFooter>
      </Card>
    </div>
  )
}
