/**
 * @features/service-requests/lib/status
 *
 * Pemetaan status tiket ke badge visual sesuai rancangan di ref.html.
 */

import type {
  ApprovalStatus,
  LiabilityStatus,
  PickupStatus,
  RequestStatus,
  ReturnStatus,
  ServiceRequest,
} from "@/features/service-requests/api/useServiceRequests"

export interface StatusTone {
  label: string
  /** Class badge (Tailwind) — warna sesuai status. */
  className: string
  /** Class titik status yang menyala di dalam badge. */
  dotClassName?: string
}

/** Badge status pengajuan (kolom "Status Pengajuan" pada tabel tracing). */
export function approvalTone(status: ApprovalStatus): StatusTone {
  switch (status) {
    case "pending":
      return {
        label: "Pending Approval",
        className: "bg-amber-50 text-amber-800 border border-amber-200",
        dotClassName: "bg-amber-500",
      }
    case "approved":
      return {
        label: "Approved",
        className: "bg-emerald-50 text-emerald-800 border border-emerald-200",
        dotClassName: "bg-emerald-600",
      }
    case "rejected":
      return {
        label: "Rejected",
        className: "bg-rose-50 text-rose-800 border border-rose-200",
        dotClassName: "bg-rose-600",
      }
    case "cancelled":
      return {
        label: "Cancelled",
        className: "bg-zinc-100 text-zinc-600 border border-zinc-200",
      }
  }
}

/** Badge status alat (kolom "Status Alat & Tanggungan"). */
export function pickupTone(status: PickupStatus): StatusTone {
  switch (status) {
    case "not_taken":
      return {
        label: "Belum Diambil",
        className: "bg-sky-50 text-sky-800 border border-sky-200",
      }
    case "taken":
      return {
        label: "Sudah Diambil",
        className: "bg-violet-50 text-violet-800 border border-violet-200",
      }
    case "not_required":
      return {
        label: "Tanpa Alat",
        className: "bg-zinc-100 text-zinc-600 border border-zinc-200",
      }
  }
}

/** Badge status pengembalian alat. */
export function returnTone(status: ReturnStatus): StatusTone {
  switch (status) {
    case "not_returned":
      return {
        label: "Belum Dikembalikan",
        className: "bg-sky-50 text-sky-800 border border-sky-200",
      }
    case "returned_complete":
      return {
        label: "Dikembalikan Lengkap",
        className: "bg-emerald-50 text-emerald-800 border border-emerald-200",
      }
    case "returned_incomplete":
      return {
        label: "Dikembalikan Belum Lengkap",
        className: "bg-rose-50 text-rose-800 border border-rose-200",
      }
  }
}

/** Badge tanggungan pemohon. */
export function liabilityTone(status: LiabilityStatus): StatusTone {
  switch (status) {
    case "none":
    case "complete":
      return {
        label: "Komplit",
        className: "bg-emerald-50 text-emerald-700 border border-emerald-200",
      }
    case "pending":
      return {
        label: "Tidak Komplit",
        className: "bg-rose-50 text-rose-700 border border-rose-200",
      }
  }
}

/** Label ringkas status alat untuk kolom tabel. */
export function toolStatusText(request: ServiceRequest): string {
  if (request.items.length === 0) return "Tanpa Alat"
  if (request.pickup_status === "not_taken") return "Belum Diambil"
  return returnTone(request.return_status).label
}

/** Label status tiket terakhir (untuk timeline publik). */
export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  submitted: "Diajukan",
  pending_approval: "Menunggu Persetujuan",
  approved: "Disetujui",
  picked_up: "Alat Diserahterimakan",
  returned: "Alat Dikembalikan",
  closed: "Selesai",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
}
