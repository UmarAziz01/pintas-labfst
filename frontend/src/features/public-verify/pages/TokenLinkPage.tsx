import { Navigate, useLocation } from "react-router-dom"
import NotFoundPage from "@/pages/NotFoundPage"

/**
 * Tangani URL singkat berbentuk `/token=<qr_token>`.
 *
 * React Router v7 tidak mendukung parameter parsial di dalam satu segmen
 * path, jadi bentuk ini ditangani lewat catch-all: bila path diawali
 * `token=`, token diteruskan ke halaman verifikasi; selain itu tampilkan 404.
 */
export default function TokenLinkPage() {
  const location = useLocation()
  const path = location.pathname.replace(/^\//, "")

  if (!path.startsWith("token=")) {
    return <NotFoundPage />
  }

  const token = path.slice("token=".length).trim()
  if (!token) {
    return <NotFoundPage />
  }

  return <Navigate to={`/verify/${encodeURIComponent(token)}`} replace />
}