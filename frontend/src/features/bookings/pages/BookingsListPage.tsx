import { useMemo, useState } from "react"
import { CalendarClock, Loader2, Plus, Search } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { useDebouncedValue } from "@/hooks/useDebouncedValue"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { formatDateTime } from "@/lib/format"
import {
  BOOKING_STATUS_LABEL,
  LIABILITY_STATUS_LABEL,
  useBookingSummary,
  useBookings,
  type BookingStatus,
} from "@/features/bookings/api/useBookings"
import { BookingFormDialog } from "@/features/bookings/components/BookingFormDialog"
import { BookingDetailDialog } from "@/features/bookings/components/BookingDetailDialog"

const STATUSES = Object.keys(BOOKING_STATUS_LABEL) as BookingStatus[]

export default function BookingsListPage() {
  useDocumentTitle("Peminjaman Ruang & Alat")
  const permissions = useEffectivePermissions()
  const canRead = hasPermission(permissions, ["booking:read"])
  const canCreate = hasPermission(permissions, ["booking:create"])
  const canLogistics = hasPermission(permissions, ["booking:handover_return"])
  const canCancel = hasPermission(permissions, ["booking:cancel_any"])

  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<BookingStatus | "">("")
  const [page, setPage] = useState(1)
  const debouncedSearch = useDebouncedValue(search, 350)

  const [formOpen, setFormOpen] = useState(false)
  const [formSession, setFormSession] = useState(0)
  const [detailId, setDetailId] = useState<string | null>(null)

  const bookingsQ = useBookings({
    search: debouncedSearch.trim() || undefined,
    status: status || null,
    page,
    perPage: 20,
    enabled: canRead,
  })
  const summaryQ = useBookingSummary(canRead)

  const bookings = useMemo(() => bookingsQ.data?.items ?? [], [bookingsQ.data])
  const total = bookingsQ.data?.meta?.total ?? 0
  const totalPages = bookingsQ.data?.meta?.total_pages ?? 0
  const byStatus = summaryQ.data?.by_status ?? {}
  const byLiability = summaryQ.data?.by_liability ?? {}

  const openCreate = () => {
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Peminjaman Ruang & Alat"
          subtitle="Pengajuan peminjaman multi-item anti-bentrok, check-in QR, dan logistik serah terima."
          // icon={CalendarClock}
        />
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            Anda tidak memiliki izin untuk melihat daftar peminjaman.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Peminjaman Ruang & Alat"
        subtitle="Pengajuan peminjaman multi-item anti-bentrok, check-in QR, dan logistik serah terima."
        // icon={CalendarClock}
        actions={
          canCreate ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Ajukan Peminjaman
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STATUSES.map((key) => (
          <Card key={key}>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">{BOOKING_STATUS_LABEL[key]}</CardDescription>
              <CardTitle className="text-2xl">{byStatus[key] ?? 0}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Tiket Peminjaman</CardTitle>
          <CardDescription>
            {total} tiket. Tanggungan belum selesai: {byLiability.pending ?? 0}.
          </CardDescription>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Cari kode, judul, atau peminjam..."
                className="h-8 max-w-xs pl-7"
              />
            </div>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as BookingStatus | "")
                setPage(1)
              }}
              className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="">Semua status</option>
              {STATUSES.map((key) => (
                <option key={key} value={key}>
                  {BOOKING_STATUS_LABEL[key]}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {bookingsQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat tiket peminjaman...
            </div>
          ) : bookings.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Belum ada tiket peminjaman yang cocok dengan filter.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[54rem] text-sm">
                <thead className="bg-muted/50">
                  <tr className="text-left">
                    <th className="px-3 py-2 font-medium">Kode</th>
                    <th className="px-3 py-2 font-medium">Judul</th>
                    <th className="px-3 py-2 font-medium">Ruang</th>
                    <th className="px-3 py-2 font-medium">Peminjam</th>
                    <th className="px-3 py-2 font-medium">Jadwal</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Tanggungan</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((booking) => (
                    <tr
                      key={booking.id}
                      className="cursor-pointer border-t hover:bg-muted/40"
                      onClick={() => setDetailId(booking.id)}
                    >
                      <td className="px-3 py-2 font-mono text-xs">{booking.code}</td>
                      <td className="px-3 py-2">{booking.title}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {booking.room_name ?? "—"}
                      </td>
                      <td className="px-3 py-2">
                        {booking.applicant_name}
                        {booking.applicant_id ? (
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            ({booking.applicant_id})
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {formatDateTime(booking.scheduled_start)}
                        <span className="block text-xs">
                          s.d. {formatDateTime(booking.scheduled_end)}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            booking.status === "cancelled"
                              ? "secondary"
                              : booking.status === "completed"
                                ? "outline"
                                : "default"
                          }
                        >
                          {BOOKING_STATUS_LABEL[booking.status] ?? booking.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            booking.liability_status === "pending"
                              ? "destructive"
                              : "outline"
                          }
                        >
                          {LIABILITY_STATUS_LABEL[booking.liability_status] ??
                            booking.liability_status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 pt-4 text-sm">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                Sebelumnya
              </Button>
              <span className="text-muted-foreground">
                Halaman {page} dari {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
              >
                Berikutnya
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <BookingFormDialog
        key={formSession}
        open={formOpen}
        onOpenChange={setFormOpen}
        onCreated={(id) => setDetailId(id)}
      />

      <BookingDetailDialog
        bookingId={detailId}
        open={Boolean(detailId)}
        onOpenChange={(open) => !open && setDetailId(null)}
        canLogistics={canLogistics}
        canCancel={canCancel || canCreate}
      />
    </div>
  )
}
