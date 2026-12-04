import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { WidgetProps, EnumOptionsType } from "@rjsf/utils"
import { ChevronDown, X, Search } from "lucide-react"

// ─── Helpers ──────────────────────────────────────────────────────────────

function optionLabel(opt: EnumOptionsType): string {
  return opt.label
}

// tokenize splits a search query by whitespace. Each token is lowercased
// and trimmed; empty tokens are dropped so "  foo  bar  " → ["foo","bar"].
function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

// matchesAllTokens returns true if every token in `tokens` appears as a
// substring in `text`. Multi-keyword AND search: typing "lab komputer"
// matches "Laboratorium Komputer" because both tokens are present,
// even though the literal phrase is not.
function matchesAllTokens(text: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true
  const haystack = text.toLowerCase()
  return tokens.every((t) => haystack.includes(t))
}

// renderHighlight wraps occurrences of `tokens` in <mark> so the user
// can see WHY an option matched. Tokenization is identical to the
// filter so what they see matches what they typed.
function renderHighlight(label: string, tokens: string[]): React.ReactNode {
  if (tokens.length === 0) return label
  const lower = label.toLowerCase()
  const out: React.ReactNode[] = []
  let i = 0
  let safety = 0
  while (i < label.length && safety++ < label.length + 1) {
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
      out.push(label.slice(i))
      break
    }
    if (nextHit > i) out.push(label.slice(i, nextHit))
    out.push(
      <mark
        key={`${nextHit}-${nextLen}`}
        className="bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 rounded-sm px-0.5"
      >
        {label.slice(nextHit, nextHit + nextLen)}
      </mark>,
    )
    i = nextHit + nextLen
  }
  return out
}

// ─── Widget ───────────────────────────────────────────────────────────────

/**
 * SearchableSelectWidget — RJSF widget for fields declared as
 * `type: "string"` + `enum` (or oneOf/anyOf with const). Renders an
 * input + dropdown; multi-keyword AND search across labels, with
 * matched substrings highlighted, keyboard navigation (Arrow / Enter /
 * Esc), and a clear (×) button.
 *
 * Wire-up: registered in `rjsfWidgets` under the name
 * `SearchableSelect` — set `ui:widget: "SearchableSelect"` on the
 * field to use it. Falls back to a plain text input when no enum
 * options are present.
 */
export default function SearchableSelectWidget(props: WidgetProps) {
  const {
    id,
    value,
    onChange,
    onBlur,
    disabled,
    readonly,
    schema,
    options,
    rawErrors,
    uiSchema,
  } = props

  const enumOptions = (options.enumOptions ?? []) as EnumOptionsType[]
  const hasEnum = enumOptions.length > 0
  const placeholder =
    (uiSchema?.["ui:placeholder"] as string | undefined) ??
    (schema as { placeholder?: string })?.placeholder ??
    "Ketik untuk mencari…"

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIdx, setActiveIdx] = useState<number>(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // ── Selected display (label of the currently chosen option).
  const selectedLabel = useMemo(() => {
    if (value === undefined || value === null) return ""
    const found = enumOptions.find((o) => String(o.value) === String(value))
    return found?.label ?? String(value)
  }, [value, enumOptions])

  // ── Tokenized query + filtered options.
  const tokens = useMemo(() => tokenize(query), [query])
  const filtered = useMemo(() => {
    if (tokens.length === 0) return enumOptions
    return enumOptions.filter((o) => matchesAllTokens(optionLabel(o), tokens))
  }, [tokens, enumOptions])

  // Reset the keyboard highlight when the filtered list changes shape.
  useEffect(() => {
    if (activeIdx >= filtered.length) setActiveIdx(-1)
  }, [filtered.length, activeIdx])

  // ── Outside click closes dropdown.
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

  // ── Auto-open when the user starts typing. We also want to start
  // the query fresh when the input is focused with no selection, so
  // the field doubles as a search box from the very first keystroke.
  useEffect(() => {
    if (query && !open) setOpen(true)
  }, [query, open])

  const commit = useCallback(
    (val: string | undefined) => {
      onChange(val)
      onBlur?.(id, val as unknown as string)
    },
    [onChange, onBlur, id],
  )

  const handleSelect = useCallback(
    (opt: EnumOptionsType) => {
      const v = opt.value === undefined || opt.value === null
        ? undefined
        : String(opt.value)
      commit(v)
      setQuery("")
      setOpen(false)
      setActiveIdx(-1)
    },
    [commit],
  )

  const handleClear = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation()
      commit(undefined)
      setQuery("")
      inputRef.current?.focus()
    },
    [commit],
  )

  // ── Keyboard nav.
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

  // Fall back to a plain input when there's no enum (e.g. a free-text
  // field that someone accidentally routed here). The user will get
  // the same UX as a normal text widget.
  if (!hasEnum) {
    return (
      <input
        id={id}
        type="text"
        className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary disabled:opacity-60"
        value={value ?? ""}
        disabled={disabled || readonly}
        placeholder={placeholder}
        onChange={(e) => commit(e.target.value || undefined)}
        onBlur={() => onBlur?.(id, value)}
      />
    )
  }

  const hasError = Array.isArray(rawErrors) && rawErrors.length > 0
  // Show the query while the dropdown is open or while the user is
  // actively typing; otherwise show the chosen label so the closed
  // widget still tells them what they've picked.
  const showQuery = open || (query.length > 0 && !selectedLabel)
  const displayValue = showQuery ? query : selectedLabel

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex items-center gap-1 rounded-md border bg-background transition-colors ${
          hasError
            ? "border-red-400 dark:border-red-700"
            : open
              ? "border-primary ring-1 ring-primary"
              : "border-zinc-200 dark:border-zinc-800"
        } ${disabled || readonly ? "opacity-60" : ""}`}
      >
        <div className="pl-2.5 text-zinc-400 shrink-0">
          <Search className="h-3.5 w-3.5" />
        </div>
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          className="flex-1 min-w-0 bg-transparent px-1.5 py-2 text-sm outline-none placeholder:text-zinc-400 disabled:cursor-not-allowed"
          placeholder={selectedLabel ? "" : placeholder}
          value={displayValue}
          disabled={disabled || readonly}
          onChange={(e) => {
            const next = e.target.value
            setQuery(next)
            if (!open) setOpen(true)
            setActiveIdx(-1)
            // Clearing the text also clears the stored value so the
            // user can re-pick freely. This is the "ketik leluasa"
            // behavior: typing without choosing doesn't get stuck.
            if (!next) commit(undefined)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {value && !disabled && !readonly && (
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
          className="p-1.5 mr-1 text-zinc-400 shrink-0"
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

      {open && !disabled && !readonly && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-lg text-sm"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-xs text-zinc-500 italic">
              {tokens.length > 0
                ? `Tidak ada hasil untuk "${query.trim()}".`
                : "Tidak ada pilihan."}
            </li>
          ) : (
            filtered.map((opt, idx) => {
              const active = idx === activeIdx
              const isSelected = String(opt.value) === String(value)
              return (
                <li
                  key={String(opt.value) + "-" + idx}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    // mousedown fires before blur, so the dropdown
                    // stays open long enough to register the click.
                    e.preventDefault()
                    handleSelect(opt)
                  }}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={`cursor-pointer px-3 py-1.5 ${
                    active
                      ? "bg-zinc-100 dark:bg-zinc-800"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-900"
                  } ${isSelected ? "font-medium text-primary" : ""}`}
                >
                  {renderHighlight(optionLabel(opt), tokens)}
                </li>
              )
            })
          )}
        </ul>
      )}
    </div>
  )
}
