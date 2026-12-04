import { create } from "zustand"

export type FeedbackSeverity = "info" | "success" | "warning" | "error"

export interface StatusToast {
  id: string
  statusCode?: number
  title: string
  message: string
  severity: FeedbackSeverity
  createdAt: number
}

export interface InfoBanner {
  id: string
  title: string
  message: string
  severity: FeedbackSeverity
  dismissible?: boolean
}

interface FeedbackState {
  toasts: StatusToast[]
  banners: InfoBanner[]
  loadingCount: number
  loadingLabel: string | null
  pushToast: (toast: Omit<StatusToast, "id" | "createdAt">) => string
  dismissToast: (id: string) => void
  pushBanner: (banner: Omit<InfoBanner, "id"> & { id?: string }) => string
  dismissBanner: (id: string) => void
  startLoading: (label?: string) => void
  stopLoading: () => void
}

export function severityFromStatus(status?: number): FeedbackSeverity {
  if (!status) return "info"
  if (status >= 200 && status < 300) return "success"
  if (status === 409 || status === 422 || status === 400) return "warning"
  if (status >= 400) return "error"
  return "info"
}

export function labelFromStatus(status?: number): string {
  switch (status) {
    case 200:
      return "200 OK"
    case 201:
      return "201 Created"
    case 204:
      return "204 No Content"
    case 400:
      return "400 Bad Request"
    case 401:
      return "401 Unauthorized"
    case 403:
      return "403 Forbidden"
    case 404:
      return "404 Not Found"
    case 409:
      return "409 Conflict"
    case 422:
      return "422 Validation"
    case 500:
      return "500 Server Error"
    default:
      return status ? `HTTP ${status}` : "Info"
  }
}

export const useFeedbackStore = create<FeedbackState>((set) => ({
  toasts: [],
  banners: [],
  loadingCount: 0,
  loadingLabel: null,

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    set((state) => ({
      toasts: [...state.toasts.slice(-4), { ...toast, id, createdAt: Date.now() }],
    }))
    return id
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  pushBanner: (banner) => {
    const id = banner.id ?? `banner-${Date.now()}`
    set((state) => ({
      banners: [
        ...state.banners.filter((b) => b.id !== id),
        { ...banner, id, dismissible: banner.dismissible ?? true },
      ],
    }))
    return id
  },

  dismissBanner: (id) =>
    set((state) => ({
      banners: state.banners.filter((b) => b.id !== id),
    })),

  startLoading: (label) =>
    set((state) => ({
      loadingCount: state.loadingCount + 1,
      loadingLabel: label ?? state.loadingLabel ?? "Memuat data...",
    })),

  stopLoading: () =>
    set((state) => {
      const next = Math.max(0, state.loadingCount - 1)
      return {
        loadingCount: next,
        loadingLabel: next === 0 ? null : state.loadingLabel,
      }
    }),
}))
