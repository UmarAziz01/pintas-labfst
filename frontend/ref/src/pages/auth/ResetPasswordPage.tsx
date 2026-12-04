import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { Link } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/Spinner"
import { useAuthLayoutMeta } from "@/components/layouts/AuthLayoutContext"

const resetSchema = z.object({
  email: z.string().email("Format email tidak valid"),
})

export default function ResetPasswordPage() {
  useAuthLayoutMeta("Reset Password", "Masukkan email Anda untuk mengatur ulang sandi.")

  const [submitted, setSubmitted] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
  })

  const onSubmit = async () => {
    setIsLoading(true)
    // TODO: hubungkan ke endpoint reset password backend bila sudah tersedia.
    await new Promise((r) => setTimeout(r, 600))
    setSubmitted(true)
    setIsLoading(false)
  }

  return (
    <>
      {isLoading ? (
        <div className="flex justify-center py-4">
          <Spinner size="md" label="Mengirim tautan..." />
        </div>
      ) : submitted ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-3 text-xs text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
          Jika email terdaftar, tautan reset akan dikirim. Cek inbox Anda.
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email Terdaftar</Label>
            <Input id="email" type="email" placeholder="09010623014@uinsa.ac.id" {...register("email")} />
            {errors.email && <p className="text-xs text-red-500">{errors.email.message}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={isLoading}>
            Kirim Tautan Reset
          </Button>
        </form>
      )}

      <p className="mt-4 text-center text-sm text-muted-foreground">
        Ingat password? <Link to="/login" className="text-blue-600 hover:underline">Kembali ke Login</Link>
      </p>
    </>
  )
}