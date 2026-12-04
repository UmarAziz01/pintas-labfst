import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { Link, useNavigate } from "react-router-dom"
import { AxiosError } from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/Spinner"
import SSOButton from "@/components/auth/SSOButton"
import { useRegister } from "@/api/hooks"
import { useAuthStore } from "@/stores/useAuthStore"
import { useAuthLayoutMeta } from "@/components/layouts/AuthLayoutContext"

const registerSchema = z.object({
  full_name: z.string().min(2, "Nama minimal 2 karakter"),
  username: z.string().min(3, "Username minimal 3 karakter").max(50),
  email: z.string().email("Format email tidak valid"),
  password: z.string().min(8, "Password minimal 8 karakter"),
})

export default function RegisterPage() {
  useAuthLayoutMeta("Buat Akun", "Daftar untuk mengakses sistem One Gate.")

  const navigate = useNavigate()
  const { setCurrentUser } = useAuthStore()
  const registerMut = useRegister()

  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { full_name: "", username: "", email: "", password: "" },
  })

  const onSubmit = async (data: z.infer<typeof registerSchema>) => {
    setServerError(null)
    try {
      const res = await registerMut.mutateAsync({
        username: data.username,
        email: data.email,
        password: data.password,
        full_name: data.full_name,
      })
      setCurrentUser(res.user)
      navigate("/dashboard", { replace: true })
    } catch (err) {
      if (err instanceof AxiosError) {
        const body = err.response?.data as { message?: string } | undefined
        setServerError(body?.message ?? "Registrasi gagal, coba lagi.")
      } else {
        setServerError("Registrasi gagal, coba lagi.")
      }
    }
  }

  const isLoading = registerMut.isPending

  return (
    <>
      {isLoading ? (
        <div className="flex justify-center py-4">
          <Spinner size="md" label="Mendaftar..." />
        </div>
      ) : (
        <>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="full_name">Nama Lengkap</Label>
              <Input id="full_name" type="text" placeholder="Umar Abdul Aziz" {...register("full_name")} />
              {errors.full_name && <p className="text-xs text-red-500">{errors.full_name.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input id="username" type="text" placeholder="aziz" {...register("username")} />
              {errors.username && <p className="text-xs text-red-500">{errors.username.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" placeholder="09010623014@uinsa.ac.id" {...register("email")} />
              {errors.email && <p className="text-xs text-red-500">{errors.email.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" placeholder="min. 8 karakter" {...register("password")} />
              {errors.password && <p className="text-xs text-red-500">{errors.password.message}</p>}
            </div>

            {serverError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
                {serverError}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={isLoading}>
              Daftar
            </Button>
          </form>

          <SSOButton />

          <p className="mt-4 text-center text-sm text-muted-foreground">
            Sudah punya akun? <Link to="/login" className="text-blue-600 hover:underline">Masuk</Link>
          </p>
        </>
      )}
    </>
  )
}