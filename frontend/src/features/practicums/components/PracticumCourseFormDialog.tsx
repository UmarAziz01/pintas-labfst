import { useMemo, useState } from "react"
import { BookOpen, Clock, FlaskConical, Plus, UserCheck } from "lucide-react"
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
import { OptionSelect } from "@/components/ui/option-select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  useCreatePracticumCourse,
  useCreatePracticumSubject,
  useOrgUnitCandidates,
  usePracticumClassOptions,
  usePracticumNextCode,
  usePracticumRoomCandidates,
  usePracticumSubjects,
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

/** Jam mulai bawaan acara praktikum. */
const DEFAULT_START_TIME = "08:00"

export function PracticumCourseFormDialog({
  open,
  onOpenChange,
  course,
  studyPrograms,
  defaultStudyProgramId,
}: PracticumCourseFormDialogProps) {
  const create = useCreatePracticumCourse()
  const update = useUpdatePracticumCourse()
  const createSubject = useCreatePracticumSubject()
  const candidatesQ = useSupervisorCandidates(open)
  const orgUnitsQ = useOrgUnitCandidates(open)

  const [code, setCode] = useState(course?.code ?? "")
  const [codeTouched, setCodeTouched] = useState(Boolean(course?.code))
  const [title, setTitle] = useState(course?.title ?? "")
  const [studyProgramId, setStudyProgramId] = useState(
    course?.study_program_id ?? defaultStudyProgramId ?? "",
  )
  const [subjectId, setSubjectId] = useState(course?.subject_id ?? "")
  const [classNames, setClassNames] = useState<string[]>(course?.class_names ?? [])
  const [startTime, setStartTime] = useState(course?.start_time ?? DEFAULT_START_TIME)
  const [orgUnitId, setOrgUnitId] = useState(course?.org_unit_id ?? "")
  const [roomIds, setRoomIds] = useState<string[]>(
    course?.rooms.map((room) => room.id) ?? [],
  )
  const [roomsTouched, setRoomsTouched] = useState((course?.rooms.length ?? 0) > 0)
  const [description, setDescription] = useState(course?.description ?? "")
  const [isActive, setIsActive] = useState(course?.is_active ?? true)
  const [supervisorIds, setSupervisorIds] = useState<string[]>(
    course?.supervisors.map((s) => s.id) ?? [],
  )

  const [subjectDialogOpen, setSubjectDialogOpen] = useState(false)
  const [newSubjectName, setNewSubjectName] = useState("")
  const [newSubjectCode, setNewSubjectCode] = useState("")

  const subjectsQ = usePracticumSubjects({
    studyProgramId: studyProgramId || undefined,
  })
  const nextCodeQ = usePracticumNextCode(studyProgramId || null)
  const classOptionsQ = usePracticumClassOptions(studyProgramId || null)
  const roomsQ = usePracticumRoomCandidates(orgUnitId || null)

  const candidates = useMemo(() => candidatesQ.data ?? [], [candidatesQ.data])
  const subjects = useMemo(() => subjectsQ.data ?? [], [subjectsQ.data])
  const classOptions = useMemo(() => classOptionsQ.data ?? [], [classOptionsQ.data])
  const roomOptions = useMemo(() => roomsQ.data ?? [], [roomsQ.data])
  const orgUnits = useMemo(() => orgUnitsQ.data ?? [], [orgUnitsQ.data])

  // Kode otomatis mengikuti program studi yang dipilih; tetap bisa diedit manual.
  const previewCode = nextCodeQ.data?.code ?? ""
  const effectiveCode = course
    ? code
    : codeTouched
      ? code
      : previewCode

  // Ganti unit lab → daftar ruang direset, lalu diisi default lagi.
  const handleOrgUnitChange = (value: string) => {
    setOrgUnitId(value)
    setRoomIds([])
    setRoomsTouched(false)
  }

  // Ruang pertama di unit lab dipakai sebagai default; user boleh mengganti
  // dengan ruang lain di unit yang sama.
  const effectiveRoomIds = useMemo(() => {
    const valid = roomIds.filter((id) => roomOptions.some((room) => room.id === id))
    if (roomsTouched) return valid
    if (valid.length > 0) return valid
    return roomOptions.length > 0 ? [roomOptions[0].id] : []
  }, [roomIds, roomOptions, roomsTouched])

  const programOptions = useMemo(
    () =>
      studyPrograms.map((p) => ({
        value: p.id,
        label: p.name,
        description: p.code,
      })),
    [studyPrograms],
  )

  const subjectOptions = useMemo(
    () =>
      subjects.map((subject) => ({
        value: subject.id,
        label: subject.name,
        description: subject.code ?? undefined,
      })),
    [subjects],
  )

  const orgUnitOptions = useMemo(
    () =>
      orgUnits.map((unit) => ({
        value: unit.id,
        label: unit.name,
        description: unit.code,
      })),
    [orgUnits],
  )

  const handleProgramChange = (value: string) => {
    setStudyProgramId(value)
    setSubjectId("")
    setClassNames([])
    setCode("")
    setCodeTouched(false)
  }

  const handleSubjectChange = (value: string) => {
    setSubjectId(value)
    const subject = subjects.find((item) => item.id === value)
    if (subject && !title.trim()) setTitle(`Praktikum ${subject.name}`)
  }

  const toggleClass = (value: string) => {
    setClassNames((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    )
  }

  const toggleRoom = (id: string) => {
    setRoomsTouched(true)
    setRoomIds((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id],
    )
  }

  const handleCreateSubject = async () => {
    if (!newSubjectName.trim() || !studyProgramId) return
    const created = await createSubject.mutateAsync({
      study_program_id: studyProgramId,
      name: newSubjectName.trim(),
      code: newSubjectCode.trim() || null,
    })
    setSubjectId(created.id)
    if (!title.trim()) setTitle(`Praktikum ${created.name}`)
    setNewSubjectName("")
    setNewSubjectCode("")
    setSubjectDialogOpen(false)
  }

  const toggleSupervisor = (id: string) => {
    setSupervisorIds((prev) =>
      prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id],
    )
  }

  const handleSubmit = async () => {
    if (!title.trim() || !studyProgramId) return
    if (codeTouched && !code.trim()) return
    const payload = {
      // Kode yang tidak disentuh user diserahkan ke server supaya nomornya
      // tidak bentrok dengan permintaan lain.
      code: codeTouched ? code.trim() : null,
      title: title.trim(),
      study_program_id: studyProgramId,
      subject_id: subjectId || null,
      class_names: classNames,
      start_time: startTime || DEFAULT_START_TIME,
      org_unit_id: orgUnitId || null,
      room_ids: effectiveRoomIds,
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
            Acara praktikum menempel pada satu mata kuliah di bawah program studi
            praktikum. Dosen pembimbing boleh lebih dari satu.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pc-program">Program Studi Praktikum *</Label>
              <OptionSelect
                id="pc-program"
                value={studyProgramId}
                onChange={handleProgramChange}
                options={programOptions}
                placeholder="— pilih program studi —"
                aria-label="Program studi praktikum"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-code">Kode</Label>
              <Input
                id="pc-code"
                value={effectiveCode}
                onChange={(e) => {
                  setCode(e.target.value)
                  setCodeTouched(true)
                }}
                placeholder="PRAK-SI-01"
                maxLength={40}
              />
              <p className="text-[11px] text-muted-foreground">
                Dibuat otomatis dari program studi, bisa diubah manual.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="pc-subject">Mata Kuliah</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!studyProgramId}
                onClick={() => setSubjectDialogOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah baru
              </Button>
            </div>
            <OptionSelect
              id="pc-subject"
              value={subjectId}
              onChange={handleSubjectChange}
              options={subjectOptions}
              placeholder={
                studyProgramId ? "— pilih mata kuliah —" : "pilih program studi dahulu"
              }
              disabled={!studyProgramId}
              aria-label="Mata kuliah praktikum"
            />
            <p className="text-[11px] text-muted-foreground">
              Belum ada mata kuliahnya? Tekan “Tambah baru” untuk membuat dulu.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pc-title">Judul Praktikum *</Label>
            <Input
              id="pc-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Praktikum Pemrograman Dasar"
              maxLength={200}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Kelas Praktikum</Label>
            <div className="flex flex-wrap gap-2">
              {classOptions.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs has-checked:border-teal-600 has-checked:bg-teal-50"
                >
                  <input
                    type="checkbox"
                    className="accent-teal-600"
                    value={option.value}
                    checked={classNames.includes(option.value)}
                    onChange={() => toggleClass(option.value)}
                  />
                  <span className="font-medium">{option.label}</span>
                </label>
              ))}
              {classOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">Belum ada pilihan kelas.</p>
              ) : null}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Bisa pilih lebih dari satu kelas. Di form pengajuan pemohon hanya
              memilih satu kelas.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pc-start-time" className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                Jam Mulai
              </Label>
              <Input
                id="pc-start-time"
                type="time"
                value={startTime}
                min="07:00"
                max="16:00"
                step={900}
                onChange={(e) => setStartTime(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Default 08.00, bisa diubah antara 07.00–16.00.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-org-unit">Unit Lab</Label>
              <OptionSelect
                id="pc-org-unit"
                value={orgUnitId}
                onChange={handleOrgUnitChange}
                options={orgUnitOptions}
                placeholder="— pilih unit lab —"
                aria-label="Unit lab"
              />
              <p className="text-[11px] text-muted-foreground">
                Laboratorium yang dipakai acara ini.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Ruang Lab yang Dipakai</Label>
            {!orgUnitId ? (
              <p className="rounded-lg border px-3 py-3 text-xs text-muted-foreground">
                Pilih unit lab dulu untuk melihat ruang yang tersedia.
              </p>
            ) : roomsQ.isLoading ? (
              <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                Memuat ruang laboratorium...
              </p>
            ) : roomOptions.length === 0 ? (
              <p className="rounded-lg border px-3 py-3 text-xs text-muted-foreground">
                Unit lab ini belum punya ruang laboratorium.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto rounded-lg border">
                {roomOptions.map((room) => (
                  <label
                    key={room.id}
                    className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-xs last:border-b-0 hover:bg-muted/40"
                  >
                    <input
                      type="checkbox"
                      className="accent-teal-600"
                      checked={effectiveRoomIds.includes(room.id)}
                      onChange={() => toggleRoom(room.id)}
                    />
                    <span className="flex-1 font-medium">{room.name}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {room.code}
                      {room.capacity ? ` • ${room.capacity} orang` : ""}
                    </span>
                  </label>
                ))}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              Ruang pertama di unit lab dipakai secara default, bisa diganti atau
              ditambah.
            </p>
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
            disabled={
              busy ||
              !title.trim() ||
              !studyProgramId ||
              (codeTouched && !code.trim())
            }
          >
            {busy ? "Menyimpan..." : course ? "Simpan Perubahan" : "Simpan Acara"}
          </Button>
        </DialogFooter>
      </DialogContent>

      <Dialog open={subjectDialogOpen} onOpenChange={setSubjectDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="h-4 w-4" />
              Tambah Mata Kuliah
            </DialogTitle>
            <DialogDescription>
              Mata kuliah baru langsung terhubung ke program studi yang dipilih.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="ps-name">Nama Mata Kuliah *</Label>
              <Input
                id="ps-name"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="Bioteknologi Laut"
                maxLength={150}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ps-code">Kode Mata Kuliah</Label>
              <Input
                id="ps-code"
                value={newSubjectCode}
                onChange={(e) => setNewSubjectCode(e.target.value)}
                placeholder="Opsional, mis. BIO-2101"
                maxLength={40}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSubjectDialogOpen(false)}
              disabled={createSubject.isPending}
            >
              Batal
            </Button>
            <Button
              onClick={handleCreateSubject}
              disabled={createSubject.isPending || !newSubjectName.trim()}
            >
              {createSubject.isPending ? "Menyimpan..." : "Simpan Mata Kuliah"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}
