import { useMemo, useState } from "react"
import { FlaskConical, UserCheck } from "lucide-react"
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
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  useCreatePracticumCourse,
  useSupervisorCandidates,
  useUpdatePracticumCourse,
  type PracticumCourse,
  type StudyProgram,
} from "@/features/practicums/api/usePracticums"

interface PracticumCourseFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  course: PracticumCourse | null
  studyPrograms: StudyProgram[]
  defaultStudyProgramId?: string | null
}

export function PracticumCourseFormDialog({
  open,
  onOpenChange,
  course,
  studyPrograms,
  defaultStudyProgramId,
}: PracticumCourseFormDialogProps) {
  const create = useCreatePracticumCourse()
  const update = useUpdatePracticumCourse()
  const candidatesQ = useSupervisorCandidates(open)

  const [code, setCode] = useState(course?.code ?? "")
  const [title, setTitle] = useState(course?.title ?? "")
  const [studyProgramId, setStudyProgramId] = useState(
    course?.study_program_id ?? defaultStudyProgramId ?? "",
  )
  const [description, setDescription] = useState(course?.description ?? "")
  const [isActive, setIsActive] = useState(course?.is_active ?? true)
  const [supervisorIds, setSupervisorIds] = useState<string[]>(
    course?.supervisors.map((s) => s.id) ?? [],
  )

  const candidates = useMemo(() => candidatesQ.data ?? [], [candidatesQ.data])

  const programOptions = useMemo(
    () =>
      studyPrograms.map((p) => ({
        value: p.id,
        label: p.name,
        description: p.code,
      })),
    [studyPrograms],
  )

  const toggleSupervisor = (id: string) => {
    setSupervisorIds((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
    )
  }

  const handleSubmit = async () => {
    if (!code.trim() || !title.trim() || !studyProgramId) return
    const payload = {
      code: code.trim(),
      title: title.trim(),
      study_program_id: studyProgramId,
      description: description.trim() || null,
      supervisor_user_ids: supervisorIds,
      is_active: isActive,
    }
    if (course) {
      await update.mutateAsync({ id: course.id, payload })
    } else {
      await create.mutateAsync(payload)
    }
    onOpenChange(false)
  }

  const busy = create.isPending || update.isPending
  const selectedLabels = useMemo(() => {
    const map = new Map(candidates.map((c) => [c.id, c.full_name]))
    return supervisorIds
      .map((id) => map.get(id) ?? course?.supervisors.find((s) => s.id === id)?.full_name)
      .filter((v): v is string => Boolean(v))
  }, [candidates, supervisorIds, course])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4" />
            {course ? "Ubah Acara Praktikum" : "Tambah Acara Praktikum"}
          </DialogTitle>
          <DialogDescription>
            Acara praktikum menempel pada satu program studi praktikum. Dosen pembimbing
            boleh lebih dari satu.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pc-code">Kode</Label>
              <Input
                id="pc-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="PRAK-TEORI-01"
                maxLength={40}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-program">Program Studi Praktikum *</Label>
              <select
                id="pc-program"
                value={studyProgramId}
                onChange={(e) => setStudyProgramId(e.target.value)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                <option value="">— pilih program studi —</option>
                {programOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pc-title">Judul Acara *</Label>
            <Input
              id="pc-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Praktikum Pemrograman Dasar"
              maxLength={200}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pc-desc">Deskripsi</Label>
            <Textarea
              id="pc-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Opsional"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5" />
              Dosen Pembimbing
            </Label>
            <div className="max-h-48 overflow-y-auto rounded-lg border">
              {candidatesQ.isLoading ? (
                <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                  Memuat anggota tenant...
                </p>
              ) : candidates.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                  Belum ada anggota tenant yang bisa dipilih.
                </p>
              ) : (
                candidates.map((candidate) => (
                  <label
                    key={candidate.id}
                    className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-xs last:border-b-0 hover:bg-muted/40"
                  >
                    <input
                      type="checkbox"
                      className="accent-teal-600"
                      checked={supervisorIds.includes(candidate.id)}
                      onChange={() => toggleSupervisor(candidate.id)}
                    />
                    <span className="flex-1 font-medium">{candidate.full_name}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {candidate.email}
                    </span>
                  </label>
                ))
              )}
            </div>
            {selectedLabels.length > 0 ? (
              <p className="text-[11px] text-muted-foreground">
                Dipilih: {selectedLabels.join(", ")}
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-between rounded-lg border px-3 py-2">
            <div>
              <Label htmlFor="pc-active">Aktif</Label>
              <p className="text-xs text-muted-foreground">
                Acara nonaktif disembunyikan dari form pengajuan.
              </p>
            </div>
            <Switch id="pc-active" checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Batal
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={busy || !code.trim() || !title.trim() || !studyProgramId}
          >
            {busy ? "Menyimpan..." : course ? "Simpan Perubahan" : "Simpan Acara"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
