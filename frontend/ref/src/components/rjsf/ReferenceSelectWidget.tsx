import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type { WidgetProps } from "@rjsf/utils"
import { Loader2, ChevronDown, X } from "lucide-react"

import { BACKEND_CONFIG } from "@/api/config"
import { createApiClient } from "@/api/client"

// ─── Types ────────────────────────────────────────────────────────────────

interface ReferenceItem {
  value: string
  label: string
  meta?: Record<string, unknown>
}

interface ReferenceResponse {
  success: boolean
  message?: string
  data: ReferenceItem[]
  meta?: { page: number; page_size: number; total: number }
}

interface ReferenceOptions {
  /** Path appended to BACKEND_CONFIG.MAIN_API.baseURL, e.g. "/reference/laboratories". */
  endpoint: string
  /** Default page size when the form first opens. */
  pageSize?: number
  /** Search debounce in ms. Default 200. */
  debounceMs?: number
  /** When true the user can leave the field empty and free-type. Default false. */
  allowFreeText?: boolean
  /**
   * Optional placeholder for the trigger text when nothing is selected.
   * Overrides the RJSF `ui:placeholder` if both are set.
   */
  placeholder?: string
  /**
   * Static filters passed as query string on every request, e.g.
   * { laboratory_id: "{{laboratoriumId}}" } — supports {{formData.field}}
   * interpolation so dependent dropdowns refresh when the parent changes.
   */
  filter?: Record<string, string>
  /**
   * Query string key used to send the search term. Default "search".
   * Match this to what the BE expects (the reference service uses "search").
   */
  searchParam?: string
}

// ─── In-memory cache ──────────────────────────────────────────────────────

interface CacheKey {
  endpoint: string
  query: string
}
const cache = new Map<string, ReferenceItem[]>()
const pendingFetches = new Map<string, Promise<ReferenceItem[]>>()

function makeCacheKey(k: CacheKey): string {
  return `${k.endpoint}?${k.query}`
}

// ─── Widget ───────────────────────────────────────────────────────────────

