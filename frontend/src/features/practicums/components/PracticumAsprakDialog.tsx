import { useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Trash2, UserCheck, UserPlus } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { queryKeys } from "@/core/api/queryKeys"
import {
  useAsprakUsers,
  useCreateSubjectAssignmentForUser,
  useDeleteSubjectAssignment,
} from "@/features/people/api/usePeople"
import type { PracticumCourse } from "@/features/practicums/api/usePracticums"

interface PracticumAsprakDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  course: PracticumCourse | null
  /** Izin `people:asprak:manage` — tanpa itu penugasan hanya bisa dilihat. */
  canManage?: boolean
}

/**
 * Mengaitkan Asprak dengan sebuah acara praktikum.
 *
 * Penugasan yang dibuat di sini menunjuk acara katalog, jadi kode & nama
 * mata kuliah ikut diambil dari acara tersebut oleh server.
 */
export function PracticumAsprakDialog({
  open,
  onOpenChange,
  course,
  canManage = false,
}: PracticumAsprakDialogProps) {
  const queryClient = useQueryClient()
  const asprakQ = useAsprakUsers()
  const createAssignment = useCreateSubjectAssignmentForUser()
  const removeAssignment = useDeleteSubjectAssignment()

  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])
  const [className, setClassName] = useState(course?.class_names?.[0] ?? "")
  const [academicPeriod, setAcademicPeriod] = useState("")

  const asprakUsers = useMemo(() => asprakQ.data ?? [], [asprakQ.data])

  // Daftar Asprak pada katalog ikut berubah saat penugasan berubah.
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
  }

  const toggleUser = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((v) => v !== userId) : [...prev, userId],
    )
  }

  const handleAssign = async () => {
    if (!course || selectedUserIds.length === 0 || !academicPeriod.trim()) return
    for (const userId of selectedUserIds) {
      await createAssignment.mutateAsync({
        userId,
        input: {
          practicum_course_id: course.id,
          class_name: className.trim() || null,
          academic_period: academicPeriod.trim(),
        },
      })
    }
    setSelectedUserIds([])
    refresh()
  }

  const handleRemove = async (assignmentId: string) => {
    await removeAssignment.mutateAsync(assignmentId)
    refresh()
  }

  const busy = createAssignment.isPending || removeAssignment.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCheck className="h-4 w-4" />
            Asprak Pengampu
          </DialogTitle>
          <DialogDescription>
            {course
              ? `Asprak yang mengampu ${course.code} — ${course.title}.`
              : "Pilih acara praktikum."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Asprak yang sudah ditugaskan</Label>
            {course && course.asprak.length > 0 ? (
              <ul className="divide-y rounded-lg border">
                {course.asprak.map((asprak) => (
                  <li
                    key={asprak.assignment_id ?? asprak.id}
                    className="flex items-center gap-2 px-3 py-2 text-sm"
                  >
                    <div className="flex-1">
                      <div className="font-medium">{asprak.full_name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {[asprak.student_id, asprak.class_name, asprak.academic_period]
                          .filter(Boolean)
                          .join(" • ")}
                      </div>
                    </div>
                    {canManage && asprak.assignment_id ? (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => handleRemove(asprak.assignment_id as string)}
                        aria-label={`Lepas ${asprak.full_name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border px-3 py-3 text-xs text-muted-foreground">
                Belum ada Asprak yang ditugaskan untuk acara ini.
              </p>
            )}
          </div>

          {canManage ? (
            <div className="space-y-1.5 rounded-lg border p-3">
              <Label className="flex items-center gap-1.5">
                <UserPlus className="h-3.5 w-3.5" />
                Tambah Asprak
              </Label>
              <div className="space-y-1.5">
                <Label htmlFor="pa-asprak">
                  Asprak{" "}
                  <span className="text-[11px] font-normal text-muted-foreground">
                    (boleh pilih lebih dari satu)
                  </span>
                </Label>
                {asprakQ.isLoading ? (
                  <p className="rounded-lg border px-3 py-4 text-center text-xs text-muted-foreground">
                    Memuat daftar Asprak...
                  </p>
                ) : asprakUsers.length === 0 ? (
                  <p className="rounded-lg border px-3 py-4 text-center text-xs text-muted-foreground">
                    Belum ada pengguna yang memegang role Asprak.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto rounded-lg border">
                    {asprakUsers.map((user) => (
                      <label
                        key={user.user_id}
                        className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-xs last:border-b-0 hover:bg-muted/40"
                      >
                        <input
                          type="checkbox"
                          className="accent-teal-600"
                          checked={selectedUserIds.includes(user.user_id)}
                          onChange={() => toggleUser(user.user_id)}
                        />
                        <span className="flex-1 font-medium">{user.full_name}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {user.nim ?? user.email ?? ""}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                {selectedUserIds.length > 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Dipilih {selectedUserIds.length} Asprak.
                  </p>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="pa-period">Periode Akademik *</Label>
                  <Input
                    id="pa-period"
                    value={academicPeriod}
                    onChange={(e) => setAcademicPeriod(e.target.value)}
                    placeholder="2025/2026 Ganjil"
                    maxLength={30}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pa-class">Kelas</Label>
                  <Input
                    id="pa-class"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Diisi otomatis dari kelas acara"
                    maxLength={60}
                  />
                </div>
              </div>
              <Button
                size="sm"
                onClick={handleAssign}
                disabled={busy || selectedUserIds.length === 0 || !academicPeriod.trim()}
              >
                {createAssignment.isPending
                  ? "Menyimpan..."
                  : `Tugaskan${selectedUserIds.length > 1 ? ` (${selectedUserIds.length})` : ""}`}
              </Button>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
