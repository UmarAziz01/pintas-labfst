import { useState, useCallback } from "react"
import { Plus, Eye, Copy, Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import { useCrudMutation } from "@/lib/queryAdapter"
import {
  useLetterTemplates,
  useCreateLetterTemplate,
  useUpdateLetterTemplate,
  useDeleteLetterTemplate,
} from "@/api/hooks"
import type { LetterTemplate } from "@/api/endpoints/api.service"
import { FormSchemaEditor, type FormField } from "./FormSchemaEditor"
import { ApprovalFlowEditor, type ApprovalStep } from "./ApprovalFlowEditor"
import { VariableInserter } from "./VariableInserter"
import { cn } from "@/lib/utils"

const CATEGORIES = [
  { value: "", label: "— Pilih Kategori —" },
  { value: "PINJAMAN", label: "Peminjaman" },
  { value: "PERSONAL", label: "Personal" },
  { value: "KETERANGAN", label: "Keterangan" },
  { value: "IZIN", label: "Izin" },
  { value: "REKOMENDASI", label: "Rekomendasi" },
  { value: "LAINNYA", label: "Lainnya" },
]

interface TemplateForm {
  code: string
  slug: string
  name: string
  category: string
  template_html: string
  form_schema: FormField[]
  approval_flow_schema: ApprovalStep[]
  is_active: boolean
}

const EMPTY_FORM: TemplateForm = {
  code: "",
  slug: "",
  name: "",
  category: "",
  template_html: "<p>Ketik isi surat di sini...</p>",
  form_schema: [],
  approval_flow_schema: [],
  is_active: true,
}

type TabKey = "info" | "fields" | "approval" | "content"

const TABS: { key: TabKey; label: string }[] = [
  { key: "info", label: "Info Dasar" },
  { key: "fields", label: "Field Form" },
  { key: "approval", label: "Alur Approval" },
  { key: "content", label: "Isi Surat" },
]

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .trim()
}

function parseFormSchema(raw?: string | null): FormField[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return parsed.fields ?? []
  } catch {
    return []
  }
}

function serializeFormSchema(fields: FormField[]): string {
  return JSON.stringify({ fields })
}

function parseApprovalSchema(raw?: string | null): ApprovalStep[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return parsed.steps ?? []
  } catch {
    return []
  }
}

function serializeApprovalSchema(steps: ApprovalStep[]): string {
  return JSON.stringify({ steps })
}