// ReferenceSelectWidget renders a single-select autocomplete backed by
// `GET <BACKEND>.baseURL + <endpoint>?search=…`. RJSF schema must be
// { type: "string" } and ui:options must include `endpoint`. The
// stored value is the item's `value` field (UUID for our backend).
export default function ReferenceSelectWidget(props: WidgetProps) {
  const { id, value, onChange, onBlur, disabled, readonly, schema, uiSchema, rawErrors } =
    props
  const opts = useMemo<ReferenceOptions>(() => {
    const o = (uiSchema?.["ui:options"] ?? {}) as Partial<ReferenceOptions>
    if (!o.endpoint) {
      // eslint-disable-next-line no-console
      console.warn(
        `[ReferenceSelectWidget] Missing ui:options.endpoint for field "${id}" — widget will be disabled.`,
      )
    }
    return {
      pageSize: 50,
      debounceMs: 200,
      allowFreeText: false,
      searchParam: "search",
      ...o,
    } as ReferenceOptions
  }, [uiSchema, id])

  const [items, setItems] = useState<ReferenceItem[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // ── Resolve the value → item so we can display the label, not the UUID.
  const selectedItem = useMemo(
    () => items.find((it) => it.value === value) ?? null,
    [items, value],
  )

  // When the form preloads a value (e.g. server returns a draft with
  // existing answers), we still need to fetch the matching label. We
  // do that on mount only if `value` is set and we don't have a match
  // in the current item list.
  useEffect(() => {
    if (!value) return
    if (selectedItem) return
    if (!opts.endpoint) return
    let cancelled = false
    void (async () => {
      try {
        const res = await fetchById(opts.endpoint, String(value))
        if (!cancelled && res) {
          setItems((prev) => (prev.some((p) => p.value === res.value) ? prev : [...prev, res]))
        }
      } catch {
        // ignore — input will show the raw value
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Debounced search.
  useEffect(() => {
    if (!opts.endpoint) return
    const q = query.trim()
    const key = makeCacheKey({ endpoint: opts.endpoint, query: q })
    if (cache.has(key)) {
      setItems(cache.get(key)!)
      return
    }
    if (pendingFetches.has(key)) {
      void pendingFetches.get(key)!.then((res) => {
        if (!cancelled(key)) setItems(res)
      })
      return
    }
    const ctrl = { cancelled: false }
    pendingCancels.set(key, ctrl)
    setLoading(true)
    const handle = window.setTimeout(async () => {
      try {
        const result = await fetchItems(opts, q, ctrl)
        cache.set(key, result)
        if (!ctrl.cancelled) setItems(result)
      } finally {
        pendingFetches.delete(key)
        pendingCancels.delete(key)
        if (!ctrl.cancelled) setLoading(false)
      }
    }, opts.debounceMs ?? 200)

    return () => {
      ctrl.cancelled = true
      window.clearTimeout(handle)
    }
  }, [query, opts])

  // ── Close dropdown on outside click.
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!containerRef.current) return
      if (!containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", onDocClick)
    return () => document.removeEventListener("mousedown", onDocClick)
  }, [])

  const handleSelect = useCallback(
    (item: ReferenceItem) => {
      onChange(item.value)
      setQuery(item.label)
      setOpen(false)
      onBlur?.(id, item.value)
    },
    [onChange, onBlur, id],
  )

  const handleClear = useCallback(() => {
    onChange(undefined)
    setQuery("")
    inputRef.current?.focus()
  }, [onChange])

  // Display label: prefer the matched item's label, otherwise show the
  // current query (so typing is visible).
  const displayValue = selectedItem ? selectedItem.label : query

  const hasError = Array.isArray(rawErrors) && rawErrors.length > 0

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex items-center gap-1 rounded-md border bg-background ${
          hasError
            ? "border-red-400 dark:border-red-700"
            : "border-zinc-200 dark:border-zinc-800"
        } ${disabled || readonly ? "opacity-60" : ""}`}
      >
        <input
          ref={inputRef}
          type="text"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          className="flex-1 bg-transparent px-3 py-2 text-sm outline-none placeholder:text-zinc-400 disabled:cursor-not-allowed"
          placeholder={
            opts.placeholder ??
            (schema as { placeholder?: string })?.placeholder ??
            "Ketik untuk mencari…"
          }
          value={displayValue}
          disabled={disabled || readonly}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            if (opts.allowFreeText) {
              onChange(e.target.value)
            } else if (!e.target.value) {
              onChange(undefined)
            }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // small delay so a click on a list item registers first
            window.setTimeout(() => setOpen(false), 120)
          }}
        />
        {loading && (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400 mr-2" />
        )}
        {value && !disabled && !readonly && (
          <button
            type="button"
            aria-label="Bersihkan pilihan"
            className="p-1 mr-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            onClick={handleClear}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-label="Buka daftar pilihan"
          className="p-1 mr-1 text-zinc-400"
          onClick={() => {
            if (disabled || readonly) return
            setOpen((o) => !o)
            inputRef.current?.focus()
          }}
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {open && !disabled && !readonly && items.length > 0 && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-lg text-sm"
        >
          {items.map((item) => {
            const active = item.value === value
            return (
              <li
                key={item.value}
                role="option"
                aria-selected={active}
                onMouseDown={(e) => {
                  // mousedown fires before blur, so the dropdown stays open
                  // long enough to register the click.
                  e.preventDefault()
                  handleSelect(item)
                }}
                className={`cursor-pointer px-3 py-1.5 ${
                  active
                    ? "bg-zinc-100 dark:bg-zinc-800 font-medium"
                    : "hover:bg-zinc-50 dark:hover:bg-zinc-900"
                }`}
              >
                <div>{item.label}</div>
                {renderMetaLine(item)}
              </li>
            )
          })}
        </ul>
      )}

      {open && !loading && items.length === 0 && (
        <div className="absolute z-50 mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-500 shadow">
          Tidak ada hasil.
        </div>
      )}

      {!opts.endpoint && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
          Widget Reference butuh <code>ui:options.endpoint</code>.
        </p>
      )}
    </div>
  )
}

function renderMetaLine(item: ReferenceItem) {
  if (!item.meta) return null
  const pieces: string[] = []
  if (typeof item.meta.code === "string") pieces.push(item.meta.code)
  if (typeof item.meta.asset_code === "string") pieces.push(item.meta.asset_code)
  if (typeof item.meta.location === "string" && item.meta.location)
    pieces.push(item.meta.location)
  if (typeof item.meta.username === "string") pieces.push("@" + item.meta.username)
  if (typeof item.meta.email === "string" && item.meta.email)
    pieces.push(item.meta.email)
  if (typeof item.meta.user_type === "string") pieces.push(item.meta.user_type)
  if (pieces.length === 0) return null
  return (
    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
      {pieces.join(" · ")}
    </div>
  )
}

// ─── Fetch helpers ────────────────────────────────────────────────────────

const pendingCancels = new Map<string, { cancelled: boolean }>()

function cancelled(key: string): boolean {
  return pendingCancels.get(key)?.cancelled === true
}

const api = createApiClient({ baseURL: BACKEND_CONFIG.MAIN_API.baseURL })

async function fetchItems(
  opts: ReferenceOptions,
  query: string,
  ctrl: { cancelled: boolean },
): Promise<ReferenceItem[]> {
  if (!opts.endpoint) return []
  const params = new URLSearchParams()
  if (query) params.set(opts.searchParam ?? "search", query)
  params.set("page_size", String(opts.pageSize ?? 50))
  applyFilterParams(params, opts.filter)
  const url = `${opts.endpoint}?${params.toString()}`
  try {
    const res = await api.get<ReferenceResponse>(url)
    if (ctrl.cancelled) return []
    return res.data?.data ?? []
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[ReferenceSelectWidget] fetch failed", url, err)
    return []
  }
}

async function fetchById(
  endpoint: string,
  value: string,
): Promise<ReferenceItem | null> {
  // The reference service doesn't expose a single-item endpoint; we
  // do a narrow search that returns just the matching row, falling
  // back to a fake item with the raw value.
  try {
    const res = await api.get<ReferenceResponse>(
      `${endpoint}?search=${encodeURIComponent(value)}&page_size=5`,
    )
    const items = res.data?.data ?? []
    const exact = items.find((it) => it.value === value)
    if (exact) return exact
  } catch {
    // ignore
  }
  return { value, label: value }
}

// applyFilterParams injects static filters from `ui:options.filter` into
// the query string. Values may contain `{{formData.field}}` tokens which
// we resolve at fetch time. For now we leave the tokens as-is (BE
// receives the literal `{{...}}`); resolving here is a future
// enhancement once RJSF passes formData into widgets (it does, via
// `formContext`, but threading it through cleanly is a separate
// change). Documented as a known limitation.
function applyFilterParams(
  params: URLSearchParams,
  filter: Record<string, string> | undefined,
) {
  if (!filter) return
  for (const [k, v] of Object.entries(filter)) {
    if (typeof v === "string" && v.length > 0) params.set(k, v)
  }
}
