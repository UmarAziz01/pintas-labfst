import { useEffect, useMemo, useState, type ReactNode } from "react"
import {
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  FileDown,
  RefreshCw,
  Inbox,
  Settings2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Plus,
  CheckSquare,
  Square,
  MinusSquare,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { SearchBar } from "@/components/SearchBar"
import { LoadingOverlay } from "@/components/LoadingOverlay"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  downloadCSV,
  parseCSV,
  pickFile,
  templateCSV,
  toCSV,
} from "@/lib/csv"
import { cn } from "@/lib/utils"

// ============================================================
// Types
// ============================================================

export interface Column<T> {
  key: keyof T | string
  label: string
  render?: (row: T) => ReactNode
  sortable?: boolean
  width?: string | number
  className?: string
}

interface DataTableProps<T> {
  // Data
  data: T[]
  columns: Column<T>[]

  // States
  loading?: boolean
  isRefetching?: boolean
  error?: string | null

  // Search
  searchable?: boolean
  searchPlaceholder?: string
  searchKeys?: Array<keyof T | string>
  searchValue?: string
  onSearchChange?: (v: string) => void

  // Refresh
  onRefresh?: () => void

  // CSV
  enableExport?: boolean
  enableImport?: boolean
  enableTemplate?: boolean
  csvFilename?: string
  onImport?: (rows: Array<Record<string, string>>) => void

  // Row actions
  onEdit?: (row: T) => void
  onDelete?: (row: T) => void
  rowActions?: (row: T) => ReactNode

  // Selection (multi-select dengan checkbox paling depan).
  // State dikontrol dari parent (selectedIds + onSelectionChange) supaya
  // parent bisa pakai IDs tersebut untuk bulk action (mis. hapus massal).
  // getRowKey default ke (r) => (r as any).id.
  enableSelection?: boolean
  selectedIds?: ReadonlySet<string>
  onSelectionChange?: (next: Set<string>) => void
  getRowKey?: (row: T) => string
  /** Slot di header untuk tombol bulk (Hapus Massal, dst.).
   *  Dipanggil HANYA ketika enableSelection + ada baris dipilih. */
  selectionActions?: (ctx: {
    selectedIds: string[]
    selectedRows: T[]
    clear: () => void
  }) => ReactNode

  // Empty
  emptyMessage?: string
  emptyIcon?: ReactNode

  // Top
  title?: string
  description?: string
  toolbar?: ReactNode
  actions?: ReactNode
  enableAdd?: boolean
  onAdd?: () => void
  addLabel?: string

  // Pagination
  enablePagination?: boolean
  defaultPageSize?: number
  pageSizeOptions?: number[]
  serverSide?: boolean
  currentPage?: number
  pageSize?: number
  total?: number
  onPageChange?: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void

  // Column reorder persistence
  enableColumnReorder?: boolean
  storageKey?: string

  className?: string
}

// ============================================================
// Helpers
// ============================================================

function readColumnOrder(key: string | undefined, fallback: string[]): string[] {
  if (!key || typeof window === "undefined") return fallback
  try {
    const raw = window.localStorage.getItem(`datatable.cols.${key}`)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as unknown
    if (
      Array.isArray(parsed) &&
      parsed.every((v) => typeof v === "string") &&
      parsed.every((v) => fallback.includes(v as string))
    ) {
      const savedSet = new Set(parsed as string[])
      const missing = fallback.filter((k) => !savedSet.has(k))
      return [...(parsed as string[]), ...missing]
    }
  } catch {
    /* ignore */
  }
  return fallback
}

function writeColumnOrder(key: string | undefined, order: string[]) {
  if (!key || typeof window === "undefined") return
  try {
    window.localStorage.setItem(`datatable.cols.${key}`, JSON.stringify(order))
  } catch {
    /* quota or private mode — ignore */
  }
}

// ============================================================
// Component
// ============================================================

