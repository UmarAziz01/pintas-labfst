import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDown, Loader2, Search, X } from "lucide-react"

export interface SearchableSelectOption {
  value: string
  label: string
  sublabel?: string
  /** Optional keywords to include in the multi-token AND search. */
  searchTokens?: string[]
}

interface SearchableSelectProps {
  /** Currently selected value, or undefined for empty. */
  value: string | undefined
  /** Called when the user picks an option. `undefined` clears the field. */
  onChange: (next: string | undefined) => void
  /** Options to choose from. Required. */
  options: SearchableSelectOption[]
  /** When true, the user can leave the field empty and free-type. Default false. */
  allowFreeText?: boolean
  /** Show a spinner and disable interaction while loading. */
  loading?: boolean
  /** Disable the control (e.g. readonly mode). */
  disabled?: boolean
  /** Placeholder when nothing is selected. */
  placeholder?: string
  /** Tailwind class for the wrapper width. */
  className?: string
  /** id attribute on the underlying input. */
  id?: string
}

// ─── Search helpers (mirrored from rjsf/SearchableSelectWidget) ────────────

function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

function matchesAllTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true
  return tokens.every((t) => haystack.includes(t))
}

function renderHighlight(
  text: string,
  tokens: string[],
): React.ReactNode {
  if (tokens.length === 0 || !text) return text
  const lower = text.toLowerCase()
  const out: React.ReactNode[] = []
  let i = 0
  let safety = 0
  while (i < text.length && safety++ < text.length + 1) {
    let nextHit = -1
    let nextLen = 0
    for (const t of tokens) {
      const idx = lower.indexOf(t, i)
      if (idx !== -1 && (nextHit === -1 || idx < nextHit)) {
        nextHit = idx
        nextLen = t.length
      }
    }
    if (nextHit === -1) {
      out.push(text.slice(i))
      break
    }
    if (nextHit > i) out.push(text.slice(i, nextHit))
    out.push(
      <mark
        key={`${nextHit}-${nextLen}`}
        className="bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 rounded-sm px-0.5"
      >
        {text.slice(nextHit, nextHit + nextLen)}
      </mark>,
    )
    i = nextHit + nextLen
  }
  return out
}

// ─── Component ─────────────────────────────────────────────────────────────

/**
 * SearchableSelect — standalone searchable dropdown for admin forms.
 * Behaves like a native `<select>` with a search box on top: typing
 * narrows the list (multi-keyword AND), arrow keys move the highlight,
 * Enter picks, Esc closes. The match highlight is amber so it matches
 * the RJSF SearchableSelectWidget styling elsewhere in the app.
 */
export function SearchableSelect({
  value,
  onChange,
  options,
  allowFreeText = false,
  loading = false,
  disabled = false,
  placeholder = "Ketik untuk mencari…",
  className,
  id,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIdx, setActiveIdx] = useState<number>(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value],
  )

  const tokens = useMemo(() => tokenize(query), [query])
  const filtered = useMemo(() => {
    if (tokens.length === 0) return options
    return options.filter((o) => {
      const haystack = [
        o.label,
        o.sublabel ?? "",
        ...(o.searchTokens ?? []),
      ]
        .join(" ")
        .toLowerCase()
      return matchesAllTokens(haystack, tokens)
    })
  }, [tokens, options])

  useEffect(() => {
    if (activeIdx >= filtered.length) setActiveIdx(-1)
  }, [filtered.length, activeIdx])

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

  const commit = (next: string | undefined) => {
    onChange(next)
  }

  const handleSelect = (opt: SearchableSelectOption) => {
    commit(opt.value)
    setQuery("")
    setOpen(false)
    setActiveIdx(-1)
  }

  const handleClear = (e?: React.MouseEvent) => {
    e?.stopPropagation()
    commit(undefined)
    setQuery("")
    inputRef.current?.focus()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false)
      return
    }
    if (e.key === "ArrowDown") {
      e.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      setActiveIdx((i) => Math.min(i + 1, filtered.length - 1))
      return
    }
    if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIdx((i) => Math.max(i - 1, 0))
      return
    }
    if (e.key === "Enter") {
      e.preventDefault()
      if (activeIdx >= 0 && filtered[activeIdx]) {
        handleSelect(filtered[activeIdx])
      }
    }
  }

  const showQuery = open || (query.length > 0 && !selected)
  const displayValue = showQuery ? query : selected?.label ?? ""

  return (
    <div ref={containerRef} className={`relative ${className ?? ""}`}>
      <div
        className={`flex items-center gap-1 rounded-md border bg-background transition-colors ${
          open
            ? "border-primary ring-1 ring-primary"
            : "border-zinc-200 dark:border-zinc-800"
        } ${disabled ? "opacity-60" : ""}`}
      >
        <div className="pl-2 text-zinc-400 shrink-0">
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Search className="h-3.5 w-3.5" />
          )}
        </div>
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={id ? `${id}-listbox` : undefined}
          className="flex-1 min-w-0 bg-transparent px-1.5 py-1.5 text-xs outline-none placeholder:text-zinc-400 disabled:cursor-not-allowed"
          placeholder={selected ? "" : placeholder}
          value={displayValue}
          disabled={disabled}
          onChange={(e) => {
            const next = e.target.value
            setQuery(next)
            if (!open) setOpen(true)
            setActiveIdx(-1)
            if (allowFreeText) {
              commit(next || undefined)
            } else if (!next) {
              commit(undefined)
            }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {value && !disabled && (
          <button
            type="button"
            aria-label="Bersihkan pilihan"
            className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 shrink-0"
            onClick={handleClear}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-label="Buka daftar pilihan"
          className="p-1 mr-1 text-zinc-400 shrink-0"
          onClick={() => {
            if (disabled) return
            setOpen((o) => !o)
            inputRef.current?.focus()
          }}
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {open && !disabled && (
        <ul
          id={id ? `${id}-listbox` : undefined}
          role="listbox"
          className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-lg text-xs"
        >
          {loading ? (
            <li className="px-3 py-2 text-zinc-500 italic">Memuat…</li>
          ) : filtered.length === 0 ? (
            <li className="px-3 py-2 text-zinc-500 italic">
              {tokens.length > 0
                ? `Tidak ada hasil untuk "${query.trim()}".`
                : "Tidak ada pilihan."}
            </li>
          ) : (
            filtered.map((opt, idx) => {
              const isActive = idx === activeIdx
              const isSelected = opt.value === value
              return (
                <li
                  key={`${opt.value}-${idx}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    handleSelect(opt)
                  }}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={`cursor-pointer px-3 py-1.5 ${
                    isActive
                      ? "bg-zinc-100 dark:bg-zinc-800"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-900"
                  } ${isSelected ? "font-medium text-primary" : ""}`}
                >
                  <div>{renderHighlight(opt.label, tokens)}</div>
                  {opt.sublabel && (
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      {renderHighlight(opt.sublabel, tokens)}
                    </div>
                  )}
                </li>
              )
            })
          )}
        </ul>
      )}
    </div>
  )
}
