import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { AxiosError } from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/Spinner"
import SSOButton from "@/components/auth/SSOButton"
import { useLogin, useMe } from "@/api/hooks"
import { useAuthStore } from "@/stores/useAuthStore"
import { useAuthLayoutMeta } from "@/components/layouts/AuthLayoutContext"

const loginSchema = z.object({
  identifier: z.string().min(3, "Minimal 3 karakter"),
  password: z.string().min(1, "Password tidak boleh kosong"),
})

// safeNext normalizes a "return to" URL. We accept either a path (must
// start with "/" but not "//" — that would be a protocol-relative URL
// pointing at an attacker-controlled origin) or fall back to /dashboard.
// This is a small but important security guard: if `?from=` is ever
// rendered from an untrusted source (e.g. an email link) we never let
// it bounce the user to an external site after they sign in.
function safeNext(raw: string | null | undefined): string {
  if (!raw) return "/dashboard"
  if (!raw.startsWith("/")) return "/dashboard"
  if (raw.startsWith("//")) return "/dashboard"
  return raw
}

export default function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  // `from` resolution: ProtectedRoute passes it via `state.from`
  // (router state, not URL); AuthSessionBridge / FAB shortcuts pass it
  // via `?from=...` (URL search). Either is fine, we just want the path.
  const fromQuery = searchParams.get("from") ?? searchParams.get("next")
  const fromState = (location.state as { from?: string } | null)?.from
  const fromPath = safeNext(fromState ?? fromQuery)
  const { setCurrentUser, user: storedUser } = useAuthStore()
  const login = useLogin()
  // Probe sesi aktif via /auth/me. Kalau backend bilang user valid dan
  // kita TIDAK sedang dalam mode addAccount/switchTo, langsung tendang ke
  // /dashboard — tidak perlu form login lagi.
  //
  // Skip /auth/me kalau store sudah kosong: kita YAKIN tidak ada sesi
  // (baru logout, fresh install tanpa localStorage, atau cross-tab logout
  // broadcast sudah clear store). Tidak perlu network call untuk
  // memverifikasi hal yang sudah pasti — langsung render form.
  const modeAddOrSwitch = searchParams.get("addAccount") === "1" || !!searchParams.get("switchTo")
  const skipMe = modeAddOrSwitch || !storedUser
  const meQ = useMe({ skip: skipMe })

  // Mode "tambah akun lain" dipicu dari sidebar dengan query ?addAccount=1.
  // Pada mode ini, kita TIDAK auto-redirect ke /dashboard kalau user ternyata
  // sudah login — user eksplisit mau login akun kedua.
  const addAccountMode = searchParams.get("addAccount") === "1"
  const switchToName = searchParams.get("switchTo")

  const [serverError, setServerError] = useState<string | null>(null)
  const [pageHint, setPageHint] = useState<string | null>(null)

  useEffect(() => {
    if (addAccountMode) {
      setPageHint("Login akun tambahan. Akun yang sedang aktif akan tetap tersimpan di daftar ganti akun.")
    } else if (switchToName) {
      setPageHint(`Login sebagai "${switchToName}". Setelah berhasil, akun sebelumnya tetap tersimpan di daftar ganti akun.`)
    } else {
      setPageHint(null)
    }
  }, [addAccountMode, switchToName])

  // Judul & deskripsi dikirim ke AuthLayoutRoute yang persisten lintas
  // halaman. Dipanggil tanpa syarat (aturan Hooks) — nilainya sendiri
  // tetap dinamis mengikuti mode addAccount/switchTo dan status sesi.
  const layoutTitle = addAccountMode ? "Tambah Akun Lain" : "Login"
  const layoutDescription =
    skipMe
      ? pageHint ?? "Masukkan akun Anda untuk melanjutkan."
      : meQ.isLoading
        ? "Memeriksa sesi..."
        : pageHint ?? "Masukkan akun Anda untuk melanjutkan."
  useAuthLayoutMeta(layoutTitle, layoutDescription)

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  })

  // Prefill identifier saat mode switchTo (nama akun digunakan sebagai hint).
  useEffect(() => {
    if (switchToName) setValue("identifier", switchToName)
  }, [switchToName, setValue])

  const onSubmit = async (data: z.infer<typeof loginSchema>) => {
    setServerError(null)
    try {
      const res = await login.mutateAsync({ identifier: data.identifier, password: data.password })
      // Backend set HttpOnly cookie otomatis lewat response Set-Cookie.
      // FE cukup pegang data user untuk UI; token tidak pernah disentuh JS.
      // pushAccount otomatis menyimpan user ke savedAccounts (lihat useAuthStore).
      setCurrentUser(res.user)
      navigate(fromPath, { replace: true })
    } catch (err) {
      if (err instanceof AxiosError) {
        const body = err.response?.data as { message?: string } | undefined
        setServerError(body?.message ?? "Login gagal, coba lagi.")
      } else {
        setServerError("Login gagal, coba lagi.")
      }
    }
  }

  const isLoading = login.isPending

  const loginForm = (
    <>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="identifier">Username atau Email</Label>
          <Input id="identifier" type="text" placeholder="aziz atau 09010623014@uinsa.ac.id" {...register("identifier")} />
          {errors.identifier && <p className="text-xs text-red-500">{errors.identifier.message}</p>}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/reset-password" className="text-xs text-blue-600 hover:underline">Lupa password?</Link>
          </div>
          <Input id="password" type="password" placeholder="••••••••" {...register("password")} />
          {errors.password && <p className="text-xs text-red-500">{errors.password.message}</p>}
        </div>

        {serverError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
            {serverError}
          </div>
        )}

        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading ? (
            <span className="inline-flex items-center gap-2">
              <Spinner size="sm" showDots={false} />
              Memproses...
            </span>
          ) : addAccountMode ? (
            "Tambah Akun"
          ) : (
            "Masuk"
          )}
        </Button>
      </form>

      <SSOButton />

      <p className="mt-4 text-center text-sm text-muted-foreground">
        Belum punya akun? <Link to="/register" className="text-blue-600 hover:underline">Daftar</Link>
      </p>
    </>
  )

  // Kalau kita YAKIN tidak ada sesi (store kosong dan bukan mode
  // addAccount/switchTo), langsung render form — tidak ada spinner, tidak
  // ada network call. Sama untuk mode addAccount/switchTo: kita ingin
  // form selalu tampil, bukan redirect ke /dashboard.
  if (skipMe) {
    return loginForm
  }

  // Sesi masih dicek — tampilkan spinner.
  if (meQ.isLoading) {
    return (
      <div className="flex justify-center py-4">
        <Spinner size="md" label="Memeriksa sesi..." />
      </div>
    )
  }

  // Sesi aktif terdeteksi dan kita TIDAK dalam mode addAccount/switchTo —
  // langsung redirect ke URL asal (kalau ada) atau /dashboard.
  if (!addAccountMode && !switchToName && meQ.data?.user) {
    return <Navigate to={fromPath} replace />
  }

  return loginForm
}