export function DataTable<T extends object>({
  data,
  columns,
  loading,
  isRefetching,
  error,
  searchable = false,
  searchPlaceholder = "Cari...",
  searchKeys,
  searchValue,
  onSearchChange,
  onRefresh,
  enableExport = false,
  enableImport = false,
  enableTemplate = false,
  csvFilename = "data",
  onImport,
  onEdit,
  onDelete,
  rowActions,
  emptyMessage = "Belum ada data.",
  emptyIcon,
  title,
  description,
  toolbar,
  actions,
  enableAdd,
  onAdd,
  addLabel = "Tambah",
  enablePagination = true,
  defaultPageSize = 20,
  pageSizeOptions = [20, 50, 100, 200],
  serverSide = false,
  currentPage,
  pageSize: controlledPageSize,
  total,
  onPageChange,
  onPageSizeChange,
  enableColumnReorder = true,
  storageKey,
  enableSelection = false,
  selectedIds,
  onSelectionChange,
  getRowKey,
  selectionActions,
  className,
}: DataTableProps<T>) {
  // Internal search state if controlled not provided
  const [internalSearch, setInternalSearch] = useState("")
  const search = searchValue ?? internalSearch
  const setSearch = onSearchChange ?? setInternalSearch

  // Sort
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc")

  // Column reorder
  const persistKey = storageKey ?? csvFilename ?? "datatable-default"
  const defaultOrder = useMemo(
    () => columns.map((c) => String(c.key)),
    [columns]
  )
  const [order, setOrder] = useState<string[]>(() =>
    readColumnOrder(enableColumnReorder ? persistKey : undefined, defaultOrder)
  )

  useEffect(() => {
    setOrder((prev) => {
      const prevSet = new Set(prev)
      const filtered = prev.filter((k) => defaultOrder.includes(k))
      const added = defaultOrder.filter((k) => !prevSet.has(k))
      return [...filtered, ...added]
    })
  }, [defaultOrder])

  useEffect(() => {
    if (!enableColumnReorder) return
    writeColumnOrder(persistKey, order)
  }, [order, persistKey, enableColumnReorder])

  const orderedColumns = useMemo(() => {
    if (!enableColumnReorder) return columns
    const byKey = new Map(columns.map((c) => [String(c.key), c]))
    return order
      .map((k) => byKey.get(k))
      .filter((c): c is Column<T> => Boolean(c))
  }, [columns, order, enableColumnReorder])

  const moveColumn = (key: string, dir: -1 | 1) => {
    setOrder((prev) => {
      const idx = prev.indexOf(key)
      if (idx < 0) return prev
      const nextIdx = idx + dir
      if (nextIdx < 0 || nextIdx >= prev.length) return prev
      const next = [...prev]
      ;[next[idx], next[nextIdx]] = [next[nextIdx], next[idx]]
      return next
    })
  }

  const resetColumns = () => setOrder(defaultOrder)

  // Filter
  const filtered = useMemo(() => {
    if (!search.trim()) return data
    const q = search.toLowerCase()
    const keys =
      searchKeys && searchKeys.length > 0
        ? searchKeys
        : (columns.map((c) => c.key) as Array<keyof T | string>)
    return data.filter((row) =>
      keys.some((k) => {
        const v = row[k as keyof T]
        return v != null && String(v).toLowerCase().includes(q)
      })
    )
  }, [data, search, searchKeys, columns])

  const sorted = useMemo(() => {
    if (!sortKey) return filtered
    const arr = [...filtered]
    arr.sort((a, b) => {
      const av = (a as Record<string, unknown>)[sortKey]
      const bv = (b as Record<string, unknown>)[sortKey]
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === "number" && typeof bv === "number") {
        return sortDir === "asc" ? av - bv : bv - av
      }
      return sortDir === "asc"
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av))
    })
    return arr
  }, [filtered, sortKey, sortDir])

  const [page, setPage] = useState(1)
  const [internalPageSize, setInternalPageSize] = useState(defaultPageSize)
  const pageSize =
    typeof controlledPageSize === "number" ? controlledPageSize : internalPageSize
  const setPageSize = (n: number) => {
    setInternalPageSize(n)
  }
  const isServerSide = serverSide && typeof currentPage === "number" && typeof total === "number"

  const effectivePage = isServerSide ? (currentPage as number) : page
  const effectiveTotal = isServerSide ? (total as number) : sorted.length

  useEffect(() => {
    if (isServerSide) return
    setPage(1)
  }, [search, isServerSide])

  const paged = useMemo(() => {
    if (!enablePagination) return sorted
    if (isServerSide) return sorted
    const start = (page - 1) * pageSize
    return sorted.slice(start, start + pageSize)
  }, [sorted, page, pageSize, enablePagination, isServerSide])

  const totalPages = Math.max(1, Math.ceil(effectiveTotal / pageSize))
  const showingFrom = effectiveTotal === 0 ? 0 : (effectivePage - 1) * pageSize + 1
  const showingTo = Math.min(effectiveTotal, effectivePage * pageSize)

  // ─── Selection ─────────────────────────────────────────────────────────
  // Selected ID di-trim ke baris yang ada di `data` saat ini (bukan page
  // yang sedang tampil). Jadi ketika data di-refetch dan sebuah ID hilang,
  // dia otomatis keluar dari selection — tanpa useEffect clear-on-data-change.
  const keyOf = useMemo(
    () => getRowKey ?? ((r: T) => String((r as { id?: string }).id ?? "")),
    [getRowKey],
  )
  const dataKeySet = useMemo(() => new Set(data.map(keyOf)), [data, keyOf])
  const effectiveSelectedIds = useMemo(
    () => new Set([...(selectedIds ?? new Set<string>())].filter((k) => dataKeySet.has(k))),
    [selectedIds, dataKeySet],
  )
  const selectedRows = useMemo(
    () => data.filter((r) => effectiveSelectedIds.has(keyOf(r))),
    [data, effectiveSelectedIds, keyOf],
  )
  const pagedKeys = useMemo(() => paged.map(keyOf), [paged, keyOf])
  const allOnPageSelected =
    pagedKeys.length > 0 && pagedKeys.every((k) => effectiveSelectedIds.has(k))
  const someOnPageSelected =
    !allOnPageSelected && pagedKeys.some((k) => effectiveSelectedIds.has(k))

  const toggleRow = (id: string) => {
    if (!onSelectionChange) return
    const next = new Set(effectiveSelectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onSelectionChange(next)
  }
  const togglePage = () => {
    if (!onSelectionChange) return
    const next = new Set(effectiveSelectedIds)
    if (allOnPageSelected) {
      pagedKeys.forEach((k) => next.delete(k))
    } else {
      pagedKeys.forEach((k) => next.add(k))
    }
    onSelectionChange(next)
  }
  const clearSelection = () => {
    onSelectionChange?.(new Set())
  }

  // CSV
  const exportCSV = () => {
    const cols = orderedColumns.map((c) => ({ key: String(c.key), label: c.label }))
    const csv = toCSV(sorted as Record<string, unknown>[], cols)
    downloadCSV(csvFilename, csv)
  }

  const downloadTemplate = () => {
    const cols = orderedColumns.map((c) => ({ key: String(c.key), label: c.label }))
    const csv = templateCSV(cols)
    downloadCSV(`${csvFilename}_template`, csv)
  }

  const triggerImport = async () => {
    const file = await pickFile()
    if (!file || !onImport) return
    const text = await file.text()
    const rows = parseCSV<Record<string, string>>(text)
    onImport(rows)
  }

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortKey(key)
      setSortDir("asc")
    }
  }

  const showActionsCol = !!(onEdit || onDelete || rowActions)

  // Style standar penyeragaman tinggi dan padding tombol toolbar (identik dengan tombol kolom)
  const toolbarBtnClass = "h-9 px-3 text-xs font-medium"

  return (
    <section
      className={cn(
        "p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4 overflow-hidden",
        className
      )}
    >
      {/* Header */}
      {(title || description || actions || toolbar || searchable) && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {(title || description) && (
            <div className="shrink-0">
              {title && (
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {title}
                </h2>
              )}
              {description && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {description}
                </p>
              )}
            </div>
          )}

          {/* Container Toolbar & Search */}
          <div className="flex items-center gap-2 flex-1 justify-end flex-wrap">
            {searchable && (
              <div className="flex-1 min-w-[200px]">
                <SearchBar
                  value={search}
                  onChange={setSearch}
                  placeholder={searchPlaceholder}
                  className="w-full"
                />
              </div>
            )}

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              {enableSelection && effectiveSelectedIds.size > 0 && (
                <div className="flex items-center gap-2 pl-2 border-l border-zinc-200 dark:border-zinc-800">
                  <span className="inline-flex items-center justify-center h-7 px-2 rounded-md bg-primary/10 text-primary text-xs font-medium">
                    {effectiveSelectedIds.size} dipilih
                  </span>
                  {selectionActions?.({
                    selectedIds: [...effectiveSelectedIds],
                    selectedRows,
                    clear: clearSelection,
                  })}
                </div>
              )}
              {onRefresh && (
                <Button
                  variant="outline"
                  onClick={onRefresh}
                  disabled={isRefetching}
                  title="Refresh data"
                  className={toolbarBtnClass}
                >
                  <RefreshCw
                    className={cn(
                      "h-3.5 w-3.5 mr-1.5",
                      isRefetching && "animate-spin"
                    )}
                  />
                  Refresh
                </Button>
              )}
              {enableTemplate && (
                <Button
                  variant="outline"
                  onClick={downloadTemplate}
                  title="Download template CSV (header saja)"
                  className={toolbarBtnClass}
                >
                  <FileDown className="h-3.5 w-3.5 mr-1.5" />
                  Template
                </Button>
              )}
              {enableImport && onImport && (
                <Button
                  variant="outline"
                  onClick={triggerImport}
                  title="Import CSV"
                  className={toolbarBtnClass}
                >
                  <FileUp className="h-3.5 w-3.5 mr-1.5" />
                  Import
                </Button>
              )}
              {enableExport && (
                <Button
                  variant="outline"
                  onClick={exportCSV}
                  title="Export CSV"
                  className={toolbarBtnClass}
                >
                  <Download className="h-3.5 w-3.5 mr-1.5" />
                  Export
                </Button>
              )}
              {enableColumnReorder && columns.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger className={cn(
                    "inline-flex items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors",
                    toolbarBtnClass
                  )}>
                    <Settings2 className="h-3.5 w-3.5 mr-1.5" />
                    Kolom
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="text-xs">
                        Urutan Kolom
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <div className="max-h-72 overflow-y-auto py-1">
                        {orderedColumns.map((c, idx) => {
                          const key = String(c.key)
                          const isFirst = idx === 0
                          const isLast = idx === orderedColumns.length - 1
                          return (
                            <div
                              key={key}
                              className="flex items-center justify-between px-2 py-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded"
                            >
                              <span className="truncate flex-1 text-zinc-700 dark:text-zinc-300">
                                <span className="inline-block w-5 text-zinc-400 font-mono">
                                  {idx + 1}.
                                </span>
                                {c.label}
                              </span>
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={isFirst}
                                  onClick={() => moveColumn(key, -1)}
                                  className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed"
                                  title="Naik"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isLast}
                                  onClick={() => moveColumn(key, 1)}
                                  className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed"
                                  title="Turun"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={resetColumns}>
                        <RotateCcw className="h-3 w-3 mr-1.5" />
                        Reset urutan default
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
                {enableAdd && onAdd && (
                  <button
                    type="button"
                    onClick={onAdd}
                    className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{addLabel}</span>
                  </button>
                )}
              {actions}
              {toolbar}
            </div>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-md p-2">
          {error}
        </p>
      )}

      {/* Body */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        {loading ? (
          <LoadingOverlay label="Memuat data..." />
        ) : (
          <Table>
            <TableHeader className="bg-zinc-50 dark:bg-zinc-900/80">
              <TableRow>
                {enableSelection && (
                  <TableHead style={{ width: 36 }} className="px-2">
                    <button
                      type="button"
                      onClick={togglePage}
                      disabled={pagedKeys.length === 0}
                      className="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-muted/60 disabled:opacity-40 disabled:cursor-not-allowed"
                      title={
                        allOnPageSelected
                          ? "Batal pilih semua di halaman"
                          : "Pilih semua di halaman"
                      }
                      aria-label="Pilih semua di halaman"
                    >
                      {allOnPageSelected ? (
                        <CheckSquare className="h-3.5 w-3.5 text-primary" />
                      ) : someOnPageSelected ? (
                        <MinusSquare className="h-3.5 w-3.5 text-primary" />
                      ) : (
                        <Square className="h-3.5 w-3.5 text-zinc-400" />
                      )}
                    </button>
                  </TableHead>
                )}
                {orderedColumns.map((c) => {
                  const isSorted = sortKey === c.key
                  const sortable = c.sortable !== false
                  return (
                    <TableHead
                      key={String(c.key)}
                      style={c.width ? { width: c.width } : undefined}
                      className={c.className}
                    >
                      {sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(String(c.key))}
                          className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                        >
                          {c.label}
                          {isSorted ? (
                            sortDir === "asc" ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )
                          ) : (
                            <ChevronsUpDown className="h-3 w-3 opacity-40" />
                          )}
                        </button>
                      ) : (
                        c.label
                      )}
                    </TableHead>
                  )
                })}
                {showActionsCol && (
                  <TableHead className="text-right">Aksi</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {paged.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={
                      orderedColumns.length +
                      (showActionsCol ? 1 : 0) +
                      (enableSelection ? 1 : 0)
                    }
                    className="text-center py-10 text-xs text-zinc-500"
                  >
                    <div className="flex flex-col items-center gap-2">
                      {emptyIcon ?? (
                        <Inbox className="h-8 w-8 text-zinc-300 dark:text-zinc-700" />
                      )}
                      <span>{emptyMessage}</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                paged.map((row, i) => {
                  const id = keyOf(row) || String((row as { id?: string }).id ?? i)
                  const isSelected = effectiveSelectedIds.has(id)
                  return (
                    <TableRow key={id}>
                      {enableSelection && (
                        <TableCell className="px-2">
                          <button
                            type="button"
                            onClick={() => toggleRow(id)}
                            className="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-muted/60"
                            aria-label={isSelected ? "Batal pilih" : "Pilih"}
                          >
                            {isSelected ? (
                              <CheckSquare className="h-3.5 w-3.5 text-primary" />
                            ) : (
                              <Square className="h-3.5 w-3.5 text-zinc-400" />
                            )}
                          </button>
                        </TableCell>
                      )}
                      {orderedColumns.map((c) => (
                        <TableCell key={String(c.key)} className={c.className}>
                          {c.render
                            ? c.render(row)
                            : ((row[c.key as keyof T] as ReactNode) ?? "—")}
                        </TableCell>
                      ))}
                      {showActionsCol && (
                        <TableCell className="text-right">
                          {rowActions
                            ? rowActions(row)
                            : (
                              <DefaultRowActions
                                row={row}
                                onEdit={onEdit}
                                onDelete={onDelete}
                              />
                            )}
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Footer */}
      {!loading && (isServerSide ? effectiveTotal > 0 : sorted.length > 0) && (
        <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {enablePagination
              ? `Menampilkan ${showingFrom}–${showingTo} dari ${effectiveTotal} data`
              : `Menampilkan ${sorted.length} dari ${data.length} data`}
          </p>
          {enablePagination && (
            <div className="inline-flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
              <select
                aria-label="Jumlah data per halaman"
                value={pageSize}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  setPageSize(n)
                  if (isServerSide) {
                    onPageSizeChange?.(n)
                    onPageChange?.(1)
                  } else {
                    setPage(1)
                  }
                }}
                className="h-7 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {pageSizeOptions.map((n) => (
                  <option key={n} value={n}>
                    {n}/hal
                  </option>
                ))}
              </select>
              <div className="inline-flex items-center gap-1">
                <Button
                  size="icon-xs"
                  variant="outline"
                  onClick={() => {
                    const np = Math.max(1, effectivePage - 1)
                    if (isServerSide) onPageChange?.(np)
                    else setPage(np)
                  }}
                  disabled={effectivePage <= 1}
                  title="Halaman sebelumnya"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="font-mono px-1.5 min-w-[3rem] text-center">
                  {effectivePage} / {totalPages}
                </span>
                <Button
                  size="icon-xs"
                  variant="outline"
                  onClick={() => {
                    const np = Math.min(totalPages, effectivePage + 1)
                    if (isServerSide) onPageChange?.(np)
                    else setPage(np)
                  }}
                  disabled={effectivePage >= totalPages}
                  title="Halaman berikutnya"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

// ============================================================
// Default row actions (Edit + Delete icon buttons)
// ============================================================

interface DefaultRowActionsProps<T> {
  row: T
  onEdit?: (row: T) => void
  onDelete?: (row: T) => void
}

function DefaultRowActions<T>({
  row,
  onEdit,
  onDelete,
}: DefaultRowActionsProps<T>) {
  return (
    <div className="inline-flex items-center gap-1">
      {onEdit && (
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => onEdit(row)}
          title="Edit"
        >
          <EditIcon />
        </Button>
      )}
      {onDelete && (
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => onDelete(row)}
          title="Hapus"
          className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
        >
          <TrashIcon />
        </Button>
      )}
    </div>
  )
}

function EditIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </svg>
  )
}