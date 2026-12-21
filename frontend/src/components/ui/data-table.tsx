"use client"

import * as React from "react"
import { Popover } from "@base-ui/react/popover"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Filter,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { OptionSelect } from "@/components/ui/option-select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type SortDirection = "asc" | "desc" | null

export interface DataTableColumn<T> {
  key: string
  label: string
  /** Nilai mentah untuk sorting, filter, search, dan export CSV. */
  accessor?: (row: T) => string | number | boolean | null | undefined
  /** Render custom cell. Falls back ke nilai accessor. */
  render?: (row: T) => React.ReactNode
  /** Default true. Set false untuk kolom yang tidak bisa diurutkan. */
  sortable?: boolean
  /** Tampilkan input filter per kolom di filter bar. */
  filterable?: boolean
  /** Opsi filter (pilihan tetap). Cocok dicocokkan persis. */
  filterOptions?: { label: string; value: string }[]
  /** Kolom ini boleh dipakai sebagai sumber pengelompokan. */
  groupable?: boolean
  /** Kolom disembunyikan secara default (bisa dimunculkan lewat "Atur Kolom"). */
  defaultVisible?: boolean
  align?: "left" | "center" | "right"
  className?: string
  headerClassName?: string
  /** Jangan ikut diekspor ke CSV. */
  excludeFromExport?: boolean
}

export interface DataTableFilter {
  key: string
  label: string
  options: { label: string; value: string }[]
  /** Default "all" */
  value?: string
  onChange?: (value: string) => void
}

export interface DataTableRowAction<T> {
  label: string
  icon?: React.ReactNode
  onClick: (row: T) => void
  variant?: "default" | "danger"
  show?: (row: T) => boolean
}

export interface DataTableTab {
  label: string
  value: string
  count?: number
}

export interface DataTableProps<T extends { id: string | number }> {
  data: T[]
  columns: DataTableColumn<T>[]
  isLoading?: boolean
  loadingText?: string
  emptyTitle?: string
  emptyDescription?: string
  minWidthClass?: string
  /** Padding & ukuran teks lebih rapat. */
  dense?: boolean
  onRowClick?: (row: T) => void
  rowClassName?: (row: T) => string

  /* CRUD */
  onAdd?: () => void
  addLabel?: string
  rowActions?: DataTableRowAction<T>[]
  renderActions?: (row: T) => React.ReactNode
  actionsLabel?: string

  /* Selection & bulk action */
  selectable?: boolean
  selectedIds?: (string | number)[]
  onSelectionChange?: (ids: (string | number)[]) => void
  bulkActions?: (selectedIds: (string | number)[], clearSelection: () => void) => React.ReactNode
  onBulkDelete?: (rows: T[]) => void

  /* Search */
  searchable?: boolean
  searchPlaceholder?: string
  /** Key kolom yang ikut dicari. Default: semua kolom. */
  searchKeys?: string[]
  /**
   * Search terkontrol (mis. pencarian di server). Isi prop ini untuk memakai
   * nilai dari luar; pencarian client-side dilewati karena filtering dilakukan
   * oleh pemanggil.
   */
  search?: string
  onSearchChange?: (value: string) => void

  /* Filter */
  enableFilter?: boolean
  /** Filter toolbar level app (controlled, di luar tabel). */
  filters?: DataTableFilter[]

  /* Pengelompokan */
  enableGroup?: boolean
  /** Fungsi pengelompokan kustom. Mengalahkan kolom `groupable`. */
  groupBy?: (row: T) => string
  groupLabel?: (groupKey: string, items: T[]) => React.ReactNode

  /* Atur Kolom & Urutan */
  enableColumnSettings?: boolean
  /** Kunci localStorage untuk menyimpan urutan & visibilitas kolom. */
  storageKey?: string

  /* Import / Export */
  exportFilename?: string
  onImport?: (file: File) => void

  /* Pagination */
  pagination?: boolean
  pageSizeOptions?: number[]
  defaultPageSize?: number

  /* Tab status */
  tabs?: DataTableTab[]
  activeTab?: string
  onTabChange?: (value: string) => void
  tabField?: (row: T) => string

