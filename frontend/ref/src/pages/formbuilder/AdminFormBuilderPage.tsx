// ============================================================
// AdminFormBuilderPage — list form templates + tabbed editor.
// Tabs: Info, Schema, Approval Flow, Render Template, Versions.
// ============================================================
import { useState, useEffect, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import Editor from "@monaco-editor/react"
import {
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  Globe2,
  Lock,
  FileText,
  Tag,
  Link2,
  ListTree,
  History,
  Wand2,
} from "lucide-react"
import type { RJSFSchema, UiSchema } from "@rjsf/utils"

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
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/Tabs"
import { Spinner } from "@/components/Spinner"
import { cn } from "@/lib/utils"

import {
  useFormTemplates,
  useFormTemplate,
  useCreateFormTemplate,
  useUpdateFormTemplate,
  usePublishFormTemplate,
  useDeleteFormTemplate,
  useFormTemplateVersions,
  useApprovalFlows,
  useAttachFlow,
  useDetachFlow,
} from "@/api/hooks"
import type { DynamicFormTemplate } from "@/api/endpoints/dynamicForms"
import { FormSchemaEditor } from "./FormSchemaEditor"

const EMPTY_SCHEMA: RJSFSchema = {
  title: "Untitled form",
  type: "object",
  properties: {
    name: { type: "string", title: "Name" },
  },
  required: ["name"],
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .trim()
}

export default function AdminFormBuilderPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [search, setSearch] = useState("")
  const [activeFilter, setActiveFilter] = useState<string>("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tab, setTab] = useState<"info" | "schema" | "approval" | "render" | "versions">(
    "info",
  )
  const [showNew, setShowNew] = useState(false)
  const [newForm, setNewForm] = useState({
    code: "",
    name: "",
    slug: "",
    category: "",
    document_prefix: "DOC",
  })

  const listQ = useFormTemplates({
    page,
    page_size: pageSize,
    name: search || undefined,
    is_active: activeFilter === "" ? undefined : activeFilter === "true",
  })
  const rows: DynamicFormTemplate[] = listQ.data?.data ?? []
  const total = listQ.data?.total ?? 0

  const detailQ = useFormTemplate(selectedId)
  const current = detailQ.data

  const versionsQ = useFormTemplateVersions(selectedId)

  const flowsQ = useApprovalFlows({ page: 1, page_size: 200 })

  const createMut = useCreateFormTemplate()
  const updateMut = useUpdateFormTemplate()
  const publishMut = usePublishFormTemplate()
  const deleteMut = useDeleteFormTemplate()
  const attachMut = useAttachFlow()
  const detachMut = useDetachFlow()

  // Local edits (info tab) so user can cancel without round-tripping.
  const [infoDraft, setInfoDraft] = useState<{
    code: string
    name: string
    slug: string
    description: string
    category: string
    document_prefix: string
    is_active: boolean
    is_public: boolean
    require_auth: boolean
  } | null>(null)

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    if (current) {
      setInfoDraft({
        code: current.code ?? "",
        name: current.name ?? "",
        slug: current.slug ?? "",
        description: current.description ?? "",
        category: current.category ?? "",
        document_prefix: current.document_prefix ?? "DOC",
        is_active: current.is_active ?? true,
        is_public: current.is_public ?? false,
        require_auth: current.require_auth ?? true,
      })
    } else {
      setInfoDraft(null)
    }
  }, [current?.id, current?.updated_at])

  const handleCreate = async () => {
    if (!newForm.code.trim() || !newForm.name.trim()) return
    const slug = newForm.slug.trim() || slugify(newForm.name)
    const created = await createMut.mutateAsync({
      code: newForm.code.trim().toUpperCase(),
      slug,
      name: newForm.name.trim(),
      category: newForm.category.trim() || undefined,
      rjsf_schema: EMPTY_SCHEMA,
      ui_schema: {},
      render_template: "<p>Hello {{name}},</p>",
      document_prefix: newForm.document_prefix.trim() || "DOC",
      is_active: false,
      is_public: false,
      require_auth: true,
    } as never)
    setShowNew(false)
    setNewForm({ code: "", name: "", slug: "", category: "", document_prefix: "DOC" })
    if (created?.id) {
      setSelectedId(created.id)
      setTab("schema")
    }
  }

  const saveInfo = () => {
    if (!current || !infoDraft) return
    updateMut.mutate(
      {
        id: current.id,
        data: {
          code: infoDraft.code,
          slug: infoDraft.slug || slugify(infoDraft.name),
          name: infoDraft.name,
          description: infoDraft.description,
          category: infoDraft.category,
          document_prefix: infoDraft.document_prefix,
          is_active: infoDraft.is_active,
          is_public: infoDraft.is_public,
          require_auth: infoDraft.require_auth,
        },
      },
      {
        onSuccess: () => {
          detailQ.refetch()
        },
      },
    )
  }

  const saveSchema = (schema: RJSFSchema, uiSchema: UiSchema) => {
    if (!current) return
    publishMut.mutate(
      {
        id: current.id,
        data: {
          rjsf_schema: schema,
          ui_schema: uiSchema,
          render_template: current.render_template ?? "",
          change_note: "Edited from builder",
        },
      },
      {
        onSuccess: () => {
          detailQ.refetch()
          versionsQ.refetch()
        },
      },
    )
  }

  const handleDelete = (id: string) => {
    if (!confirm("Hapus form template ini? Tindakan ini tidak dapat dibatalkan.")) {
      return
    }
    deleteMut.mutate(id, {
      onSuccess: () => {
        if (selectedId === id) setSelectedId(null)
      },
    })
  }

  const handleAttach = (flowId: string) => {
    if (!current) return
    attachMut.mutate({
      id: current.id,
      data: { approval_flow_id: flowId, ordinal: 1, mode: "SEQUENTIAL" },
    })
  }

  const handleDetach = (flowId: string) => {
    if (!current) return
    if (!confirm("Lepas alur approval ini dari template?")) return
    detachMut.mutate({ id: current.id, flowId })
  }

  // ─── Render ─────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Form Builder", href: "/admin/form-templates" },
          { label: "Templates" },
        ]}
        title="Form Templates (RJSF)"
        description="Desain form dinamis dengan JSON Schema, alur approval multi-step, dan render template surat otomatis."
        actions={
          <Button onClick={() => setShowNew(true)}>
            <Plus className="h-4 w-4" />
            New Form
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
        {/* ── Left: list of form templates ────────────────────────── */}
        <Card className="p-3 space-y-2">
          <div className="flex items-center gap-2">
            <Input
              placeholder="Cari template..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              className="h-8 text-xs"
            />
            <select
              value={activeFilter}
              onChange={(e) => {
                setActiveFilter(e.target.value)
                setPage(1)
              }}
              className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="">Semua</option>
              <option value="true">Aktif</option>
              <option value="false">Nonaktif</option>
            </select>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => listQ.refetch()}
              title="Refresh"
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  listQ.isFetching && "animate-spin",
                )}
              />
            </Button>
          </div>

          <div className="space-y-1.5 max-h-[60vh] overflow-y-auto">
            {listQ.isLoading ? (
              <div className="flex justify-center py-6">
                <Spinner size="sm" showDots={false} />
              </div>
            ) : rows.length === 0 ? (
              <p className="text-xs text-zinc-500 italic py-4 text-center">
                Belum ada template. Klik "New Form" untuk membuat.
              </p>
            ) : (
              rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(r.id)
                    setTab("info")
                  }}
                  className={cn(
                    "w-full text-left p-2.5 rounded-md border transition-colors",
                    selectedId === r.id
                      ? "border-primary bg-primary/5"
                      : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {r.name}
                      </p>
                      <p className="text-[10px] font-mono text-zinc-500 truncate flex items-center gap-1">
                        <Link2 className="h-3 w-3" />
                        {r.slug}
                      </p>
                    </div>
                    {r.is_active ? (
                      <Badge variant="default" className="text-[9px]">
                        Aktif
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[9px]">
                        Draft
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-1.5">
                    <Badge variant="secondary" className="text-[9px]">
                      v{r.current_version}
                    </Badge>
                    {r.category && (
                      <Badge variant="outline" className="text-[9px]">
                        {r.category}
                      </Badge>
                    )}
                    {r.is_public ? (
                      <Badge variant="outline" className="text-[9px]">
                        <Globe2 className="h-2.5 w-2.5 mr-0.5" />
                        Public
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[9px]">
                        <Lock className="h-2.5 w-2.5 mr-0.5" />
                        Private
                      </Badge>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>

          {total > pageSize && (
            <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page === 1}
              >
                Prev
              </Button>
              <span className="text-[11px] text-zinc-500">
                {page} / {Math.ceil(total / pageSize)}
              </span>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setPage(page + 1)}
                disabled={page * pageSize >= total}
              >
                Next
              </Button>
            </div>
          )}
        </Card>

        {/* ── Right: editor ──────────────────────────────────────── */}
        <div>
          {!current ? (
            <Card className="p-10 text-center text-sm text-zinc-500">
              <FileText className="h-8 w-8 mx-auto text-zinc-300 dark:text-zinc-700 mb-2" />
              Pilih template di kiri, atau buat baru dengan tombol "New Form".
            </Card>
          ) : (
            <Card className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                    {current.name}
                  </p>
                  <p className="text-xs text-zinc-500 font-mono">
                    {current.code} · /forms/{current.slug}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDelete(current.id)}
                    disabled={deleteMut.isPending}
                    className="text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </Button>
                </div>
              </div>

              <Tabs
                value={tab}
                onValueChange={(v) =>
                  setTab(v as typeof tab)
                }
              >
                <TabsList>
                  <TabsTrigger value="info">
                    <Tag className="h-3.5 w-3.5" />
                    Info
                  </TabsTrigger>
                  <TabsTrigger value="schema">
                    <Edit2 className="h-3.5 w-3.5" />
                    Schema
                  </TabsTrigger>
                  <TabsTrigger value="approval">
                    <ListTree className="h-3.5 w-3.5" />
                    Approval Flow
                  </TabsTrigger>
                  <TabsTrigger value="render">
                    <Wand2 className="h-3.5 w-3.5" />
                    Render Template
                  </TabsTrigger>
                  <TabsTrigger value="versions">
                    <History className="h-3.5 w-3.5" />
                    Versions
                  </TabsTrigger>
                </TabsList>

                {/* ── Info ──────────────────────────────────────── */}
                <TabsContent value="info">
                  {infoDraft && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <Field label="Code *">
                          <Input
                            value={infoDraft.code}
                            onChange={(e) =>
                              setInfoDraft({
                                ...infoDraft,
                                code: e.target.value.toUpperCase(),
                              })
                            }
                          />
                        </Field>
                        <Field label="Name *">
                          <Input
                            value={infoDraft.name}
                            onChange={(e) =>
                              setInfoDraft({
                                ...infoDraft,
                                name: e.target.value,
                                slug: infoDraft.slug
                                  ? infoDraft.slug
                                  : slugify(e.target.value),
                              })
                            }
                          />
                        </Field>
                        <Field label="Slug">
                          <Input
                            value={infoDraft.slug}
                            onChange={(e) =>
                              setInfoDraft({
                                ...infoDraft,
                                slug: e.target.value,
                              })
                            }
                            placeholder="auto-from-name"
                          />
                        </Field>
                        <Field label="Category">
                          <Input
                            value={infoDraft.category}
                            onChange={(e) =>
                              setInfoDraft({
                                ...infoDraft,
                                category: e.target.value,
                              })
                            }
                            placeholder="PINJAMAN, KETERANGAN, ..."
                          />
                        </Field>
                        <Field label="Document Prefix">
                          <Input
                            value={infoDraft.document_prefix}
                            onChange={(e) =>
                              setInfoDraft({
                                ...infoDraft,
                                document_prefix: e.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="Description" full>
                          <textarea
                            value={infoDraft.description}
                            onChange={(e) =>
                              setInfoDraft({
                                ...infoDraft,
                                description: e.target.value,
                              })
                            }
                            rows={3}
                            className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary resize-y"
                          />
                        </Field>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                        <SwitchField
                          label="Aktif"
                          desc="Template bisa digunakan untuk membuat submission."
                          checked={infoDraft.is_active}
                          onChange={(v) =>
                            setInfoDraft({ ...infoDraft, is_active: v })
                          }
                        />
                        <SwitchField
                          label="Publik"
                          desc="Dapat diakses tanpa login di /public/forms/:slug."
                          checked={infoDraft.is_public}
                          onChange={(v) =>
                            setInfoDraft({ ...infoDraft, is_public: v })
                          }
                        />
                        <SwitchField
                          label="Wajib Login"
                          desc="Pemohon harus login untuk mengajukan."
                          checked={infoDraft.require_auth}
                          onChange={(v) =>
                            setInfoDraft({ ...infoDraft, require_auth: v })
                          }
                        />
                      </div>

                      <div className="flex justify-end pt-2">
                        <Button
                          size="sm"
                          onClick={saveInfo}
                          disabled={updateMut.isPending}
                        >
                          {updateMut.isPending ? "Menyimpan..." : "Simpan Info"}
                        </Button>
                      </div>
                    </div>
                  )}
                </TabsContent>

                {/* ── Schema ─────────────────────────────────── */}
                <TabsContent value="schema">
                  <div className="space-y-2">
                    <div className="rounded-md border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 p-2.5 text-xs text-blue-700 dark:text-blue-400">
                      Edit <code>rjsf_schema</code> + <code>ui_schema</code>{" "}
                      sebagai JSON. Setiap save akan membuat versi baru.
                    </div>
                    <FormSchemaEditor
                      schema={current.rjsf_schema ?? {}}
                      uiSchema={current.ui_schema ?? {}}
                      onChange={(s, u) => saveSchema(s, u)}
                    />
                  </div>
                </TabsContent>

                {/* ── Approval Flow ──────────────────────────── */}
                <TabsContent value="approval">
                  <div className="space-y-3">
                    <p className="text-xs text-zinc-500">
                      Alur approval yang terpasang pada template ini.
                    </p>
                    {(current.approval_flows ?? []).length === 0 ? (
                      <p className="text-xs text-zinc-400 italic py-2">
                        Belum ada alur. Pasang salah satu di bawah.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {(current.approval_flows ?? []).map((f: { approval_flow_id: string; ordinal: number; mode: string }) => {
                          const flow = flowsQ.data?.data.find(
                            (x) => x.id === f.approval_flow_id,
                          )
                          return (
                            <div
                              key={f.approval_flow_id}
                              className="flex items-center gap-2 p-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50"
                            >
                              <Badge variant="secondary" className="text-[10px]">
                                #{f.ordinal}
                              </Badge>
                              <Badge variant="outline" className="text-[10px]">
                                {f.mode}
                              </Badge>
                              <span className="text-sm flex-1 truncate">
                                {flow?.name ?? f.approval_flow_id}
                              </span>
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() => handleDetach(f.approval_flow_id)}
                                className="text-red-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    <div className="border-t border-zinc-100 dark:border-zinc-800 pt-3">
                      <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                        Pasang alur yang ada
                      </p>
                      <div className="flex gap-2">
                        <select
                          id="attach-flow-select"
                          className="flex-1 h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                        >
                          <option value="">— Pilih flow —</option>
                          {flowsQ.data?.data.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name} ({f.steps.length} steps)
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          onClick={() => {
                            const sel = document.getElementById(
                              "attach-flow-select",
                            ) as HTMLSelectElement | null
                            if (sel?.value) handleAttach(sel.value)
                          }}
                        >
                          Pasang
                        </Button>
                      </div>
                      <Button
                        size="xs"
                        variant="link"
                        onClick={() => navigate("/admin/approval-flows")}
                        className="mt-2"
                      >
                        Buat alur baru →
                      </Button>
                    </div>
                  </div>
                </TabsContent>

                {/* ── Render Template ──────────────────────── */}
                <TabsContent value="render">
                  <RenderTemplateEditor
                    templateId={current.id}
                    initial={current.render_template ?? ""}
                    onSaved={() => detailQ.refetch()}
                  />
                </TabsContent>

                {/* ── Versions ─────────────────────────────── */}
                <TabsContent value="versions">
                  <div className="space-y-2">
                    {versionsQ.isLoading ? (
                      <div className="flex justify-center py-6">
                        <Spinner size="sm" showDots={false} />
                      </div>
                    ) : (versionsQ.data ?? []).length === 0 ? (
                      <p className="text-xs text-zinc-400 italic py-2">
                        Belum ada versi. Edit schema atau render template
                        untuk membuat versi baru.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {(versionsQ.data ?? []).map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center gap-2 p-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50"
                          >
                            <Badge
                              variant="secondary"
                              className="text-[10px] font-mono"
                            >
                              v{v.version}
                            </Badge>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs text-zinc-700 dark:text-zinc-300 truncate">
                                {v.change_note || "(no change note)"}
                              </p>
                              <p className="text-[10px] text-zinc-400">
                                {v.created_at
                                  ? new Date(v.created_at * 1000).toLocaleString()
                                  : ""}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </Card>
          )}
        </div>
      </div>

      {/* ── New form dialog ──────────────────────────────────────── */}
      <Dialog open={showNew} onOpenChange={setShowNew}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buat Form Template Baru</DialogTitle>
            <DialogDescription>
              Anda akan diarahkan ke tab Schema setelah template tercipta.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Code *">
              <Input
                value={newForm.code}
                onChange={(e) =>
                  setNewForm({ ...newForm, code: e.target.value })
                }
                placeholder="TPL-LETTER-001"
              />
            </Field>
            <Field label="Name *">
              <Input
                value={newForm.name}
                onChange={(e) =>
                  setNewForm({ ...newForm, name: e.target.value })
                }
                placeholder="Surat Peminjaman Lab"
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Slug">
                <Input
                  value={newForm.slug}
                  onChange={(e) =>
                    setNewForm({ ...newForm, slug: e.target.value })
                  }
                  placeholder="auto"
                />
              </Field>
              <Field label="Document Prefix">
                <Input
                  value={newForm.document_prefix}
                  onChange={(e) =>
                    setNewForm({
                      ...newForm,
                      document_prefix: e.target.value,
                    })
                  }
                />
              </Field>
            </div>
            <Field label="Category">
              <Input
                value={newForm.category}
                onChange={(e) =>
                  setNewForm({ ...newForm, category: e.target.value })
                }
                placeholder="PINJAMAN, KETERANGAN, ..."
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setShowNew(false)}
            >
              Batal
            </Button>
            <Button
              onClick={handleCreate}
              disabled={
                createMut.isPending ||
                !newForm.code.trim() ||
                !newForm.name.trim()
              }
            >
              {createMut.isPending ? "Membuat..." : "Buat"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Field({
  label,
  children,
  full = false,
}: {
  label: string
  children: React.ReactNode
  full?: boolean
}) {
  return (
    <div className={cn(!full && "space-y-1")}>
      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
        {label}
      </label>
      {children}
    </div>
  )
}

function SwitchField({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string
  desc: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-2 p-2.5 rounded-md border border-zinc-100 dark:border-zinc-800">
      <div>
        <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {label}
        </p>
        <p className="text-[10px] text-zinc-500">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

function RenderTemplateEditor({
  templateId,
  initial,
  onSaved,
}: {
  templateId: string
  initial: string
  onSaved: () => void
}) {
  const [text, setText] = useState(initial)
  const publishMut = usePublishFormTemplate()
  // Get schema for this template (re-fetched in parent — but we need it here too
  // for the publish call. We pull the latest from the existing detail query via
  // a small workaround: re-use parent's data via window. Simpler: the publish
  // endpoint takes render_template as part of the version payload — we need
  // the rjsf_schema & ui_schema too. Fetch detail here.
  const detailQ = useFormTemplate(templateId)
  const cur = detailQ.data

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    setText(initial)
  }, [initial])

  const handleSave = () => {
    if (!cur) return
    publishMut.mutate(
      {
        id: templateId,
        data: {
          rjsf_schema: cur.rjsf_schema ?? {},
          ui_schema: cur.ui_schema ?? {},
          render_template: text,
          change_note: "Updated render template",
        },
      },
      { onSuccess: () => onSaved() },
    )
  }

  const vars = useMemo(() => {
    const props = ((cur?.rjsf_schema ?? {}) as RJSFSchema)
      .properties as Record<string, unknown> | undefined
    return Object.keys(props ?? {}).map((k) => `{{${k}}}`)
  }, [cur?.rjsf_schema])

  return (
    <div className="space-y-2">
      <div className="rounded-md border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 p-2.5 text-xs text-amber-700 dark:text-amber-400">
        Template HTML untuk letter. Variabel tersedia:{" "}
        {vars.length === 0 ? (
          <em>belum ada</em>
        ) : (
          <code className="font-mono">{vars.join(" · ")}</code>
        )}
      </div>
      <div className="rounded-md border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <Editor
          height="320px"
          defaultLanguage="html"
          value={text}
          onChange={(v) => setText(v ?? "")}
          options={{
            minimap: { enabled: false },
            fontSize: 12,
            lineNumbers: "on",
            tabSize: 2,
            formatOnPaste: true,
            wordWrap: "on",
            scrollBeyondLastLine: false,
          }}
        />
      </div>
      <div className="flex justify-end">
        <Button
          size="sm"
          onClick={handleSave}
          disabled={publishMut.isPending}
        >
          {publishMut.isPending ? "Menyimpan..." : "Publikasikan Versi"}
        </Button>
      </div>
    </div>
  )
}
