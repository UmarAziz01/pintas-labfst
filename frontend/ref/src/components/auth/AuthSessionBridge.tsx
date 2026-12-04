/**
 * AuthSessionBridge — jembatan antara axios interceptor (yang mendeteksi sesi
 * expired) dengan React Query + auth store. Dipasang sekali di root App.
 *
 * Tanggung jawab saat session benar-benar expired (refresh gagal):
 *  - Bersihkan auth store (logout state lokal).
 *  - Invalidate cache TANPA menghapus entry yang sedang dalam proses fetch
 *    (qc.clear() akan me-reset useMe ke idle → React Query auto-fetch ulang
 *    → 401 lagi → loop). Kita invalidate saja.
 *  - Broadcast event logout ke tab lain.
 *  - Redirect ke /login.
 *
 * useAuthSync: dengarkan broadcast event dari tab lain (login/logout/
 * switchAccount) dan sinkronkan state lokal.
 */

import { useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { setSessionExpiredHandler } from "@/api/client"
import { useAuthStore } from "@/stores/useAuthStore"
import { useAuthSync } from "@/hooks/useAuthSync"

export function AuthSessionBridge() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { clear } = useAuthStore()

  // Daftarkan handler session-expired ke axios interceptor. Hanya sekali
  // (dependency kosong) — handler membaca state terkini via window untuk
  // menghindari re-registration yang bisa miss event.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      clear()
      // Invalidate (jangan clear!) supaya query yang sedang error (mis. useMe
      // yang barusan kena 401) TETAP di state error dan tidak auto-refetch
      // lagi — yang akan loop ke 401 lagi.
      qc.invalidateQueries()
      // Hanya redirect kalau sedang tidak di halaman publik. Rute publik
      // (form/letter) sengaja dibiarkan di sini — kalau anonymous user
      // kena 401 dari /auth/me di halaman itu, mereka BOLEH tetap tinggal;
      // UI akan mendeteksi mode anonymous tanpa memaksa login.
      if (typeof window !== "undefined") {
        const p = window.location.pathname
        const isPublic =
          p.startsWith("/login") ||
          p.startsWith("/register") ||
          p.startsWith("/reset-password") ||
          p.startsWith("/forms") ||
          p.startsWith("/letter") ||
          p.startsWith("/kiosk")
        if (!isPublic) {
          const from = p + (window.location.search ?? "")
          navigate(
            `/login${from && from !== "/" ? `?from=${encodeURIComponent(from)}` : ""}`,
            { replace: true }
          )
        }
      }
    })
  }, [clear, qc, navigate])

  // Dengarkan event broadcast dari tab lain.
  useAuthSync()

  return null
}
