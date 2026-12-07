import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { getActiveTenantSlug } from "@/core/tenant/tenantResolver"
import { normalizeApiError } from "@/core/api/errorHandler"
import {
  labelFromStatus,
  severityFromStatus,
  useFeedbackStore,
} from "@/core/feedback/feedbackStore"

const rawBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim()
// In dev, relative `/api/v1` goes through Vite's `/api` proxy (see vite.config.ts)
export const API_BASE_URL =
  rawBaseUrl && rawBaseUrl.length > 0 ? rawBaseUrl.replace(/\/+$/, "") : "/api/v1"

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  // Auth token disimpan sebagai HttpOnly cookie backend, jadi browser yang
  // mengirimnya otomatis. Wajib agar cookie ikut pada request lintas origin.
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
})

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const { accessToken, tenant, activeDepartment } = usePintasAuthStore.getState()
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  const isAuthFlow =
    config.url?.includes("/auth/login") ||
    config.url?.includes("/auth/register") ||
    config.url?.includes("/auth/refresh")

  if (!isAuthFlow) {
    const slug = tenant?.slug || getActiveTenantSlug()
    if (slug && !config.headers["X-Tenant-Slug"]) {
      config.headers["X-Tenant-Slug"] = slug
    }
    if (activeDepartment?.path && !config.headers["X-Org-Unit-Path"]) {
      config.headers["X-Org-Unit-Path"] = activeDepartment.path
    }
  }
  return config
})

let refreshPromise: Promise<string | null> | null = null

async function tryRefreshAccessToken(): Promise<string | null> {
  const { refreshToken, setTokens, clearSession } = usePintasAuthStore.getState()
  const body = refreshToken ? { refresh_token: refreshToken } : {}
  try {
    const resp = await axios.post(`${API_BASE_URL}/auth/refresh`, body, {
      withCredentials: true,
    })
    const data = resp.data?.data
    if (data?.access_token && data?.refresh_token) {
      setTokens(data.access_token, data.refresh_token)
      return data.access_token as string
    }
    // Token tidak dikembalikan (mode cookie-only):-andalkan cookie baru.
    return ""
  } catch {
    clearSession()
    return null
  }
}

apiClient.interceptors.response.use(
  (response) => {
    const method = response.config.method?.toUpperCase()
    const silent =
      response.config.headers?.["X-Silent-Feedback"] === "true" ||
      response.config.url?.includes("/auth/refresh") ||
      response.config.url?.includes("/auth/preferences")

    if (!silent && method && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      const serverMsg = (response.data as { message?: string } | undefined)?.message
      useFeedbackStore.getState().pushToast({
        statusCode: response.status,
        severity: severityFromStatus(response.status),
        title: labelFromStatus(response.status),
        message: serverMsg || "Permintaan berhasil diproses.",
      })
    }
    return response
  },
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined
    const isAuthEndpoint =
      original?.url?.includes("/auth/login") ||
      original?.url?.includes("/auth/register") ||
      original?.url?.includes("/auth/refresh")
    // Dicek sebelum percobaan refresh: clearSession() di tryRefreshAccessToken()
    // mengosongkan token, sehingga "punya token" harus dicatat lebih dulu.
    const hadToken = Boolean(usePintasAuthStore.getState().accessToken)

    if (error.response?.status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true
      if (!refreshPromise) {
        refreshPromise = tryRefreshAccessToken().finally(() => {
          refreshPromise = null
        })
      }
      const newToken = await refreshPromise
      if (newToken !== null) {
        // Token kosong = refresh sukses lewat cookie HttpOnly; retry cukup
        // dengan cookie baru tanpa header tambahan.
        if (newToken) {
          original.headers.Authorization = `Bearer ${newToken}`
        }
        return apiClient(original)
      }
    }

    // Probe sesi (GET /auth/me, POST /auth/refresh) boleh 401 saat pengunjung
    // anonim. Kegagalan ini bukan error yang perlu dilihat user — cukup
    // terlihat di tab Network. User yang sudah punya token tetap melihat
    // toast, karena saat itu 401 berarti sesinya benar-benar expired.
    const isMeProbe =
      original?.method?.toLowerCase() === "get" && original?.url?.includes("/auth/me")
    const isRefreshProbe = original?.url?.includes("/auth/refresh")
    const isSessionProbe =
      error.response?.status === 401 && !hadToken && (isMeProbe || isRefreshProbe)

    const silent =
      original?.headers?.["X-Silent-Feedback"] === "true" || isSessionProbe
    if (!silent) {
      const norm = normalizeApiError(error)
      useFeedbackStore.getState().pushToast({
        statusCode: norm.status,
        severity: severityFromStatus(norm.status),
        title: labelFromStatus(norm.status),
        message: norm.message,
      })
    }
    return Promise.reject(error)
  },
)
