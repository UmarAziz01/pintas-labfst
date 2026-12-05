/**
 * @api/client
 *
 * Axios instance + interceptor untuk:
 *  1. Auth Bearer (access_token dari FE-managed cookie).
 *  2. Auto-refresh saat access kadaluarsa (401 + ada refresh_token).
 *  3. Notifikasi sesi benar-benar expired lewat handler yang dipasang
 *     dari AuthSessionBridge (root App).
 *
 * Login/register TIDAK boleh kena refresh-otomatis (mereka sendiri boleh
 * return 401 tanpa dianggap expired). Itulah kenapa ada authApi terpisah
 * di authClient.ts.
 */

import axios, { type AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from "axios"
import { API_BASE_URL } from "./config"
import { apiService } from "./endpoints/api.service"

type SessionExpiredHandler = () => void

let sessionExpiredHandler: SessionExpiredHandler | null = null
let explicitLogout = false

export function setSessionExpiredHandler(handler: SessionExpiredHandler): void {
  sessionExpiredHandler = handler
}

export function markExplicitLogout(): void {
  explicitLogout = true
}

export function resetExplicitLogout(): void {
  explicitLogout = false
}

function triggerSessionExpired() {
  if (sessionExpiredHandler) sessionExpiredHandler()
}

let refreshingPromise: Promise<string | null> | null = null

async function doRefresh(): Promise<string | null> {
  try {
    // Tanpa body: backend memakai HttpOnly refresh cookie miliknya sendiri.
    const res = await apiService.refresh(null)
    if (res?.access_token) {
      return res.access_token
    }
    return ""
  } catch {
    return null
  }
}

/** Instance utama: pakai cookie HttpOnly, auto-refresh pada 401. */
export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  timeout: 15_000,
})

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined

    // 401 + belum retry + ada sesi cookie + bukan logout eksplisit
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !explicitLogout
    ) {
      original._retry = true
      // Serialisasi: banyak request 401 bersamaan cuma melakukan 1 refresh.
      if (!refreshingPromise) {
        refreshingPromise = doRefresh().finally(() => {
          refreshingPromise = null
        })
      }
      const newToken = await refreshingPromise
      if (newToken !== null) {
        if (newToken) {
          original.headers.set("Authorization", `Bearer ${newToken}`)
        }
        return api.request(original)
      }
      // Refresh gagal → sesi expired.
      triggerSessionExpired()
    } else if (error.response?.status === 401 && explicitLogout) {
      // Logout eksplisit — diam, jangan trigger handler.
    }

    return Promise.reject(error)
  },
)
