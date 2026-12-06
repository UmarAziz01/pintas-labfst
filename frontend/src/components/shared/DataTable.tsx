import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import * as XLSX from "xlsx"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Columns3,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LoadingOverlay } from "@/components/LoadingOverlay"
import { OptionSelect } from "@/components/ui/option-select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export interface DataTableColumn<T extends Record<string, unknown>> {
  key: string
  label: string
  defaultVisible?: boolean
  sortable?: boolean
  editable?: boolean
  editableOnEdit?: boolean
  requiredOnCreate?: boolean
  inputType?: "text" | "email" | "select" | "color"
  options?: Array<{ value: string; label: string }>
  placeholder?: string
  defaultValue?: string
  render?: (row: T) => ReactNode
  getValue?: (row: T) => string
  /**
   * Nilai form saat baris diedit. Defaultnya `getValue`, tetapi untuk kolom
   * select `getValue` biasanya mengembalikan teks tampilan — bukan nilai opsi.
   */
  getEditValue?: (row: T) => string
}

interface DataTableProps<T extends Record<string, unknown>> {
  tableId: string
  columns: DataTableColumn<T>[]
  data: T[]
  getRowId: (row: T) => string
  isLoading?: boolean
  searchPlaceholder?: string
  emptyMessage?: string
  createLabel?: string
  onInlineCreate?: (values: Record<string, string>) => Promise<void>
  onInlineUpdate?: (row: T, values: Record<string, string>) => Promise<void>
  onInlineDelete?: (row: T) => Promise<void>
  onExportCsv?: () => void
  onExportJson?: () => void
  onImportFile?: (file: File) => Promise<void>
  onDownloadTemplate?: () => void
  enableSelection?: boolean
  renderBulkActions?: (ctx: {
    selectedIds: string[]
    selectedRows: T[]
    clearSelection: () => void
  }) => ReactNode
  rowActions?: (row: T) => ReactNode
  toolbarExtra?: ReactNode
}

interface ColumnConfigState {
  order: string[]
  hidden: string[]
}

function loadColConfig(tableId: string, columns: DataTableColumn<any>[]): ColumnConfigState {
  const defaultOrder = columns.map((c) => c.key)
  const defaultHidden = columns.filter((c) => c.defaultVisible === false).map((c) => c.key)
  if (typeof window === "undefined") {
    return { order: defaultOrder, hidden: defaultHidden }
  }
  try {
    const raw = window.localStorage.getItem(`pintas_table_cfg_${tableId}`)
    if (!raw) return { order: defaultOrder, hidden: defaultHidden }
    const parsed = JSON.parse(raw) as Partial<ColumnConfigState>
    const validSet = new Set(defaultOrder)
    const savedOrder = Array.isArray(parsed.order)
      ? parsed.order.filter((k) => validSet.has(k))
      : []
    const missing = defaultOrder.filter((k) => !savedOrder.includes(k))
    return {
      order: [...savedOrder, ...missing],
      hidden: Array.isArray(parsed.hidden)
        ? parsed.hidden.filter((k) => validSet.has(k))
        : defaultHidden,
    }
  } catch {
    return { order: defaultOrder, hidden: defaultHidden }
  }
}

