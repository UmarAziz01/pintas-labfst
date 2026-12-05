import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { KeyRound } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/Spinner"
import { useAuthLayoutMeta } from "@/components/layouts/AuthLayoutContext"
import { PasswordInput } from "@/components/auth/PasswordInput"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useLoginLocal, useSsoAuthorize } from "@/features/auth/api/useAuthMutations"

const loginSchema = z.object({
  identifier: z.string().min(1, "Email atau username tidak boleh kosong"),
  password: z.string().min(1, "Password tidak boleh kosong"),
})

export default function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const isAddingAccount = searchParams.get("addAccount") === "1"

  const loginMutation = useLoginLocal()
  const ssoMutation = useSsoAuthorize()
  const [serverError, setServerError] = useState<string | null>(null)

  useAuthLayoutMeta(
    isAddingAccount ? "Tambah Akun" : "Masuk",
    isAddingAccount
      ? "Masuk dengan akun lain untuk berpindah antar akun dari sidebar."
      : "Masukkan email atau username Anda untuk melanjutkan.",
  )

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      identifier: searchParams.get("identifier") ?? "",
      password: "",
    },
  })

  const onSubmit = async (data: z.infer<typeof loginSchema>) => {
    setServerError(null)
    try {
      await loginMutation.mutateAsync({
        identifier: data.identifier.trim(),
        password: data.password,
      })
      navigate("/beranda", { replace: true })
    } catch (err) {
      setServerError(normalizeApiError(err).message)
    }
  }

  const handleSsoLogin = async () => {
    setServerError(null)
    try {
      const res = await ssoMutation.mutateAsync(undefined)
      window.location.href = res.authorization_url
    } catch (err) {
      setServerError(normalizeApiError(err).message)
    }
  }

  const isLoading = loginMutation.isPending || ssoMutation.isPending

  return (
    <div className="space-y-4">
      {isAddingAccount && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/40 dark:bg-blue-950/30 dark:text-blue-300 flex items-center justify-between gap-2">
          <span>Menambahkan akun baru. Sesi akun sebelumnya tetap tersimpan.</span>
          <Link to="/beranda" className="font-semibold underline shrink-0">
            Batal
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="identifier">Email atau Username</Label>
          <Input
            id="identifier"
            type="text"
            placeholder="sinflab@gmail.com atau sinflab"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            {...register("identifier")}
          />
          {errors.identifier && (
            <p className="text-xs text-red-500">{errors.identifier.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-xs text-primary hover:underline">
              Lupa password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            placeholder="••••••••"
            autoComplete="current-password"
            className={errors.password ? "border-red-500 focus-visible:ring-red-500/30" : ""}
            {...register("password")}
          />
          {errors.password && (
            <p className="text-xs text-red-500">{errors.password.message}</p>
          )}
        </div>

        {serverError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
            {serverError}
          </div>
        )}

        <Button type="submit" className="w-full" disabled={isLoading}>
          {loginMutation.isPending ? (
            <span className="inline-flex items-center gap-2">
              <Spinner size="sm" showDots={false} /> Memproses...
            </span>
          ) : (
            "Masuk"
          )}
        </Button>
      </form>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">Atau</span>
        </div>
      </div>

      <Button
        type="button"
        variant="outline"
        className="w-full gap-2"
        onClick={handleSsoLogin}
        disabled={isLoading}
      >
        <KeyRound className="h-4 w-4" />
        Login dengan SSO Kampus
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        Belum punya akun?{" "}
        <Link to="/register" className="font-medium text-primary hover:underline">
          Daftar sekarang
        </Link>
      </p>
    </div>
  )
}