  /* Slot tambahan di toolbar kanan */
  toolbarActions?: React.ReactNode
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function getRaw<T>(col: DataTableColumn<T>, row: T): unknown {
  if (col.accessor) return col.accessor(row)
  return (row as Record<string, unknown>)[col.key]
}

function escapeCsv(val: unknown): string {
  const s = val == null ? "" : String(val)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function downloadCsv(content: string, filename: string) {
  // BOM supaya Excel membaca karakter non-ASCII dengan benar.
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function loadStoredConfig(storageKey?: string): { order: string[]; hidden: string[] } | null {
  if (!storageKey || typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(`datatable:${storageKey}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { order?: string[]; hidden?: string[] }
    if (!parsed || !Array.isArray(parsed.order) || !Array.isArray(parsed.hidden)) return null
    return { order: parsed.order, hidden: parsed.hidden }
  } catch {
    return null
  }
}

/** Nilai khusus untuk filter eksternal: berarti "Semua". */
export const ALL_FILTER_VALUE = "__all__"

/** Nilai khusus untuk pemilih pengelompokan: berarti "Tanpa pengelompokan". */
const GROUP_NONE = "__none__"

/* ------------------------------------------------------------------ */
/* Komponen utama                                                      */
/* ------------------------------------------------------------------ */

export function DataTable<T extends { id: string | number }>({
  data,
  columns,
  isLoading = false,
  loadingText = "Memuat data...",
  emptyTitle = "Tidak ada data ditemukan",
  emptyDescription = "Ubah filter pencarian atau tambahkan data baru.",
  minWidthClass = "min-w-[44rem]",
  dense = false,
  onRowClick,
  rowClassName,
  onAdd,
  addLabel = "Tambah Data",
  rowActions = [],
  renderActions,
  actionsLabel = "Aksi",
  selectable = false,
  selectedIds: controlledSelectedIds,
  onSelectionChange,
  bulkActions,
  onBulkDelete,
  searchable = true,
  searchPlaceholder = "Cari data...",
  searchKeys,
  search: controlledSearch,
  onSearchChange,
  enableFilter = true,
  filters,
  enableGroup = true,
  groupBy,
  groupLabel,
  enableColumnSettings = true,
  storageKey,
  exportFilename,
  onImport,
  pagination = true,
  pageSizeOptions = [10, 20, 50, 100],
  defaultPageSize = 10,
  tabs,
  activeTab,
  onTabChange,
  tabField,
  toolbarActions,
}: DataTableProps<T>) {
  /* ---------- Search ---------- */
  const [internalSearch, setInternalSearch] = React.useState("")
  // Search terkontrol: nilai & perubahan datang dari pemanggil (mis. server-side).
  const isSearchControlled = controlledSearch !== undefined
  const search = isSearchControlled ? controlledSearch : internalSearch

  /* ---------- Sorting ---------- */
  const [sortKey, setSortKey] = React.useState<string | null>(null)
  const [sortDir, setSortDir] = React.useState<SortDirection>(null)

  /* ---------- Selection (controlled / uncontrolled) ---------- */
  const [internalSelected, setInternalSelected] = React.useState<(string | number)[]>([])
  const selectedIds = controlledSelectedIds ?? internalSelected
  const setSelectedIds = React.useCallback(
    (next: (string | number)[]) => {
      if (onSelectionChange) onSelectionChange(next)
      else setInternalSelected(next)
    },
    [onSelectionChange]
  )
  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds])

  /* ---------- Filter per kolom ---------- */
  const [colFilters, setColFilters] = React.useState<Record<string, string>>({})
  const [showFilterBar, setShowFilterBar] = React.useState(false)

  /* ---------- Pengelompokan ---------- */
  const [groupKey, setGroupKey] = React.useState<string | null>(null)
  const [collapsed, setCollapsed] = React.useState<Record<string, boolean>>({})

  /* ---------- Pagination ---------- */
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(defaultPageSize)

  /* ---------- Urutan & visibilitas kolom ---------- */
  const [colOrder, setColOrder] = React.useState<string[]>(() => {
    const stored = loadStoredConfig(storageKey)
    if (stored) return stored.order
    return columns.map((c) => c.key)
  })
  const [hiddenCols, setHiddenCols] = React.useState<string[]>(() => {
    const stored = loadStoredConfig(storageKey)
    if (stored) return stored.hidden
    return columns.filter((c) => c.defaultVisible === false).map((c) => c.key)
  })

  // Kolom baru yang belum ada di config tersimpan ikut ditambahkan di akhir.
  const effectiveOrder = React.useMemo(() => {
    const known = new Set(colOrder)
    return [...colOrder, ...columns.map((c) => c.key).filter((k) => !known.has(k))]
  }, [colOrder, columns])

  React.useEffect(() => {
    if (!storageKey || typeof window === "undefined") return
    try {
      window.localStorage.setItem(
        `datatable:${storageKey}`,
        JSON.stringify({ order: effectiveOrder, hidden: hiddenCols })
      )
    } catch {
      // Penyimpanan penuh / diblokir browser — abaikan.
    }
  }, [storageKey, effectiveOrder, hiddenCols])

  const orderedColumns = React.useMemo(() => {
    const map = new Map(columns.map((c) => [c.key, c]))
    return effectiveOrder.map((k) => map.get(k)).filter(Boolean) as DataTableColumn<T>[]
  }, [columns, effectiveOrder])

  const visibleColumns = React.useMemo(
    () => orderedColumns.filter((c) => !hiddenCols.includes(c.key)),
    [orderedColumns, hiddenCols]
  )

  const toggleColumn = (key: string) => {
    setHiddenCols((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const moveColumn = (key: string, dir: -1 | 1) => {
    const list = effectiveOrder.slice()
    const idx = list.indexOf(key)
    const target = idx + dir
    if (idx === -1 || target < 0 || target >= list.length) return
    ;[list[idx], list[target]] = [list[target], list[idx]]
    setColOrder(list)
  }

  const resetColumns = () => {
    setColOrder(columns.map((c) => c.key))
    setHiddenCols(columns.filter((c) => c.defaultVisible === false).map((c) => c.key))
  }

  /* ---------- Pipeline data: tab → search → filter → sort ---------- */
  const filtered = React.useMemo(() => {
    let rows = data

    if (tabs && activeTab && tabField) {
      rows = rows.filter((r) => tabField(r) === activeTab)
    }

    const query = isSearchControlled ? "" : search.trim().toLowerCase()
    if (query) {
      const keys = searchKeys?.length ? searchKeys : columns.map((c) => c.key)
      const map = new Map(columns.map((c) => [c.key, c]))
      rows = rows.filter((row) =>
        keys.some((key) => {
          const col = map.get(key)
          const value = col ? getRaw(col, row) : (row as Record<string, unknown>)[key]
          return value != null && String(value).toLowerCase().includes(query)
        })
      )
    }

    for (const [key, value] of Object.entries(colFilters)) {
      if (!value) continue
      const col = columns.find((c) => c.key === key)
      if (!col) continue
      rows = rows.filter((row) => {
        const raw = String(getRaw(col, row) ?? "")
        // Kolom dengan opsi tetap dicocokkan persis, kolom teks memakai contains.
        if (col.filterOptions?.length) return raw === value
        return raw.toLowerCase().includes(value.toLowerCase())
      })
    }

    return rows
  }, [
    data,
    search,
    isSearchControlled,
    searchKeys,
    columns,
    colFilters,
    tabs,
    activeTab,
    tabField,
  ])

  const sorted = React.useMemo(() => {
    if (!sortKey || !sortDir) return filtered
    const col = columns.find((c) => c.key === sortKey)
    if (!col) return filtered
    const mul = sortDir === "asc" ? 1 : -1
    return [...filtered].sort((a, b) => {
      const av = getRaw(col, a) as string | number | null | undefined
      const bv = getRaw(col, b) as string | number | null | undefined
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * mul
      return String(av).localeCompare(String(bv), "id", { numeric: true }) * mul
    })
  }, [filtered, sortKey, sortDir, columns])

  /* ---------- Pengelompokan ---------- */
  const groupableColumns = React.useMemo(
    () => columns.filter((c) => c.groupable),
    [columns]
  )
  const activeGroupColumn = groupableColumns.find((c) => c.key === groupKey)

  const groups = React.useMemo(() => {
    if (!groupBy && !activeGroupColumn) return null
    const map = new Map<string, T[]>()
    for (const row of sorted) {
      const key = groupBy
        ? groupBy(row) || "Lainnya"
        : String(getRaw(activeGroupColumn!, row) ?? "—")
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(row)
    }
    return Array.from(map.entries())
  }, [sorted, groupBy, activeGroupColumn])

  /* ---------- Pagination ---------- */
  const isGrouped = groups !== null
  const totalPages = Math.max(
    1,
    isGrouped
      ? Math.ceil(groups.length / pageSize)
      : Math.ceil(sorted.length / pageSize)
  )
  const safePage = Math.min(page, totalPages)

  const pagedRows = React.useMemo(
    () => sorted.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sorted, safePage, pageSize]
  )

  const pagedGroups = React.useMemo(
    () => (groups ? groups.slice((safePage - 1) * pageSize, safePage * pageSize) : null),
    [groups, safePage, pageSize]
  )

  // Saat dikelompokkan, "halaman" berisi grup — baris yang tampil adalah isi grup tersebut.
  const pageRows = React.useMemo(
    () => (pagedGroups ? pagedGroups.flatMap(([, rows]) => rows) : pagedRows),
    [pagedGroups, pagedRows]
  )

  /* ---------- Handlers ---------- */
  // Setiap perubahan yang memotong data mengembalikan halaman ke awal.
  const updateSearch = (value: string) => {
    if (isSearchControlled) onSearchChange?.(value)
    else setInternalSearch(value)
    setPage(1)
  }

  const updateColFilter = (key: string, value: string) => {
    setColFilters((f) => {
      const next = { ...f }
      if (!value) delete next[key]
      else next[key] = value
      return next
    })
    setPage(1)
  }

  const updateGroup = (value: string) => {
    setGroupKey(value || null)
    setPage(1)
  }

  const updatePageSize = (value: string) => {
    setPageSize(Number(value))
    setPage(1)
  }

  const handleSort = (key: string) => {
    if (sortKey !== key) {
      setSortKey(key)
      setSortDir("asc")
    } else if (sortDir === "asc") {
      setSortDir("desc")
    } else {
      setSortKey(null)
      setSortDir(null)
    }
    setPage(1)
  }

  const allPageSelected =
    pageRows.length > 0 && pageRows.every((r) => selectedSet.has(r.id))

  const toggleSelectAll = () => {
    if (allPageSelected) {
      const visibleSet = new Set(pageRows.map((r) => r.id))
      setSelectedIds(selectedIds.filter((id) => !visibleSet.has(id)))
    } else {
      const merged = new Set([...selectedIds, ...pageRows.map((r) => r.id)])
      setSelectedIds(Array.from(merged))
    }
  }

  const toggleSelectRow = (id: string | number) => {
    setSelectedIds(
      selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]
    )
  }

  const selectedRows = React.useMemo(
    () => sorted.filter((r) => selectedSet.has(r.id)),
    [sorted, selectedSet]
  )

  /* ---------- Export CSV ---------- */
  const handleExport = (scope: "all" | "selected") => {
    const exportCols = visibleColumns.filter((c) => !c.excludeFromExport)
    const rows = scope === "selected" ? selectedRows : sorted
    const header = exportCols.map((c) => escapeCsv(c.label)).join(",")
    const lines = rows.map((row) =>
      exportCols.map((c) => escapeCsv(getRaw(c, row))).join(",")
    )
    downloadCsv([header, ...lines].join("\n"), `${exportFilename ?? "export-data"}.csv`)
  }

  /* ---------- Import ---------- */
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  /* ---------- Derived ---------- */
  const filterableColumns = React.useMemo(
    () => columns.filter((c) => c.filterable),
    [columns]
  )
  const activeFilterCount = Object.values(colFilters).filter(Boolean).length
  const hasActions = rowActions.length > 0 || !!renderActions
  const colSpan = visibleColumns.length + (selectable ? 1 : 0) + (hasActions ? 1 : 0)
  const cellPad = dense ? "px-3 py-2" : "px-4 py-3"

  /* ---------- Render row ---------- */
  const renderRow = (row: T) => {
    const checked = selectedSet.has(row.id)
    return (
      <tr
        key={row.id}
        onClick={(e) => {
          if (!onRowClick) return
          if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return
          onRowClick(row)
        }}
        className={cn(
          "transition-colors hover:bg-muted/40",
          onRowClick && "cursor-pointer",
          checked && "bg-primary/5",
          rowClassName?.(row)
        )}
      >
        {selectable && (
          <td className="w-10 px-3 py-2.5 text-center align-middle">
            <input
              type="checkbox"
              aria-label={`Pilih baris ${row.id}`}
              checked={checked}
              onChange={() => toggleSelectRow(row.id)}
              className="size-3.5 cursor-pointer rounded border-border accent-primary"
            />
          </td>
        )}
        {visibleColumns.map((col) => (
          <td
            key={col.key}
            className={cn(
              cellPad,
              "align-top",
              col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left",
              col.className
            )}
          >
            {col.render ? col.render(row) : String(getRaw(col, row) ?? "—")}
          </td>
        ))}
        {hasActions && (
          <td className={cn(cellPad, "whitespace-nowrap text-right align-top")}>
            {renderActions ? (
              renderActions(row)
            ) : (
              <div className="flex justify-end gap-1">
                {rowActions
                  .filter((a) => !a.show || a.show(row))
                  .map((a) => (
                    <Button
                      key={a.label}
                      type="button"
                      size="xs"
                      variant="outline"
                      title={a.label}
                      aria-label={a.label}
                      onClick={() => a.onClick(row)}
                      className={cn(a.variant === "danger" && "text-destructive hover:bg-destructive/10")}
                    >
                      {a.icon}
                      <span>{a.label}</span>
                    </Button>
                  ))}
              </div>
            )}
          </td>
        )}
      </tr>
    )
  }

  const renderSortIcon = (key: string) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3 w-3 opacity-40" />
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-foreground" />
    ) : (
      <ArrowDown className="h-3 w-3 text-foreground" />
    )
  }

  /* ------------------------------------------------------------------ */
  /* Render                                                              */
  /* ------------------------------------------------------------------ */
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b p-4">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {tabs && tabs.length > 0 && (
              <div className="max-w-full overflow-x-auto">
                <Tabs
                  value={activeTab ?? tabs[0].value}
                  onValueChange={(value) => {
                    onTabChange?.(value)
                    setPage(1)
                  }}
                  className="w-max"
                >
                  <TabsList className="w-max min-w-full h-auto gap-1">
                    {tabs.map((t) => (
                      <TabsTrigger
                        key={t.value}
                        value={t.value}
                        className="h-auto flex-none gap-1.5 px-3 py-1.5 text-xs"
                      >
                        {t.label}
                        {t.count != null && (
                          <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                            {t.count}
                          </Badge>
                        )}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>
            )}

            {searchable && (
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => updateSearch(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="h-9 pl-8 pr-8"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => updateSearch("")}
                    aria-label="Bersihkan pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            {filters?.map((f) => (
              <OptionSelect
                key={f.key}
                value={f.value ?? ALL_FILTER_VALUE}
                onChange={(v) => f.onChange?.(v)}
                options={[{ label: `Semua ${f.label}`, value: ALL_FILTER_VALUE }, ...f.options]}
                aria-label={f.label}
                className="h-9 min-w-[140px]"
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {toolbarActions}

            {enableFilter && filterableColumns.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowFilterBar((s) => !s)}
                className={cn(
                  (showFilterBar || activeFilterCount > 0) && "border-primary text-primary"
                )}
              >
                <Filter className="mr-1.5 h-3.5 w-3.5" />
                Filter
                {activeFilterCount > 0 && (
                  <Badge variant="default" className="ml-1.5 h-4 px-1.5 text-[10px]">
                    {activeFilterCount}
                  </Badge>
                )}
              </Button>
            )}

            {enableGroup && groupableColumns.length > 0 && (
              <OptionSelect
                value={groupKey ?? GROUP_NONE}
                onChange={(v) => updateGroup(v === GROUP_NONE ? "" : v)}
                options={[
                  { label: "Tanpa pengelompokan", value: GROUP_NONE },
                  ...groupableColumns.map((c) => ({
                    label: `Kelompokkan: ${c.label}`,
                    value: c.key,
                  })),
                ]}
                placeholder="Tanpa pengelompokan"
                aria-label="Kelompokkan berdasarkan"
                className="h-9 min-w-[180px]"
              />
            )}

            {onImport && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) onImport(file)
                    e.target.value = ""
                  }}
                />
                <Button type="button" size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="mr-1.5 h-3.5 w-3.5" />
                  Import
                </Button>
              </>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button type="button" size="sm" variant="outline">
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Export
                    <ChevronDown className="ml-1.5 h-3 w-3" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => handleExport("all")}>
                  Semua data (CSV)
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleExport("selected")}
                  disabled={selectedRows.length === 0}
                >
                  Baris terpilih ({selectedRows.length})
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {enableColumnSettings && (
              <Popover.Root>
                <Popover.Trigger
                  render={
                    <Button type="button" size="sm" variant="outline">
                      <Columns3 className="mr-1.5 h-3.5 w-3.5" />
                      Kolom
                    </Button>
                  }
                />
                <Popover.Portal>
                  <Popover.Positioner align="end" sideOffset={6} className="z-50">
                    <Popover.Popup className="w-72 rounded-lg border border-border bg-popover p-3 shadow-md outline-none">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-semibold">Atur Kolom &amp; Urutan</span>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          onClick={resetColumns}
                          title="Reset ke default"
                        >
                          <RotateCcw className="mr-1 h-3 w-3" />
                          Reset
                        </Button>
                      </div>
                      <div className="max-h-64 space-y-1 overflow-y-auto">
                        {orderedColumns.map((col, idx) => (
                          <div
                            key={col.key}
                            className="flex items-center justify-between gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/60"
                          >
                            <label className="flex flex-1 cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked={!hiddenCols.includes(col.key)}
                                onChange={() => toggleColumn(col.key)}
                                className="size-3.5 cursor-pointer accent-primary"
                              />
                              <span className="truncate">{col.label}</span>
                            </label>
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveColumn(col.key, -1)}
                                className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                                title="Geser ke atas"
                                aria-label={`Geser ${col.label} ke atas`}
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === orderedColumns.length - 1}
                                onClick={() => moveColumn(col.key, 1)}
                                className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                                title="Geser ke bawah"
                                aria-label={`Geser ${col.label} ke bawah`}
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            )}

            {onAdd && (
              <Button type="button" size="sm" onClick={onAdd}>
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {addLabel}
              </Button>
            )}
          </div>
        </div>

        {/* Filter bar per kolom */}
        {enableFilter && showFilterBar && filterableColumns.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-lg bg-muted/40 p-3">
            {filterableColumns.map((col) => (
              <div key={col.key} className="flex flex-col gap-1">
                <label className="text-[10px] font-semibold uppercase text-muted-foreground">
                  {col.label}
                </label>
                {col.filterOptions?.length ? (
                  <OptionSelect
                    value={colFilters[col.key] ?? ""}
                    onChange={(v) => updateColFilter(col.key, v)}
                    options={col.filterOptions}
                    placeholder="Semua"
                    aria-label={`Filter ${col.label}`}
                    className="h-8 min-w-[140px]"
                  />
                ) : (
                  <Input
                    value={colFilters[col.key] ?? ""}
                    onChange={(e) => updateColFilter(col.key, e.target.value)}
                    placeholder={`Filter ${col.label}`}
                    aria-label={`Filter ${col.label}`}
                    className="h-8 w-44"
                  />
                )}
              </div>
            ))}
            {activeFilterCount > 0 && (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => {
                  setColFilters({})
                  setPage(1)
                }}
                className="text-destructive hover:bg-destructive/10"
              >
                Reset filter
              </Button>
            )}
          </div>
        )}

        {/* Bulk action bar */}
        {selectedRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/10 px-3 py-2 text-xs">
            <span className="font-medium">{selectedRows.length} baris dipilih</span>
            <div className="flex flex-wrap items-center gap-2">
              {onBulkDelete && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    onBulkDelete(selectedRows)
                    setSelectedIds([])
                  }}
                  className="text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" />
                  Hapus
                </Button>
              )}
              {bulkActions?.(selectedIds, () => setSelectedIds([]))}
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => setSelectedIds([])}
              >
                Batal pilih
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Tabel */}
      <div className="overflow-x-auto">
        <table
          className={cn(
            "w-full border-collapse text-left",
            minWidthClass,
            dense ? "text-xs" : "text-sm"
          )}
        >
          <thead>
            <tr className="border-b bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {selectable && (
                <th className="w-10 px-3 py-3 text-center">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua baris"
                    checked={allPageSelected}
                    onChange={toggleSelectAll}
                    className="size-3.5 cursor-pointer rounded border-border accent-primary"
                  />
                </th>
              )}
              {visibleColumns.map((col) => (
                <th
                  key={col.key}
                  className={cn(
                    "whitespace-nowrap px-4 py-3",
                    col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left",
                    col.headerClassName
                  )}
                >
                  {col.sortable !== false ? (
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
                    >
                      {col.label}
                      {renderSortIcon(col.key)}
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
              {hasActions && (
                <th className="whitespace-nowrap px-4 py-3 text-right">{actionsLabel}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && (
              <tr>
                <td colSpan={colSpan} className="py-12 text-center text-muted-foreground">
                  <span className="inline-flex items-center gap-2 text-sm">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {loadingText}
                  </span>
                </td>
              </tr>
            )}

            {!isLoading && sorted.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="px-4 py-12 text-center">
                  <p className="text-sm font-medium">{emptyTitle}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{emptyDescription}</p>
                </td>
              </tr>
            )}

            {!isLoading &&
              pagedGroups &&
              pagedGroups.map(([groupName, rows]) => {
                const isCollapsed = collapsed[groupName]
                return (
                  <React.Fragment key={`g-${groupName}`}>
                    <tr className="bg-muted/30">
                      <td colSpan={colSpan} className="px-4 py-2">
                        <button
                          type="button"
                          onClick={() => setCollapsed((c) => ({ ...c, [groupName]: !c[groupName] }))}
                          className="inline-flex items-center gap-2 text-xs font-semibold"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          {groupLabel ? (
                            groupLabel(groupName, rows)
                          ) : (
                            <span className="inline-flex items-center gap-2">
                              <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                              {groupName}
                            </span>
                          )}
                          <Badge variant="outline" className="text-[10px]">
                            {rows.length}
                          </Badge>
                        </button>
                      </td>
                    </tr>
                    {!isCollapsed && rows.map(renderRow)}
                  </React.Fragment>
                )
              })}

            {!isLoading && !pagedGroups && pagedRows.map(renderRow)}
          </tbody>
        </table>
      </div>

      {/* Footer: pagination */}
      {pagination && !isLoading && sorted.length > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 text-xs text-muted-foreground sm:flex-row">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {pagedGroups
                ? `Menampilkan ${(safePage - 1) * pageSize + 1}–${Math.min(
                    safePage * pageSize,
                    groups!.length
                  )} dari ${groups!.length} grup · ${sorted.length} data`
                : `Menampilkan ${(safePage - 1) * pageSize + 1}–${Math.min(
                    safePage * pageSize,
                    sorted.length
                  )} dari ${sorted.length}`}
            </span>
            <OptionSelect
              value={String(pageSize)}
              onChange={(v) => updatePageSize(v)}
              options={pageSizeOptions.map((n) => ({ label: String(n), value: String(n) }))}
              aria-label="Baris per halaman"
              className="h-7 w-[80px]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={safePage === 1}
              onClick={() => setPage(1)}
              title="Halaman pertama"
              aria-label="Halaman pertama"
            >
              <ChevronLeft className="h-4 w-4 rotate-180" />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={safePage === 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              title="Halaman sebelumnya"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-2">
              Hal {safePage} / {totalPages}
            </span>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={safePage === totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              title="Halaman berikutnya"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={safePage === totalPages}
              onClick={() => setPage(totalPages)}
              title="Halaman terakhir"
              aria-label="Halaman terakhir"
            >
              <ChevronRight className="h-4 w-4 rotate-180" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export default DataTable