export function DataTable<T extends Record<string, unknown>>({
  tableId,
  columns,
  data,
  getRowId,
  isLoading = false,
  searchPlaceholder = "Cari data...",
  emptyMessage = "Belum ada data.",
  createLabel = "Tambah Baris",
  onInlineCreate,
  onInlineUpdate,
  onInlineDelete,
  onExportCsv,
  onExportJson,
  onImportFile,
  onDownloadTemplate,
  enableSelection = false,
  renderBulkActions,
  rowActions,
  toolbarExtra,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("")
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc")
  const [colConfig, setColConfig] = useState<ColumnConfigState>(() =>
    loadColConfig(tableId, columns),
  )

  const [isCreating, setIsCreating] = useState(false)
  const [createValues, setCreateValues] = useState<Record<string, string>>({})
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValues, setEditValues] = useState<Record<string, string>>({})
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem(`pintas_table_cfg_${tableId}`, JSON.stringify(colConfig))
    } catch {
      /* ignore */
    }
  }, [tableId, colConfig])

  const colMap = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns])

  const orderedColumns = useMemo(
    () =>
      colConfig.order
        .map((key) => colMap.get(key))
        .filter((c): c is DataTableColumn<T> => Boolean(c)),
    [colConfig.order, colMap],
  )

  const visibleColumns = useMemo(
    () => orderedColumns.filter((c) => !colConfig.hidden.includes(c.key)),
    [orderedColumns, colConfig.hidden],
  )

  const filteredData = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = q
      ? data.filter((row) =>
          columns.some((col) => {
            const raw = col.getValue ? col.getValue(row) : String(row[col.key] ?? "")
            return raw.toLowerCase().includes(q)
          }),
        )
      : data

    if (!sortKey) return base
    const col = colMap.get(sortKey)
    if (!col) return base
    return [...base].sort((a, b) => {
      const va = (col.getValue ? col.getValue(a) : String(a[sortKey] ?? "")).toLowerCase()
      const vb = (col.getValue ? col.getValue(b) : String(b[sortKey] ?? "")).toLowerCase()
      const cmp = va.localeCompare(vb)
      return sortDir === "asc" ? cmp : -cmp
    })
  }, [data, search, sortKey, sortDir, columns, colMap])

  const toggleColumnVisibility = (key: string) => {
    setColConfig((prev) => {
      const isHidden = prev.hidden.includes(key)
      if (!isHidden && prev.order.length - prev.hidden.length <= 1) {
        return prev // Keep at least 1 column visible
      }
      return {
        ...prev,
        hidden: isHidden ? prev.hidden.filter((k) => k !== key) : [...prev.hidden, key],
      }
    })
  }

  const moveColumn = (key: string, dir: -1 | 1) => {
    setColConfig((prev) => {
      const idx = prev.order.indexOf(key)
      const target = idx + dir
      if (idx < 0 || target < 0 || target >= prev.order.length) return prev
      const next = [...prev.order]
      ;[next[idx], next[target]] = [next[target], next[idx]]
      return { ...prev, order: next }
    })
  }

  const resetColumns = () => {
    setColConfig({
      order: columns.map((c) => c.key),
      hidden: columns.filter((c) => c.defaultVisible === false).map((c) => c.key),
    })
  }

  const startCreate = () => {
    const defaults: Record<string, string> = {}
    for (const c of columns) {
      if (c.editable) {
        defaults[c.key] = c.defaultValue ?? (c.options?.[0]?.value ?? "")
      }
    }
    setCreateValues(defaults)
    setIsCreating(true)
    setEditingId(null)
  }

  const handleSaveCreate = async () => {
    if (!onInlineCreate) return
    setSubmitting(true)
    try {
      await onInlineCreate(createValues)
      setIsCreating(false)
      setCreateValues({})
    } finally {
      setSubmitting(false)
    }
  }

  const startEdit = (row: T) => {
    const values: Record<string, string> = {}
    for (const c of columns) {
      if (c.editable) {
        if (c.getEditValue) {
          values[c.key] = c.getEditValue(row)
        } else {
          values[c.key] = c.getValue ? c.getValue(row) : String(row[c.key] ?? "")
        }
      }
    }
    setEditingId(getRowId(row))
    setEditValues(values)
    setIsCreating(false)
  }

  const handleSaveEdit = async (row: T) => {
    if (!onInlineUpdate) return
    setSubmitting(true)
    try {
      await onInlineUpdate(row, editValues)
      setEditingId(null)
      setEditValues({})
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = async (row: T) => {
    if (!onInlineDelete) return
    setSubmitting(true)
    try {
      await onInlineDelete(row)
      setConfirmDeleteId(null)
    } finally {
      setSubmitting(false)
    }
  }

  const renderInlineInput = (
    col: DataTableColumn<T>,
    values: Record<string, string>,
    setValues: (next: Record<string, string>) => void,
  ) => {
    const val = values[col.key] ?? ""
    if (col.inputType === "select" && col.options) {
      return (
        <OptionSelect
          value={val}
          onChange={(next) => setValues({ ...values, [col.key]: next })}
          options={col.options}
          aria-label={col.label}
          className="h-8 text-xs"
        />
      )
    }
    if (col.inputType === "color") {
      return (
        <input
          type="color"
          value={val || "#10B981"}
          onChange={(e) => setValues({ ...values, [col.key]: e.target.value })}
          className="h-8 w-12 rounded border bg-background p-0.5 cursor-pointer"
        />
      )
    }
    return (
      <Input
        type={col.inputType ?? "text"}
        value={val}
        onChange={(e) => setValues({ ...values, [col.key]: e.target.value })}
        placeholder={col.placeholder ?? col.label}
        className="h-8 text-xs"
      />
    )
  }

  const showActionsCol = Boolean(onInlineUpdate || onInlineCreate || onInlineDelete || rowActions)
  const selectedRows = useMemo(
    () => data.filter((r) => selectedIds.has(getRowId(r))),
    [data, selectedIds, getRowId],
  )
  const allFilteredSelected =
    filteredData.length > 0 && filteredData.every((r) => selectedIds.has(getRowId(r)))

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allFilteredSelected) {
        filteredData.forEach((r) => next.delete(getRowId(r)))
      } else {
        filteredData.forEach((r) => next.add(getRowId(r)))
      }
      return next
    })
  }

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const buildExportRows = () =>
    filteredData.map((row) => {
      const obj: Record<string, string> = {}
      for (const col of visibleColumns) {
        obj[col.key] = col.getValue ? col.getValue(row) : String(row[col.key] ?? "")
      }
      return obj
    })

  const handleBuiltInExportXlsx = () => {
    const rows = buildExportRows()
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "Data")
    XLSX.writeFile(wb, `${tableId}-export.xlsx`)
  }

  const handleBuiltInExportCsv = () => {
    const rows = buildExportRows()
    const headers = visibleColumns.map((c) => c.key)
    const csvLines = [
      headers.join(","),
      ...rows.map((r) =>
        headers.map((h) => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(","),
      ),
    ]
    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${tableId}-export.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleBuiltInExportJson = () => {
    const blob = new Blob([JSON.stringify(buildExportRows(), null, 2)], {
      type: "application/json",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${tableId}-export.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleBuiltInTemplateXlsx = () => {
    const editableCols = columns.filter((c) => c.editable)
    const sample: Record<string, string> = {}
    for (const c of editableCols) {
      sample[c.key] = c.defaultValue ?? c.placeholder ?? ""
    }
    const ws = XLSX.utils.json_to_sheet([sample])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "Template")
    XLSX.writeFile(wb, `template-${tableId}.xlsx`)
  }

  const handleBuiltInImport = async (file: File) => {
    if (onImportFile) {
      await onImportFile(file)
      return
    }
    if (!onInlineCreate) return
    const lower = file.name.toLowerCase()
    let rows: Array<Record<string, string>> = []
    if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: "array" })
      const sheet = wb.Sheets[wb.SheetNames[0]]
      if (sheet) {
        rows = XLSX.utils
          .sheet_to_json<Record<string, unknown>>(sheet, { defval: "" })
          .map((r) => {
            const out: Record<string, string> = {}
            for (const [k, v] of Object.entries(r)) {
              const s = String(v ?? "").trim()
              if (s !== "") out[k.trim()] = s
            }
            return out
          })
      }
    } else if (lower.endsWith(".json")) {
      const parsed = JSON.parse(await file.text()) as unknown
      if (Array.isArray(parsed)) rows = parsed as Array<Record<string, string>>
    } else {
      const lines = (await file.text())
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      if (lines.length >= 2) {
        const delim = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ","
        const headers = lines[0].split(delim).map((h) => h.replace(/^"|"$/g, "").trim())
        rows = lines.slice(1).map((line) => {
          const cols = line.split(delim)
          const obj: Record<string, string> = {}
          headers.forEach((h, i) => {
            const val = (cols[i] ?? "").replace(/^"|"$/g, "").trim()
            if (val !== "") obj[h] = val
          })
          return obj
        })
      }
    }
    for (const r of rows) {
      await onInlineCreate(r)
    }
  }

  return (
    <div className="space-y-3">
      {/* Toolbar: Search + Column Settings + Inline Create Trigger */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="pl-8 h-8 text-xs"
            />
          </div>
          {toolbarExtra}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(onImportFile || onInlineCreate) && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ""
                  if (!file) return
                  setSubmitting(true)
                  void handleBuiltInImport(file).finally(() => setSubmitting(false))
                }}
              />
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" disabled={submitting}>
                      <Upload className="h-3.5 w-3.5" />
                      <span>Import</span>
                    </Button>
                  }
                />
                <DropdownMenuContent align="end" className="w-52 p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent"
                  >
                    Pilih File XLSX / CSV / JSON...
                  </button>
                  <button
                    type="button"
                    onClick={handleBuiltInTemplateXlsx}
                    className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent text-muted-foreground"
                  >
                    Unduh Template XLSX
                  </button>
                  {onDownloadTemplate && (
                    <button
                      type="button"
                      onClick={onDownloadTemplate}
                      className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent text-muted-foreground"
                    >
                      Unduh Template CSV
                    </button>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                  <Download className="h-3.5 w-3.5" />
                  <span>Export</span>
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-40 p-1.5 space-y-1">
              <button
                type="button"
                onClick={handleBuiltInExportXlsx}
                className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent font-medium"
              >
                Export XLSX
              </button>
              <button
                type="button"
                onClick={onExportCsv ?? handleBuiltInExportCsv}
                className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={onExportJson ?? handleBuiltInExportJson}
                className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent"
              >
                Export JSON
              </button>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                  <Columns3 className="h-3.5 w-3.5" />
                  <span>Kolom ({visibleColumns.length}/{columns.length})</span>
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-64 p-2 space-y-1.5">
              <div className="flex items-center justify-between px-1 pb-1 border-b">
                <span className="text-xs font-semibold">Atur Kolom & Urutan</span>
                <button
                  type="button"
                  onClick={resetColumns}
                  className="text-[11px] text-primary hover:underline inline-flex items-center gap-1"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1">
                {orderedColumns.map((col, idx) => {
                  const visible = !colConfig.hidden.includes(col.key)
                  return (
                    <div
                      key={col.key}
                      className="flex items-center justify-between gap-1 rounded px-1.5 py-1 hover:bg-accent/60 text-xs"
                    >
                      <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={visible}
                          onChange={() => toggleColumnVisibility(col.key)}
                          className="rounded border-border accent-primary"
                        />
                        <span className="truncate">{col.label}</span>
                      </label>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveColumn(col.key, -1)}
                          className="p-0.5 rounded hover:bg-background disabled:opacity-30"
                          title="Geser ke atas / kiri"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedColumns.length - 1}
                          onClick={() => moveColumn(col.key, 1)}
                          className="p-0.5 rounded hover:bg-background disabled:opacity-30"
                          title="Geser ke bawah / kanan"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          {onInlineCreate && !isCreating && (
            <Button size="sm" className="h-8 text-xs gap-1.5" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" />
              <span>{createLabel}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <LoadingOverlay label="Memuat data tabel..." />
      ) : (
        <div className="rounded-lg border overflow-x-auto bg-card">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 border-b">
              <tr>
                {enableSelection && (
                  <th className="w-9 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua baris"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      className="rounded border-border accent-primary cursor-pointer"
                    />
                  </th>
                )}
                {visibleColumns.map((col) => (
                  <th key={col.key} className="text-left font-semibold px-3 py-2.5 whitespace-nowrap">
                    {col.sortable !== false ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (sortKey === col.key) {
                            setSortDir((d) => (d === "asc" ? "desc" : "asc"))
                          } else {
                            setSortKey(col.key)
                            setSortDir("asc")
                          }
                        }}
                        className="inline-flex items-center gap-1 hover:text-primary"
                      >
                        <span>{col.label}</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                ))}
                {showActionsCol && (
                  <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {/* Inline Create Row */}
              {isCreating && onInlineCreate && (
                <tr className="bg-primary/5">
                  {enableSelection && <td className="px-3 py-2" />}
                  {visibleColumns.map((col) => (
                    <td key={col.key} className="px-3 py-2 align-middle">
                      {col.editable ? (
                        renderInlineInput(col, createValues, setCreateValues)
                      ) : (
                        <span className="text-[11px] text-muted-foreground italic">Otomatis</span>
                      )}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        className="h-7 px-2 text-xs"
                        disabled={submitting}
                        onClick={() => void handleSaveCreate()}
                      >
                        <Check className="h-3.5 w-3.5 mr-1" /> Simpan
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        disabled={submitting}
                        onClick={() => setIsCreating(false)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              )}

              {filteredData.length === 0 && !isCreating ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + (showActionsCol ? 1 : 0) + (enableSelection ? 1 : 0)}
                    className="px-3 py-8 text-center text-muted-foreground"
                  >
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                filteredData.map((row) => {
                  const rowId = getRowId(row)
                  const isEditing = editingId === rowId
                  const isSelected = selectedIds.has(rowId)
                  return (
                    <tr
                      key={rowId}
                      className={`hover:bg-muted/30 transition-colors ${isSelected ? "bg-primary/5" : ""}`}
                    >
                      {enableSelection && (
                        <td className="px-3 py-2.5 text-center align-middle">
                          <input
                            type="checkbox"
                            aria-label="Pilih baris"
                            checked={isSelected}
                            onChange={() => toggleSelectRow(rowId)}
                            className="rounded border-border accent-primary cursor-pointer"
                          />
                        </td>
                      )}
                      {visibleColumns.map((col) => (
                        <td key={col.key} className="px-3 py-2.5 align-middle">
                          {isEditing && (col.editableOnEdit ?? col.editable)
                            ? renderInlineInput(col, editValues, setEditValues)
                            : col.render
                              ? col.render(row)
                              : String(row[col.key] ?? "-")}
                        </td>
                      ))}
                      {showActionsCol && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                className="h-7 px-2 text-xs"
                                disabled={submitting}
                                onClick={() => void handleSaveEdit(row)}
                              >
                                <Check className="h-3.5 w-3.5 mr-1" /> Simpan
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                disabled={submitting}
                                onClick={() => setEditingId(null)}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : confirmDeleteId === rowId ? (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 px-2 text-xs"
                                disabled={submitting}
                                onClick={() => void handleConfirmDelete(row)}
                              >
                                Hapus
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                disabled={submitting}
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Batal
                              </Button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              {onInlineUpdate && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => startEdit(row)}
                                >
                                  <Pencil className="h-3 w-3 mr-1" /> Edit
                                </Button>
                              )}
                              {rowActions?.(row)}
                              {onInlineDelete && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                                  onClick={() => setConfirmDeleteId(rowId)}
                                  title="Soft Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}
      {/* Sticky Floating Bulk Action Bar (no scrolling needed) */}
      {enableSelection && selectedIds.size > 0 && renderBulkActions && (
        <div className="sticky bottom-3 z-30 rounded-xl border border-primary/30 bg-card/95 backdrop-blur shadow-xl p-3">
          {renderBulkActions({
            selectedIds: Array.from(selectedIds),
            selectedRows,
            clearSelection: () => setSelectedIds(new Set()),
          })}
        </div>
      )}
    </div>
  )
}
