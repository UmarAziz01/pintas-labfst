import { useEffect, useMemo, useState } from "react"
import { ArrowDown, ArrowUp, Columns3, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export interface ColumnConfigDef {
  key: string
  label: string
  defaultVisible?: boolean
}

interface ColumnConfigState {
  order: string[]
  hidden: string[]
}

const STORAGE_PREFIX = "pintas_table_cfg_"

export function loadColumnConfig(
  tableId: string,
  columns: ColumnConfigDef[],
): ColumnConfigState {
  const defaultOrder = columns.map((c) => c.key)
  const defaultHidden = columns.filter((c) => c.defaultVisible === false).map((c) => c.key)
  if (typeof window === "undefined") {
    return { order: defaultOrder, hidden: defaultHidden }
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${tableId}`)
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

/** Urutan & visibilitas kolom tabel, disimpan di localStorage per tabel. */
export function useColumnConfig<T extends ColumnConfigDef>(tableId: string, columns: T[]) {
  const [colConfig, setColConfig] = useState<ColumnConfigState>(() =>
    loadColumnConfig(tableId, columns),
  )

  useEffect(() => {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${tableId}`, JSON.stringify(colConfig))
    } catch {
      /* ignore */
    }
  }, [tableId, colConfig])

  const colMap = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns])

  const orderedColumns = useMemo(
    () =>
      colConfig.order
        .map((key) => colMap.get(key))
        .filter((c): c is T => Boolean(c)),
    [colConfig.order, colMap],
  )

  const visibleColumns = useMemo(
    () => orderedColumns.filter((c) => !colConfig.hidden.includes(c.key)),
    [orderedColumns, colConfig.hidden],
  )

  const toggleColumnVisibility = (key: string) => {
    setColConfig((prev) => {
      const isHidden = prev.hidden.includes(key)
      if (!isHidden && prev.order.length - prev.hidden.length <= 1) {
        return prev // Sisakan minimal satu kolom terlihat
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

  return {
    orderedColumns,
    visibleColumns,
    hiddenKeys: colConfig.hidden,
    toggleColumnVisibility,
    moveColumn,
    resetColumns,
  }
}

interface ColumnConfigMenuProps {
  orderedColumns: Array<{ key: string; label: string }>
  /** Kode kolom yang disembunyikan. */
  hiddenKeys: string[]
  visibleCount: number
  totalCount: number
  onToggle: (key: string) => void
  onMove: (key: string, dir: -1 | 1) => void
  onReset: () => void
}

/** Dropdown "Kolom (n/m)" untuk mengatur kolom yang tampil beserta urutannya. */
export function ColumnConfigMenu({
  orderedColumns,
  hiddenKeys,
  visibleCount,
  totalCount,
  onToggle,
  onMove,
  onReset,
}: ColumnConfigMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
            <Columns3 className="h-3.5 w-3.5" />
            <span>
              Kolom ({visibleCount}/{totalCount})
            </span>
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-64 p-2 space-y-1.5">
        <div className="flex items-center justify-between px-1 pb-1 border-b">
          <span className="text-xs font-semibold">Atur Kolom & Urutan</span>
          <button
            type="button"
            onClick={onReset}
            className="text-[11px] text-primary hover:underline inline-flex items-center gap-1"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>
        <div className="max-h-64 overflow-y-auto space-y-1">
          {orderedColumns.map((col, idx) => (
            <div
              key={col.key}
              className="flex items-center justify-between gap-1 rounded px-1.5 py-1 hover:bg-accent/60 text-xs"
            >
              <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                <input
                  type="checkbox"
                  checked={!hiddenKeys.includes(col.key)}
                  onChange={() => onToggle(col.key)}
                  className="rounded border-border accent-primary"
                />
                <span className="truncate">{col.label}</span>
              </label>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => onMove(col.key, -1)}
                  className="p-0.5 rounded hover:bg-background disabled:opacity-30"
                  title="Geser ke atas / kiri"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === orderedColumns.length - 1}
                  onClick={() => onMove(col.key, 1)}
                  className="p-0.5 rounded hover:bg-background disabled:opacity-30"
                  title="Geser ke bawah / kanan"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
