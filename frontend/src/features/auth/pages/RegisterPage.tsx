import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { Link, useNavigate } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/Spinner"
import { useAuthLayoutMeta } from "@/components/layouts/AuthLayoutContext"
import { PasswordInput } from "@/components/auth/PasswordInput"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useRegisterLocal } from "@/features/auth/api/useAuthMutations"

const registerSchema = z
  .object({
    full_name: z.string().min(2, "Nama minimal 2 karakter"),
    email: z.string().email("Format email tidak valid"),
    username: z
      .string()
      .regex(/^[a-zA-Z0-9._-]*$/, "Username hanya boleh huruf, angka, titik, underscore, atau strip")
      .optional(),
    phone: z.string().optional(),
    password: z.string().min(8, "Password minimal 8 karakter"),
    confirmPassword: z.string().min(1, "Konfirmasi password wajib diisi"),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Konfirmasi password tidak cocok",
    path: ["confirmPassword"],
  })

export default function RegisterPage() {
  const navigate = useNavigate()
  const registerMutation = useRegisterLocal()
  const [serverError, setServerError] = useState<string | null>(null)

  useAuthLayoutMeta(
    "Daftar Akun",
    "Buat akun Pintas baru. Kode organisasi/tenant dapat dimasukkan setelah masuk.",
  )

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      full_name: "",
      email: "",
      username: "",
      phone: "",
      password: "",
      confirmPassword: "",
    },
  })

  const onSubmit = async (data: z.infer<typeof registerSchema>) => {
    setServerError(null)
    try {
      await registerMutation.mutateAsync({
        full_name: data.full_name.trim(),
        email: data.email.trim(),
        username: data.username?.trim() || null,
        phone: data.phone?.trim() || null,
        password: data.password,
        member_type: "external",
      })
      navigate("/beranda", { replace: true })
    } catch (err) {
      setServerError(normalizeApiError(err).message)
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
        <div className="space-y-1.5">
          <Label htmlFor="full_name">Nama Lengkap</Label>
          <Input id="full_name" placeholder="Budi Santoso" autoComplete="name" {...register("full_name")} />
          {errors.full_name && <p className="text-xs text-red-500">{errors.full_name.message}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="nama@uinsa.ac.id"
              autoComplete="email"
              {...register("email")}
            />
            {errors.email && <p className="text-xs text-red-500">{errors.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="username">Username (Opsional)</Label>
            <Input
              id="username"
              placeholder="budi_santoso"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              {...register("username")}
            />
            {errors.username && <p className="text-xs text-red-500">{errors.username.message}</p>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="phone">No. HP / WhatsApp (Opsional)</Label>
          <Input id="phone" type="tel" placeholder="08123456789" autoComplete="tel" {...register("phone")} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <PasswordInput id="password" placeholder="Min. 8 karakter" autoComplete="new-password" {...register("password")} />
            {errors.password && <p className="text-xs text-red-500">{errors.password.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword">Konfirmasi Password</Label>
            <PasswordInput
              id="confirmPassword"
              placeholder="Ulangi password"
              autoComplete="new-password"
              {...register("confirmPassword")}
            />
            {errors.confirmPassword && (
              <p className="text-xs text-red-500">{errors.confirmPassword.message}</p>
            )}
          </div>
        </div>

        {serverError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
            {serverError}
          </div>
        )}

        <Button type="submit" className="w-full" disabled={registerMutation.isPending}>
          {registerMutation.isPending ? (
            <span className="inline-flex items-center gap-2">
              <Spinner size="sm" showDots={false} /> Mendaftarkan...
            </span>
          ) : (
            "Daftar"
          )}
        </Button>
      </form>

      <p className="text-center text-xs text-muted-foreground">
        Sudah punya akun?{" "}
        <Link to="/login" className="font-medium text-primary hover:underline">
          Masuk di sini
        </Link>
      </p>
    </div>
  )
}
