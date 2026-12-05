import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios"
import { API_BASE_URL } from "@/core/api/client"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { getActiveTenantSlug } from "@/core/tenant/tenantResolver"
import { normalizeApiError } from "@/core/api/errorHandler"
import {
  labelFromStatus,
  severityFromStatus,
  useFeedbackStore,
} from "@/core/feedback/feedbackStore"

/**
 * Client khusus multipart/form-data.
 *
 * `apiClient` memaksa `Content-Type: application/json`; axios 1.x akan
 * mengubah FormData menjadi JSON saat header itu berisi `application/json`,
 * sehingga file tidak pernah terkirim. Instance ini tidak memasang default
 * Content-Type apa pun supaya browser yang men-set boundary multipart.
 */
export const uploadClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 300_000,
  withCredentials: true,
})

uploadClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const { accessToken, tenant } = usePintasAuthStore.getState()
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  const slug = tenant?.slug || getActiveTenantSlug()
  if (slug && !config.headers["X-Tenant-Slug"]) {
    config.headers["X-Tenant-Slug"] = slug
  }
  return config
})

uploadClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.config?.headers?.["X-Silent-Feedback"] !== "true") {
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