export default function LetterTemplatesPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState("")
  const [filterCategory, setFilterCategory] = useState("")
  const [filterActive, setFilterActive] = useState<string>("")

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<TemplateForm>(EMPTY_FORM)
  const [activeTab, setActiveTab] = useState<TabKey>("info")
  const [showPreview, setShowPreview] = useState(false)
  const [showVarInserter, setShowVarInserter] = useState(false)

  const listQ = useLetterTemplates({
    page,
    page_size: pageSize,
    name: search || "",
    category: filterCategory || "",
    is_active: filterActive || "",
  })
  const rows: LetterTemplate[] = listQ.data?.data ?? []
  const total = listQ.data?.total ?? 0

  const createMut = useCreateLetterTemplate()
  const updateMut = useUpdateLetterTemplate()
  const deleteMut = useDeleteLetterTemplate()

  const addMut = useCrudMutation({
    mutator: (data: TemplateForm) =>
      createMut.mutateAsync({
        code: data.code.toUpperCase(),
        slug: data.slug || slugify(data.name),
        name: data.name,
        category: data.category || undefined,
        template_html: data.template_html,
        form_schema: serializeFormSchema(data.form_schema),
        approval_flow_schema: serializeApprovalSchema(data.approval_flow_schema),
        is_active: data.is_active,
      }),
    invalidateKey: ["letters", "templates"],
  })

  const updateMut2 = useCrudMutation({
    mutator: (vars: { id: string; data: TemplateForm }) =>
      updateMut.mutateAsync({
        id: vars.id,
        data: {
          code: vars.data.code.toUpperCase(),
          slug: vars.data.slug || slugify(vars.data.name),
          name: vars.data.name,
          category: vars.data.category || undefined,
          template_html: vars.data.template_html,
          form_schema: serializeFormSchema(vars.data.form_schema),
          approval_flow_schema: serializeApprovalSchema(vars.data.approval_flow_schema),
          is_active: vars.data.is_active,
        },
      }),
    invalidateKey: ["letters", "templates"],
  })

  const delMut = useCrudMutation({
    mutator: (id: string) => deleteMut.mutateAsync(id),
    invalidateKey: ["letters", "templates"],
  })

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const loadTemplate = useCallback((t: LetterTemplate) => {
    setForm({
      code: t.code,
      slug: t.slug ?? slugify(t.name),
      name: t.name,
      category: t.category ?? "",
      template_html: t.template_html,
      form_schema: parseFormSchema(t.form_schema),
      approval_flow_schema: parseApprovalSchema(t.approval_flow_schema),
      is_active: t.is_active ?? true,
    })
    setActiveTab("info")
    setShowPreview(false)
  }, [])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.code || !form.name) return
    if (editingId) {
      updateMut2.mutate({ id: editingId, data: form })
    } else {
      addMut.mutate(form)
    }
    setEditingId(null)
    setForm(EMPTY_FORM)
    splitEditorStore.closePanel()
  }

  const openAdd = () => {
    splitEditorStore.openPanel()
    setEditingId("")
    setForm(EMPTY_FORM)
    setActiveTab("info")
    setShowPreview(false)
  }

  const openEdit = (r: LetterTemplate) => {
    splitEditorStore.openPanel()
    setEditingId(r.id)
    loadTemplate(r)
  }

  const closeEditor = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    splitEditorStore.closePanel()
  }

  const handleDelete = (id: string) => {
    if (!confirm("Hapus template ini?")) return
    delMut.mutate(id)
  }

  const insertVariable = (variable: string) => {
    setForm((f) => ({
      ...f,
      template_html: f.template_html + variable,
    }))
  }

  // Auto-generate slug from name if slug is empty
  const handleNameChange = (name: string) => {
    setForm((f) => ({
      ...f,
      name,
      slug: f.slug ? f.slug : slugify(name),
    }))
  }

  const columns: Column<LetterTemplate>[] = [
    {
      key: "code",
      label: "Kode",
      render: (r) => (
        <span className="font-mono font-semibold text-primary text-xs">{r.code}</span>
      ),
    },
    {
      key: "name",
      label: "Nama Template",
      render: (r) => (
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">
            {r.name}
          </p>
          {r.slug && (
            <p className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate flex items-center gap-1">
              <Link2 className="h-3 w-3 shrink-0" />
              /letter/{r.slug}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "category",
      label: "Kategori",
      render: (r) =>
        r.category ? (
          <Badge variant="outline">{r.category}</Badge>
        ) : (
          <span className="text-zinc-400">—</span>
        ),
    },
    {
      key: "fields",
      label: "Field",
      render: (r) => {
        const fields = parseFormSchema(r.form_schema)
        return fields.length > 0 ? (
          <Badge variant="secondary">{fields.length} field</Badge>
        ) : (
          <span className="text-zinc-400 text-xs">—</span>
        )
      },
    },
    {
      key: "steps",
      label: "Approval",
      render: (r) => {
        const steps = parseApprovalSchema(r.approval_flow_schema)
        return steps.length > 0 ? (
          <div className="flex gap-0.5">
            {steps.slice(0, 3).map((s) => (
              <Badge key={s.step} variant="outline" className="text-[10px] px-1.5">
                {s.step}.{s.role}
              </Badge>
            ))}
            {steps.length > 3 && (
              <Badge variant="outline" className="text-[10px] px-1.5">
                +{steps.length - 3}
              </Badge>
            )}
          </div>
        ) : (
          <span className="text-zinc-400 text-xs">—</span>
        )
      },
    },
    {
      key: "is_active",
      label: "Status",
      render: (r) => (
        <Badge variant={r.is_active ? "default" : "secondary"}>
          {r.is_active ? "Aktif" : "Nonaktif"}
        </Badge>
      ),
    },
  ]

  // Get fields from form_schema for variable inserter
  const formFieldOptions = form.form_schema.map((f) => ({
    key: f.key,
    label: f.label,
  }))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Surat", href: "/letter/templates" },
          { label: "Template" },
        ]}
        title="Template Surat"
        description="Kelola template surat dengan variabel dari database, field form input, dan alur approval自定义."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Template Baru" : "Edit Template"}
            onClose={closeEditor}
            saveLabel={isAdd ? "Simpan" : "Perbarui"}
            footerActions={
              <Button type="submit" form="template-form" size="sm">
                {isAdd ? "Simpan" : "Perbarui"}
              </Button>
            }
          >
            <form id="template-form" onSubmit={submit} className="flex flex-col h-full">
              {/* Tabs */}
              <div className="flex border-b border-zinc-200 dark:border-zinc-800 mb-4 -mt-1">
                {TABS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={cn(
                      "px-3 py-1.5 text-xs font-medium border-b-2 transition-colors -mb-px",
                      activeTab === tab.key
                        ? "border-primary text-primary"
                        : "border-transparent text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300",
                    )}
                  >
                    {tab.label}
                    {tab.key === "fields" && form.form_schema.length > 0 && (
                      <span className="ml-1 text-[10px] bg-primary/10 text-primary rounded-full px-1.5 py-0.5">
                        {form.form_schema.length}
                      </span>
                    )}
                    {tab.key === "approval" && form.approval_flow_schema.length > 0 && (
                      <span className="ml-1 text-[10px] bg-primary/10 text-primary rounded-full px-1.5 py-0.5">
                        {form.approval_flow_schema.length}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Tab content — takes remaining height */}
              <div className="flex-1 overflow-y-auto space-y-3">
                {/* ── Info Dasar ─────────────────────────────────── */}
                {activeTab === "info" && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Kode Template *
                      </label>
                      <Input
                        value={form.code}
                        onChange={(e) =>
                          setForm({ ...form, code: e.target.value.toUpperCase() })
                        }
                        placeholder="TPL-PINJAM-LAB"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Nama Template *
                      </label>
                      <Input
                        value={form.name}
                        onChange={(e) => handleNameChange(e.target.value)}
                        placeholder="Surat Peminjaman Lab"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        URL Slug
                        <span className="ml-1 font-normal text-zinc-400">
                          (untuk akses publik)
                        </span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-zinc-500 shrink-0">/letter/</span>
                        <Input
                          value={form.slug}
                          onChange={(e) =>
                            setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })
                          }
                          placeholder="peminjaman-lab"
                          className="flex-1"
                        />
                      </div>
                      {form.slug && (
                        <p className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-1">
                          <Copy className="h-3 w-3" />
                          /letter/{form.slug}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Kategori
                      </label>
                      <select
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value })}
                        className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-center justify-between py-1">
                      <div>
                        <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          Template Aktif
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Template aktif bisa digunakan untuk membuat surat.
                        </p>
                      </div>
                      <Switch
                        checked={form.is_active}
                        onCheckedChange={(v) => setForm({ ...form, is_active: v })}
                      />
                    </label>
                  </div>
                )}

                {/* ── Field Form ────────────────────────────────── */}
                {activeTab === "fields" && (
                  <div className="space-y-2">
                    <div className="rounded-md border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 p-2.5">
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        Field form adalah data yang harus diisi oleh pengaju surat
                        (misal: keperluannya apa, tanggal mulai, PC yang dipinjam).
                        Setelah disimpan, pengaju akan melihat form ini saat membuat surat.
                      </p>
                    </div>
                    <FormSchemaEditor
                      value={form.form_schema}
                      onChange={(fields) => setForm({ ...form, form_schema: fields })}
                    />
                  </div>
                )}

                {/* ── Approval Flow ───────────────────────────────── */}
                {activeTab === "approval" && (
                  <div className="space-y-2">
                    <div className="rounded-md border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 p-2.5">
                      <p className="text-xs text-blue-700 dark:text-blue-400">
                        Urutan langkah approval. Setiap langkah harus disetujui oleh
                        pengguna dengan role yang sesuai sebelum bisa ke langkah berikutnya.
                      </p>
                    </div>
                    <ApprovalFlowEditor
                      value={form.approval_flow_schema}
                      onChange={(steps) =>
                        setForm({ ...form, approval_flow_schema: steps })
                      }
                    />
                  </div>
                )}

                {/* ── Content HTML ──────────────────────────────── */}
                {activeTab === "content" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant={showPreview ? "default" : "outline"}
                          size="sm"
                          onClick={() => setShowPreview(false)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant={showPreview ? "outline" : "default"}
                          size="sm"
                          onClick={() => setShowPreview(true)}
                        >
                          <Eye className="h-3.5 w-3.5 mr-1" />
                          Preview
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowVarInserter(true)}
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" />
                        Sisipkan Variabel
                      </Button>
                    </div>

                    {showPreview ? (
                      <div className="border border-zinc-200 dark:border-zinc-800 rounded-md p-4 bg-white dark:bg-zinc-950 min-h-64">
                        <div
                          className="prose prose-sm dark:prose-invert max-w-none"
                          dangerouslySetInnerHTML={{
                            __html: form.template_html.replace(
                              /\{\{([^}]+)\}\}/g,
                              '<span class="bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1 rounded border border-amber-300 dark:border-amber-700 font-mono text-xs">{{$1}}</span>',
                            ),
                          }}
                        />
                      </div>
                    ) : (
                      <textarea
                        value={form.template_html}
                        onChange={(e) => setForm({ ...form, template_html: e.target.value })}
                        rows={14}
                        className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-800 dark:text-zinc-200 font-mono placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary resize-y"
                        placeholder="<p>Ketik isi surat di sini dengan variabel seperti {{user.full_name}}...</p>"
                      />
                    )}
                  </div>
                )}
              </div>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={rows}
          columns={columns}
          loading={listQ.isLoading}
          serverSide
          currentPage={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(sz) => {
            setPageSize(sz)
            setPage(1)
          }}
          onEdit={openEdit}
          onDelete={(r) => handleDelete(r.id)}
          searchPlaceholder="Cari template..."
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v)
            setPage(1)
          }}
          toolbar={
            <div className="flex items-center gap-2">
              <select
                value={filterCategory}
                onChange={(e) => {
                  setFilterCategory(e.target.value)
                  setPage(1)
                }}
                className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">Semua Kategori</option>
                {CATEGORIES.filter((c) => c.value).map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={filterActive}
                onChange={(e) => {
                  setFilterActive(e.target.value)
                  setPage(1)
                }}
                className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">Semua Status</option>
                <option value="true">Aktif</option>
                <option value="false">Nonaktif</option>
              </select>
              <Button size="sm" onClick={openAdd}>
                <Plus className="h-3.5 w-3.5 mr-1" />
                Template Baru
              </Button>
            </div>
          }
        />
      </CrudLayout>

      <VariableInserter
        open={showVarInserter}
        onOpenChange={setShowVarInserter}
        customFields={formFieldOptions}
        onInsert={insertVariable}
      />
    </div>
  )
}
