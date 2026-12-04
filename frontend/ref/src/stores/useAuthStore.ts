/**
 * useAuthStore — auth state FE, BERSIH dari token.
 *
 * Backend menyimpan access & refresh token sebagai HttpOnly cookie sehingga
 * JavaScript FE TIDAK PERNAH menyentuh token. Store ini menyimpan:
 *
 *  - `user`           : AuthUser akun yang sedang aktif (untuk UI).
 *  - `savedAccounts`  : daftar akun yang pernah login di browser ini
 *                       (untuk dropdown "Ganti Akun Terdaftar"). Disimpan
 *                       ke localStorage agar persisten.
 *
 * Setiap login sukses memanggil `setCurrentUser(user)` agar user baru masuk
 * ke daftar dan ter-deduplikasi.
 *
 * ## Multi-account switching (cookie-based)
 *
 * Backend menggunakan tiga cookie:
 *  - `onegate_at`           : HttpOnly access token untuk akun aktif.
 *  - `onegate_rt_<id>`      : HttpOnly refresh token per akun (persistent).
 *  - `active_account_id`   : NON-HttpOnly, penanda akun aktif. JS-readable.
 *
 * Untuk switch akun TANPA input password:
 *  1. FE tulis cookie `active_account_id = <target_id>` via document.cookie.
 *  2. FE panggil POST /api/v1/auth/refresh → backend baca refresh cookie
 *     sesuai `active_account_id`, rotasi, set access cookie baru.
 *  3. FE refetch /me untuk dapat data akun target.
 *
 * Implementasi switch ada di helper `switchActiveAccount(accountID)` di
 * bawah dan dipakai dari `Sidebar.handleSwitchAccount`.
 *
 * Karena semua cookie krusial HttpOnly, serangan XSS TIDAK bisa meniru
 * switch ke akun lain — kecuali attacker bisa write `active_account_id`
 * (mereka bisa, tapi tanpa refresh cookie akun target yang valid, backend
 * tetap return 401).
 */

import { useCallback, useEffect, useState } from "react"
import type { AuthUser } from "@/api/endpoints/api.service"
import { authBroadcaster } from "@/stores/authBroadcaster"

const USER_KEY = "onegate_current_user"
const SAVED_KEY = "onegate_saved_accounts"
export const ACTIVE_ACCOUNT_COOKIE = "active_account_id"

function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function persistJson(key: string, value: unknown) {
  if (value === null || value === undefined) {
    localStorage.removeItem(key)
    return
  }
  localStorage.setItem(key, JSON.stringify(value))
}

function loadUserFromStorage(): AuthUser | null {
  return loadJson<AuthUser>(USER_KEY)
}

function loadSavedAccounts(): AuthUser[] {
  const raw = loadJson<AuthUser[]>(SAVED_KEY)
  return Array.isArray(raw) ? raw : []
}

// Cookie name hanya boleh mengandung alfanumerik, dash, underscore —
// sanitize untuk mencegah injection via localStorage yang compromised.
function sanitizeAccountID(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "")
}

function setActiveAccountCookie(accountID: string): void {
  if (typeof document === "undefined") return
  const safe = sanitizeAccountID(accountID)
  if (!safe) return
  // 7 hari = sama dengan refresh lifetime backend.
  const maxAge = 7 * 24 * 60 * 60
  document.cookie = `${ACTIVE_ACCOUNT_COOKIE}=${safe}; Path=/; Max-Age=${maxAge}; SameSite=Lax`
}

function clearActiveAccountCookie(): void {
  if (typeof document === "undefined") return
  document.cookie = `${ACTIVE_ACCOUNT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

export function useAuthStore() {
  const [user, setUser] = useState<AuthUser | null>(() => loadUserFromStorage())
  const [savedAccounts, setSavedAccounts] = useState<AuthUser[]>(() => loadSavedAccounts())

  useEffect(() => {
    persistJson(USER_KEY, user)
  }, [user])

  useEffect(() => {
    persistJson(SAVED_KEY, savedAccounts)
  }, [savedAccounts])

  // Set akun aktif + otomatis masuk ke daftar saved (dedup by id, paling baru di depan).
  // Backend juga set cookie active_account_id di response Set-Cookie, tapi FE
  // mirror di sini agar store tetap konsisten kalau cookie gagal di-parse.
  const setCurrentUser = useCallback((u: AuthUser) => {
    setUser(u)
    setSavedAccounts((prev) => {
      const without = prev.filter((a) => a.id !== u.id)
      return [u, ...without]
    })
    setActiveAccountCookie(u.id)
    // Broadcast ke tab lain agar tab yang sebelumnya belum login ikut
    // menganggap user ini sudah authenticated dan trigger refetch /me.
    authBroadcaster.publish({ type: "login", userId: u.id, ts: Date.now() })
  }, [])

  // Hapus akun dari daftar saved (dipakai saat user ingin "Lupakan akun ini").
  const removeSavedAccount = useCallback((id: string) => {
    setSavedAccounts((prev) => prev.filter((a) => a.id !== id))
    if (user?.id === id) {
      setUser(null)
      clearActiveAccountCookie()
    }
  }, [user?.id])

  const updateUser = useCallback((u: AuthUser) => {
    setUser(u)
    setSavedAccounts((prev) => prev.map((a) => (a.id === u.id ? u : a)))
    authBroadcaster.publish({ type: "switchAccount", userId: u.id, ts: Date.now() })
  }, [])

  // Dipakai saat logout — HANYA hapus akun aktif dari state, JANGAN hapus
  // savedAccounts (supaya user bisa switch balik tanpa registrasi).
  const clear = useCallback(() => {
    setUser(null)
    clearActiveAccountCookie()
    authBroadcaster.publish({ type: "logout", ts: Date.now() })
  }, [])

  // Switch akun = update cookie active_account_id. Caller (Sidebar) kemudian
  // memanggil /auth/refresh agar backend menukar access token ke akun target.
  const switchActiveAccount = useCallback((accountID: string) => {
    setActiveAccountCookie(accountID)
  }, [])

  return {
    user,
    savedAccounts,
    isAuthenticated: !!user,
    setCurrentUser,
    removeSavedAccount,
    clear,
    updateUser,
    switchActiveAccount,
  }
}
