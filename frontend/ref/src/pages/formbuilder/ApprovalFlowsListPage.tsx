// ============================================================
// ApprovalFlowsListPage — list + create/edit/delete flows.
// ============================================================
import { useState } from "react"
import {
  Plus,
  Trash2,
  ListTree,
  Users,
  Edit2,
} from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/Spinner"

import {
  useApprovalFlows,
  useCreateApprovalFlow,
  useUpdateApprovalFlow,
  useDeleteApprovalFlow,
} from "@/api/hooks"
import type { DynamicApprovalFlow } from "@/api/endpoints/dynamicForms"
import { ApprovalFlowEditor } from "./ApprovalFlowEditor"

export default function ApprovalFlowsListPage() {
  const flowsQ = useApprovalFlows({ page: 1, page_size: 100 })
  const rows: DynamicApprovalFlow[] = flowsQ.data?.data ?? []

  const createMut = useCreateApprovalFlow()
  const updateMut = useUpdateApprovalFlow()
  const deleteMut = useDeleteApprovalFlow()

  const [editing, setEditing] = useState<DynamicApprovalFlow | null>(null)
  const [draft, setDraft] = useState<{
    code: string
    name: string
    description: string
    is_active: boolean
    steps: DynamicApprovalFlow["steps"]
  }>({
    code: "",
    name: "",
    description: "",
    is_active: true,
    steps: [],
  })
  const [showNew, setShowNew] = useState(false)

  const openNew = () => {
    setEditing(null)
    setDraft({
      code: "",
      name: "",
      description: "",
      is_active: true,
      steps: [],
    })
    setShowNew(true)
  }

  const openEdit = (f: DynamicApprovalFlow) => {
    setEditing(f)
    setDraft({
      code: f.code,
      name: f.name,
      description: f.description,
      is_active: f.is_active,
      steps: f.steps ?? [],
    })
    setShowNew(true)
  }

  const closeDialog = () => {
    setShowNew(false)
    setEditing(null)
  }

  const handleSave = async () => {
    if (!draft.code.trim() || !draft.name.trim()) return
    const payload = {
      code: draft.code.trim().toUpperCase(),
      name: draft.name.trim(),
      description: draft.description,
      is_active: draft.is_active,
      steps: draft.steps,
    }
    if (editing) {
      await updateMut.mutateAsync({ id: editing.id, data: payload })
    } else {
      await createMut.mutateAsync(payload)
    }
    closeDialog()
  }

  const handleDelete = (id: string) => {
    if (!confirm("Hapus alur approval ini?")) return
    deleteMut.mutate(id)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Form Builder", href: "/admin/form-templates" },
          { label: "Approval Flows" },
        ]}
        title="Approval Flows"
        description="Kumpulan alur approval (multi-step, ANY/ALL) yang dapat dipasang ke form template."
        actions={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" />
            New Flow
          </Button>
        }
      />

      {flowsQ.isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner size="md" />
        </div>
      ) : rows.length === 0 ? (
        <Card className="p-10 text-center text-sm text-zinc-500">
          <ListTree className="h-8 w-8 mx-auto text-zinc-300 dark:text-zinc-700 mb-2" />
          Belum ada alur approval. Klik "New Flow" untuk membuat.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {rows.map((f) => (
            <Card key={f.id} className="p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {f.name}
                  </p>
                  <p className="text-[10px] font-mono text-zinc-500 truncate">
                    {f.code}
                  </p>
                </div>
                <Badge variant={f.is_active ? "default" : "outline"}>
                  {f.is_active ? "Aktif" : "Off"}
                </Badge>
              </div>

              {f.description && (
                <p className="text-[11px] text-zinc-500 line-clamp-2">
                  {f.description}
                </p>
              )}

              <div className="flex items-center gap-1 flex-wrap">
                {(f.steps ?? []).map((s) => (
                  <Badge
                    key={s.step}
                    variant="secondary"
                    className="text-[10px]"
                  >
                    {s.step}.{s.mode}
                  </Badge>
                ))}
                {(f.steps ?? []).length === 0 && (
                  <span className="text-[10px] text-zinc-400 italic">
                    no steps
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <span className="text-[10px] text-zinc-400">
                  <Users className="inline h-3 w-3 mr-1" />
                  {f.steps.reduce((acc, s) => acc + s.assignees.length, 0)}{" "}
                  assignees
                </span>
                <div className="flex gap-1">
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => openEdit(f)}
                    title="Edit"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => handleDelete(f.id)}
                    title="Hapus"
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* ── Editor dialog ──────────────────────────────────────── */}
      <Dialog open={showNew} onOpenChange={(v) => !v && closeDialog()}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Approval Flow" : "Approval Flow Baru"}
            </DialogTitle>
            <DialogDescription>
              Tentukan langkah-langkah approval. Setiap langkah punya
              assignees (ROLE atau USER) dan mode (ANY/ALL).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Code *
                </label>
                <Input
                  className="mt-1"
                  value={draft.code}
                  onChange={(e) =>
                    setDraft({ ...draft, code: e.target.value.toUpperCase() })
                  }
                  placeholder="FLOW-KALAB-KAPRODI"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Name *
                </label>
                <Input
                  className="mt-1"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="KALAB → KAPRODI"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Description
              </label>
              <textarea
                className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary resize-y"
                rows={2}
                value={draft.description}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value })
                }
              />
            </div>

            <div className="flex items-center justify-between p-2 rounded-md border border-zinc-100 dark:border-zinc-800">
              <div>
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Aktif
                </p>
                <p className="text-[10px] text-zinc-500">
                  Flow non-aktif tidak dapat dipasang ke template baru.
                </p>
              </div>
              <Switch
                checked={draft.is_active}
                onCheckedChange={(v) => setDraft({ ...draft, is_active: v })}
              />
            </div>

            <div>
              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                Steps
              </p>
              <ApprovalFlowEditor
                value={draft.steps}
                onChange={(steps) => setDraft({ ...draft, steps })}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={closeDialog}>
              Batal
            </Button>
            <Button
              onClick={handleSave}
              disabled={
                !draft.code.trim() ||
                !draft.name.trim() ||
                createMut.isPending ||
                updateMut.isPending
              }
            >
              {createMut.isPending || updateMut.isPending
                ? "Menyimpan..."
                : editing
                  ? "Save Changes"
                  : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}