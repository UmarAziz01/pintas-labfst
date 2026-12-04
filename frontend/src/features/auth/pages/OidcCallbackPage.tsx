import { useEffect, useRef, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { Spinner } from "@/components/Spinner"
import { useAuthLayoutMeta } from "@/components/layouts/AuthLayoutContext"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useOidcCallback } from "@/features/auth/api/useAuthMutations"

export default function OidcCallbackPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const callbackMutation = useOidcCallback()
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const executedRef = useRef(false)

  useAuthLayoutMeta("SSO Callback", "Menyelesaikan autentikasi Single Sign-On...")

  useEffect(() => {
    if (executedRef.current) return
    executedRef.current = true

    const code = params.get("code")
    const state = params.get("state")
    if (!code || !state) {
      setErrorMsg("Parameter otorisasi OIDC (code/state) tidak ditemukan.")
      return
    }

    callbackMutation
      .mutateAsync({ code, state })
      .then(() => {
        navigate("/beranda", { replace: true })
      })
      .catch((err) => {
        setErrorMsg(normalizeApiError(err).message)
      })
  }, [params, callbackMutation, navigate])

  if (errorMsg) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
          {errorMsg}
        </div>
        <Link to="/login" className="block text-center text-xs font-medium text-primary hover:underline">
          Kembali ke halaman login
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center justify-center py-6 gap-3 text-sm text-muted-foreground">
      <Spinner size="md" />
      <span>Memverifikasi sesi SSO...</span>
    </div>
  )
}
