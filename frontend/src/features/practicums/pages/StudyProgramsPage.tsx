import { useMemo, useState } from "react"
import { Building2, GraduationCap, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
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
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { PageHeader } from "@/components/PageHeader"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  STUDY_PROGRAM_SCOPE_LABEL,
  useCreateStudyProgram,
  useDeleteStudyProgram,
  useOrgUnitCandidates,
  useStudyPrograms,
  useUpdateStudyProgram,
  type StudyProgram,
  type StudyProgramScope,
} from "@/features/practicums/api/usePracticums"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

interface FormState {
  code: string
  name: string
  scope: StudyProgramScope
  description: string
  is_active: boolean
  org_unit_ids: string[]
}

const EMPTY_FORM: FormState = {
  code: "",
  name: "",
  scope: "practicum",
  description: "",
  is_active: true,
  org_unit_ids: [],
}

export default function StudyProgramsPage() {
  useDocumentTitle("Program Studi")
  const permissions = useEffectivePermissions()
  const canRead = hasPermission(permissions, ["practicum:browse"])
  const canManage = hasPermission(permissions, ["study_program:manage"])

  const [scope, setScope] = useState<StudyProgramScope | "all">("all")
  const [search, setSearch] = useState("")
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<StudyProgram | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [confirmDelete, setConfirmDelete] = useState<StudyProgram | null>(null)

  const programsQ = useStudyPrograms({
    scope: scope === "all" ? null : scope,
    isActive: null,
    search: search.trim() || undefined,
  })
  const create = useCreateStudyProgram()
  const update = useUpdateStudyProgram()
  const remove = useDeleteStudyProgram()
  const orgUnitsQ = useOrgUnitCandidates()

  const programs = useMemo(() => programsQ.data ?? [], [programsQ.data])
  const orgUnits = useMemo(() => orgUnitsQ.data ?? [], [orgUnitsQ.data])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setFormOpen(true)
  }

  const openEdit = (program: StudyProgram) => {
    setEditing(program)
    setForm({
      code: program.code,
      name: program.name,
      scope: program.scope,
      description: program.description ?? "",
      is_active: program.is_active,
      org_unit_ids: program.org_units.map((u) => u.id),
    })
    setFormOpen(true)
  }

  const toggleOrgUnit = (id: string) => {
    setForm((f) => ({
      ...f,
      org_unit_ids: f.org_unit_ids.includes(id)
        ? f.org_unit_ids.filter((v) => v !== id)
        : [...f.org_unit_ids, id],
    }))
  }

  const handleSubmit = async () => {
    if (!form.code.trim() || !form.name.trim()) return
    const payload = {
      code: form.code.trim(),
      name: form.name.trim(),
      scope: form.scope,
      description: form.description.trim() || null,
      is_active: form.is_active,
      org_unit_ids: form.org_unit_ids,
    }
    if (editing) {
      await update.mutateAsync({ id: editing.id, payload })
    } else {
      await create.mutateAsync(payload)
    }
    setFormOpen(false)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await remove.mutateAsync(confirmDelete.id)
    setConfirmDelete(null)
  }

  const busy = create.isPending || update.isPending

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Program Studi"
          description="Daftar program studi asal mahasiswa dan program studi pemilik acara praktikum."
          // icon={GraduationCap}
        />
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            Anda tidak memiliki izin untuk melihat daftar program studi.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Program Studi"
        description="Dua daftar terpisah: prodi asal mahasiswa dan prodi pemilik acara praktikum. Mahasiswa boleh praktikum lintas prodi."
        // icon={GraduationCap}
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah Program Studi
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Program Studi</CardTitle>
          <CardDescription>
            Program studi praktikum dipakai sebagai filter katalog acara; program studi
            asal mahasiswa dipakai pada data mahasiswa.
          </CardDescription>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari program studi..."
              className="h-8 max-w-xs"
            />
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as StudyProgramScope | "all")}
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              aria-label="Filter scope program studi"
            >
              <option value="all">Semua scope</option>
              <option value="practicum">Prodi Praktikum</option>
              <option value="student">Prodi Asal Mahasiswa</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Nama Program Studi</th>
                <th className="px-4 py-3">Scope</th>
                <th className="px-4 py-3">Laboratorium / Departemen</th>
                <th className="px-4 py-3">Status</th>
                {canManage ? <th className="px-4 py-3 text-right">Aksi</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y">
              {programsQ.isLoading && (
                <tr>
                  <td
                    colSpan={canManage ? 6 : 5}
                    className="py-12 text-center text-muted-foreground"
                  >
                    <span className="inline-flex items-center gap-2 text-sm">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Memuat program studi...
                    </span>
                  </td>
                </tr>
              )}
              {!programsQ.isLoading && programs.length === 0 && (
                <tr>
                  <td
                    colSpan={canManage ? 6 : 5}
                    className="px-4 py-12 text-center"
                  >
                    <p className="text-sm font-medium">Belum ada program studi</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Tambahkan prodi praktikum terlebih dahulu agar katalog acara bisa
                      diisi.
                    </p>
                  </td>
                </tr>
              )}
              {programs.map((program) => (
                <tr key={program.id} className="transition-colors hover:bg-muted/40">
                  <td className="whitespace-nowrap px-4 py-3 align-top font-mono text-xs">
                    {program.code}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="text-sm font-medium">{program.name}</div>
                    {program.description ? (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {program.description}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <Badge variant="outline" className="text-[10px]">
                      {STUDY_PROGRAM_SCOPE_LABEL[program.scope]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 align-top">
                    {program.org_units.length === 0 ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {program.org_units.map((unit) => (
                          <Badge
                            key={unit.id}
                            variant="secondary"
                            className="text-[10px]"
                            title={unit.name}
                          >
                            {unit.code}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {program.org_units.length} unit tertaut
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <Badge
                      variant={program.is_active ? "secondary" : "outline"}
                      className="text-[10px]"
                    >
                      {program.is_active ? "Aktif" : "Nonaktif"}
                    </Badge>
                  </td>
                  {canManage ? (
                    <td className="px-4 py-3 text-right align-top">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => openEdit(program)}
                          aria-label="Ubah program studi"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => setConfirmDelete(program)}
                          aria-label="Hapus program studi"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4" />
              {editing ? "Ubah Program Studi" : "Tambah Program Studi"}
            </DialogTitle>
            <DialogDescription>
              Program studi dengan scope praktikum menjadi filter katalog acara.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sp-code">Kode</Label>
                <Input
                  id="sp-code"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder="TI"
                  maxLength={30}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sp-scope">Scope</Label>
                <select
                  id="sp-scope"
                  value={form.scope}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, scope: e.target.value as StudyProgramScope }))
                  }
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
                >
                  <option value="practicum">Prodi Praktikum</option>
                  <option value="student">Prodi Asal Mahasiswa</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sp-name">Nama Program Studi</Label>
              <Input
                id="sp-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Teknik Informatika"
                maxLength={150}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sp-desc">Deskripsi</Label>
              <Textarea
                id="sp-desc"
                value={form.description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, description: e.target.value }))
                }
                rows={3}
                placeholder="Opsional"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5" />
                Laboratorium / Departemen
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Mengaitkan unit kerja yang sudah dibuat di menu Organisasi. Satu
                laboratorium boleh dipakai lebih dari satu program studi.
              </p>
              <div className="max-h-56 overflow-y-auto rounded-lg border">
                {orgUnitsQ.isLoading ? (
                  <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                    Memuat laboratorium...
                  </p>
                ) : orgUnits.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                    Belum ada laboratorium atau departemen. Buat dulu di menu
                    Organisasi.
                  </p>
                ) : (
                  orgUnits.map((unit) => (
                    <label
                      key={unit.id}
                      className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-xs last:border-b-0 hover:bg-muted/40"
                    >
                      <input
                        type="checkbox"
                        className="accent-teal-600"
                        checked={form.org_unit_ids.includes(unit.id)}
                        onChange={() => toggleOrgUnit(unit.id)}
                      />
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {unit.code}
                      </span>
                      <span className="flex-1 font-medium">{unit.name}</span>
                    </label>
                  ))
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Dipilih: {form.org_unit_ids.length} unit
              </p>
            </div>

            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <div>
                <Label htmlFor="sp-active">Aktif</Label>
                <p className="text-xs text-muted-foreground">
                  Program studi nonaktif disembunyikan dari katalog.
                </p>
              </div>
              <Switch
                id="sp-active"
                checked={form.is_active}
                onCheckedChange={(v) => setForm((f) => ({ ...f, is_active: v }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              Batal
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={busy || !form.code.trim() || !form.name.trim()}
            >
              {busy ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Simpan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Program Studi</DialogTitle>
            <DialogDescription>
              Program studi yang masih dipakai acara praktikum tidak bisa dihapus.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Batal
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={remove.isPending}>
              {remove.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
