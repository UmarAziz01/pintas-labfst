import { AxiosError } from "axios"

export interface NormalizedApiError {
  status: number
  errorCode: string
  message: string
  details?: unknown
}

export function normalizeApiError(error: unknown): NormalizedApiError {
  if (error instanceof AxiosError) {
    const status = error.response?.status ?? 500
    const data = error.response?.data as
      | {
          message?: string
          detail?: string | Array<{ msg?: string; loc?: unknown[] }>
          error_code?: string
          details?: unknown
        }
      | undefined

    if (status === 422 && Array.isArray(data?.detail)) {
      const firstMsg = data.detail[0]?.msg ?? "Validasi input gagal."
      return {
        status,
        errorCode: "VALIDATION_ERROR",
        message: firstMsg,
        details: data.detail,
      }
    }

    const message =
      (typeof data?.message === "string" && data.message) ||
      (typeof data?.detail === "string" && data.detail) ||
      error.message ||
      "Terjadi kesalahan pada server."

    return {
      status,
      errorCode: data?.error_code ?? `HTTP_${status}`,
      message,
      details: data?.details,
    }
  }

  if (error instanceof Error) {
    return {
      status: 500,
      errorCode: "CLIENT_ERROR",
      message: error.message,
    }
  }

  return {
    status: 500,
    errorCode: "UNKNOWN_ERROR",
    message: "Terjadi kesalahan yang tidak diketahui.",
  }
}
