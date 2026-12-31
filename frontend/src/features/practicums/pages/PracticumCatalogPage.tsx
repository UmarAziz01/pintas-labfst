import { Fragment, useMemo, useState } from "react"
import {
  BookOpen,
  Building2,
  Clock,
  FlaskConical,
  FolderOpen,
  GraduationCap,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  useDeletePracticumCourse,
  usePracticumCourses,
  usePracticumSubjects,
  useStudyPrograms,
  type PracticumCourse,
} from "@/features/practicums/api/usePracticums"
import { PracticumAsprakDialog } from "@/features/practicums/components/PracticumAsprakDialog"
import { PracticumCourseFormDialog } from "@/features/practicums/components/PracticumCourseFormDialog"
import { PracticumModulesDialog } from "@/features/practicums/components/PracticumModulesDialog"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

interface SubjectGroup {
  id: string
  name: string
  code: string | null
  courses: PracticumCourse[]
}

interface ProgramGroup {
  id: string
  name: string
  code: string | null
  subjects: SubjectGroup[]
}

export default function PracticumCatalogPage() {
  useDocumentTitle("Katalog Praktikum")
  const permissions = useEffectivePermissions()
  const canRead = hasPermission(permissions, ["practicum:browse"])
  const canManage = hasPermission(permissions, ["practicum:manage"])
  const canSeeAsprak = hasPermission(permissions, ["people:asprak:list"])
  const canManageAsprak = hasPermission(permissions, ["people:asprak:manage"])

  const [programId, setProgramId] = useState("")
  const [subjectId, setSubjectId] = useState("")
  const [search, setSearch] = useState("")
  const [isActive, setIsActive] = useState<"active" | "all" | "inactive">("active")

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<PracticumCourse | null>(null)
  const [modulesCourse, setModulesCourse] = useState<PracticumCourse | null>(null)
  const [asprakCourseId, setAsprakCourseId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<PracticumCourse | null>(null)
  // Dialog dirender ulang tiap dibuka agar form selalu mulai dari state awal.
  const [formSession, setFormSession] = useState(0)

  const programsQ = useStudyPrograms({
    scope: "practicum",
    isActive: null,
  })
  const coursesQ = usePracticumCourses({
    studyProgramId: programId || null,
    subjectId: subjectId || null,
    isActive: isActive === "all" ? null : isActive === "active",
    search: search.trim() || undefined,
    perPage: 100,
  })
  const subjectsQ = usePracticumSubjects({ studyProgramId: programId || undefined })
  const removeCourse = useDeletePracticumCourse()

  const programs = useMemo(
    () => programsQ.data ?? [],
    [programsQ.data],
  )
  const subjects = useMemo(() => subjectsQ.data ?? [], [subjectsQ.data])
  const courses = useMemo(() => coursesQ.data?.items ?? [], [coursesQ.data])
  // Dialog Asprak membaca acara dari daftar terbaru, bukan salinan state.
  const asprakCourse = useMemo(
    () => courses.find((item) => item.id === asprakCourseId) ?? null,
    [courses, asprakCourseId],
  )
  const total = coursesQ.data?.meta?.total ?? 0

  // Katalog dikelompokkan per program studi, lalu per mata kuliah.
  const groups = useMemo<ProgramGroup[]>(() => {
    const byProgram = new Map<string, ProgramGroup>()
    for (const course of courses) {
      const programKey = course.study_program_id
      let programGroup = byProgram.get(programKey)
      if (!programGroup) {
        programGroup = {
          id: programKey,
          name: course.study_program_name ?? "Tanpa program studi",
          code: course.study_program_code,
          subjects: [],
        }
        byProgram.set(programKey, programGroup)
      }

      const subjectKey = course.subject_id ?? "tanpa-mata-kuliah"
      let subjectGroup = programGroup.subjects.find((item) => item.id === subjectKey)
      if (!subjectGroup) {
        subjectGroup = {
          id: subjectKey,
          name: course.subject_name ?? "Tanpa mata kuliah",
          code: course.subject_code,
          courses: [],
        }
        programGroup.subjects.push(subjectGroup)
      }
      subjectGroup.courses.push(course)
    }
    return Array.from(byProgram.values())
  }, [courses])

  const openCreate = () => {
    setEditing(null)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const openEdit = (course: PracticumCourse) => {
    setEditing(course)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await removeCourse.mutateAsync(confirmDelete.id)
    setConfirmDelete(null)
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Katalog Praktikum"
          description="Judul acara, modul praktikum, program studi, dan dosen pembimbing."
          // icon={FlaskConical}
        />
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            Anda tidak memiliki izin untuk melihat katalog praktikum.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Katalog Praktikum"
        description="Judul acara, modul praktikum, program studi, dan dosen pembimbing. Dropdown program studi menyaring katalog."
        // icon={FlaskConical}
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah Acara
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Acara Praktikum</CardTitle>
          <CardDescription>
            Total {total} acara. Modul praktikum dapat berisi berkas PDF, gambar, atau
            video, serta preset alat/bahan.
          </CardDescription>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul acara atau kode..."
              className="h-8 max-w-xs"
            />
            <select
              value={programId}
              onChange={(e) => {
                setProgramId(e.target.value)
                setSubjectId("")
              }}
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              aria-label="Filter program studi praktikum"
            >
              <option value="">Semua program studi</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {programId ? (
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                aria-label="Filter mata kuliah"
              >
                <option value="">Semua mata kuliah</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              value={isActive}
              onChange={(e) => setIsActive(e.target.value as "active" | "all" | "inactive")}
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              aria-label="Filter status"
            >
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
              <option value="all">Semua</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Judul Acara</th>
                <th className="px-4 py-3">Modul Praktikum</th>
                <th className="px-4 py-3">Dosen Pembimbing</th>
                <th className="px-4 py-3">Asprak</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {coursesQ.isLoading && (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-muted-foreground">
                    <span className="inline-flex items-center gap-2 text-sm">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Memuat katalog...
                    </span>
                  </td>
                </tr>
              )}
              {!coursesQ.isLoading && courses.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium">Belum ada acara praktikum</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Pilih program studi lain atau tambahkan acara baru.
                    </p>
                  </td>
                </tr>
              )}
              {groups.map((group) => (
                <Fragment key={group.id}>
                  <tr className="bg-muted/60">
                    <td colSpan={5} className="px-4 py-2">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold">
                        <GraduationCap className="h-4 w-4 text-muted-foreground" />
                        {group.name}
                      </span>
                      {group.code ? (
                        <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                          {group.code}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                  {group.subjects.map((subjectGroup) => (
                    <Fragment key={subjectGroup.id}>
                      <tr className="bg-muted/30">
                        <td colSpan={5} className="px-4 py-1.5 pl-8">
                          <span className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
                            <BookOpen className="h-3.5 w-3.5" />
                            {subjectGroup.name}
                          </span>
                          {subjectGroup.code ? (
                            <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                              {subjectGroup.code}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                      {subjectGroup.courses.map((course) => (
                <tr key={course.id} className="align-top transition-colors hover:bg-muted/40">
                  <td className="max-w-xs px-4 py-3.5">
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {course.code}
                    </div>
                    <div className="text-sm font-medium">{course.title}</div>
                    {course.description ? (
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {course.description}
                      </p>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {course.class_names.map((cls) => (
                        <Badge key={cls} variant="outline" className="gap-1 text-[10px]">
                          <Users className="h-2.5 w-2.5" />
                          Kelas {cls}
                        </Badge>
                      ))}
                      {course.start_time ? (
                        <Badge variant="outline" className="gap-1 text-[10px]">
                          <Clock className="h-2.5 w-2.5" />
                          {course.start_time}
                        </Badge>
                      ) : null}
                      {course.org_unit_name ? (
                        <Badge variant="outline" className="gap-1 text-[10px]">
                          <FlaskConical className="h-2.5 w-2.5" />
                          {course.org_unit_name}
                        </Badge>
                      ) : null}
                      {course.rooms.map((room) => (
                        <Badge
                          key={room.id}
                          variant="outline"
                          className="gap-1 text-[10px]"
                        >
                          <Building2 className="h-2.5 w-2.5" />
                          {room.name}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="max-w-xs px-4 py-3.5">
                    {course.modules.length === 0 ? (
                      <span className="text-xs text-muted-foreground">Belum ada modul</span>
                    ) : (
                      <ul className="space-y-1">
                        {course.modules.map((mod) => (
                          <li key={mod.id} className="text-xs">
                            <span className="font-medium">{mod.title}</span>
                            <span className="ml-1.5 text-[11px] text-muted-foreground">
                              {mod.file_count} berkas • {mod.item_count} alat
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="max-w-xs px-4 py-3.5">
                    {course.supervisors.length === 0 ? (
                      <span className="text-xs text-muted-foreground">Belum ada</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {course.supervisors.map((supervisor) => (
                          <Badge
                            key={supervisor.id}
                            variant="outline"
                            className="gap-1 text-[10px]"
                          >
                            <Users className="h-2.5 w-2.5" />
                            {supervisor.full_name}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="max-w-xs px-4 py-3.5">
                    {course.asprak.length === 0 ? (
                      <span className="text-xs text-muted-foreground">Belum ada</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {course.asprak.map((asprak) => (
                          <Badge
                            key={asprak.assignment_id ?? asprak.id}
                            variant="outline"
                            className="gap-1 text-[10px]"
                          >
                            <UserCheck className="h-2.5 w-2.5" />
                            {asprak.full_name}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => setModulesCourse(course)}
                        aria-label="Kelola modul praktikum"
                      >
                        <FolderOpen className="h-4 w-4" />
                      </Button>
                      {canSeeAsprak ? (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => setAsprakCourseId(course.id)}
                          aria-label="Kelola asprak pengampu"
                        >
                          <UserCheck className="h-4 w-4" />
                        </Button>
                      ) : null}
                      {canManage ? (
                        <>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => openEdit(course)}
                            aria-label="Ubah acara praktikum"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => setConfirmDelete(course)}
                            aria-label="Hapus acara praktikum"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
                        ))}
                      </Fragment>
                    ))}
                  </Fragment>
                ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {formOpen ? (
        <PracticumCourseFormDialog
          key={formSession}
          open={formOpen}
          onOpenChange={setFormOpen}
          course={editing}
          studyPrograms={programs}
          defaultStudyProgramId={programId || null}
        />
      ) : null}

      {asprakCourseId ? (
        <PracticumAsprakDialog
          open={Boolean(asprakCourse)}
          onOpenChange={(open) => {
            if (!open) setAsprakCourseId(null)
          }}
          course={asprakCourse}
          canManage={canManageAsprak}
        />
      ) : null}

      {modulesCourse ? (
        <PracticumModulesDialog
          open={Boolean(modulesCourse)}
          onOpenChange={(open) => {
            if (!open) setModulesCourse(null)
          }}
          course={modulesCourse}
        />
      ) : null}

      <Dialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Acara Praktikum</DialogTitle>
            <DialogDescription>
              Acara yang masih punya modul praktikum tidak bisa dihapus.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={removeCourse.isPending}
            >
              {removeCourse.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
