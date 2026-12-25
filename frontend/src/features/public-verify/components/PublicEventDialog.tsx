import { Ban, CalendarClock, Clock, MapPin, Tag, Users } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import type { PublicCalendarEvent } from "@/features/public-verify/api/usePublicVerify"
import { formatDate } from "@/features/service-requests/lib/format"
import { jamEvent } from "@/features/public-verify/lib/calendar"

interface PublicEventDialogProps {
  event: PublicCalendarEvent | null
  onOpenChange: (open: boolean) => void
}

/** Dialog detail acara kalender publik: waktu, ruang, unit, dan status. */
export function PublicEventDialog({ event, onOpenChange }: PublicEventDialogProps) {
  return (
    <Dialog open={event !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        {event && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {event.kind === "blocked" ? (
                  <Ban className="h-4 w-4" />
                ) : (
                  <CalendarClock className="h-4 w-4" />
                )}
                {event.title}
              </DialogTitle>
              <DialogDescription>{formatDate(event.date)}</DialogDescription>
            </DialogHeader>

            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <div className="font-medium">
                    {jamEvent(event.start)} – {jamEvent(event.end)} WIB
                  </div>
                  <div className="text-xs text-muted-foreground">Jam pemakaian ruang</div>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <div className="font-medium">
                    {event.room_code} — {event.room_name}
                  </div>
                  <div className="text-xs text-muted-foreground">Ruang laboratorium</div>
                </div>
              </div>

              {event.service_label && (
                <div className="flex items-start gap-2">
                  <Tag className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div>
                    <div className="font-medium">{event.service_label}</div>
                    <div className="text-xs text-muted-foreground">Jenis peminjaman ruang</div>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: event.color_hex ?? "#a1a1aa" }}
                    />
                    <span className="font-medium">
                      {event.org_unit_name ?? "Tanpa unit organizer"}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {event.org_unit_type ?? "Program Studi"}
                  </div>
                </div>
              </div>

              {event.kind === "booking" && (
                <div className="rounded-lg border p-3">
                  <div className="text-xs font-medium text-muted-foreground">
                    Peminjam ruang
                  </div>
                  <div className="mt-1 font-medium">{event.applicant_name ?? "—"}</div>
                  <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {event.applicant_id && (
                      <div className="flex gap-2">
                        <dt className="w-20 shrink-0">NIM</dt>
                        <dd className="text-foreground">{event.applicant_id}</dd>
                      </div>
                    )}
                    {event.applicant_org && (
                      <div className="flex gap-2">
                        <dt className="w-20 shrink-0">Asal</dt>
                        <dd className="text-foreground">{event.applicant_org}</dd>
                      </div>
                    )}
                    {event.applicant_email && (
                      <div className="flex gap-2">
                        <dt className="w-20 shrink-0">Email</dt>
                        <dd className="text-foreground break-all">
                          {event.applicant_email}
                        </dd>
                      </div>
                    )}
                    {event.applicant_phone && (
                      <div className="flex gap-2">
                        <dt className="w-20 shrink-0">No. Telp</dt>
                        <dd className="text-foreground">{event.applicant_phone}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              )}

              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Status</span>
                {event.kind === "blocked" ? (
                  <Badge variant="outline" className="gap-1">
                    <Ban className="h-3 w-3" />
                    Ruang diblokir
                  </Badge>
                ) : (
                  <Badge variant="secondary">{event.status}</Badge>
                )}
              </div>

              {event.notes && (
                <div className="rounded-lg border p-3 text-xs text-muted-foreground">
                  {event.notes}
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
