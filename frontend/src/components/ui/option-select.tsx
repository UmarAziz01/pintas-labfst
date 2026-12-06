import * as React from "react"
import { Combobox } from "@base-ui/react/combobox"
import { ChevronDown, Search, X } from "lucide-react"
import { cn } from "cn"

export interface OptionSelectOption {
  value: string
  label: string
  description?: string
}

export interface OptionSelectProps {
  value: string
  onChange: (value: string) => void
  options: OptionSelectOption[]
  placeholder?: string
  disabled?: boolean
  id?: string
  className?: string
  "aria-label"?: string
  /** Minimal jumlah opsi sebelum dropdown diganti combo box yang bisa dicari. */
  searchThreshold?: number
}

/**
 * Dropdown pilihan.
 *
 * Opsi sedikit (≤ 5) memakai `<select>` biasa; opsi banyak memakai Combobox
 * base-ui dengan kolom pencarian — daftar panjang seperti tenant/unit/role tidak
 * bisa dinavigasi dengan scroll dropdown biasa.
 */
export function OptionSelect({
  value,
  onChange,
  options,
  placeholder = "Pilih…",
  disabled,
  id,
  className,
  "aria-label": ariaLabel,
  searchThreshold = 5,
}: OptionSelectProps) {
  const searchable = options.length > searchThreshold

  if (!searchable) {
    const known = options.some((o) => o.value === value)
    return (
      <select
        id={id}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-8 w-full rounded-lg border border-input bg-background px-2.5 text-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        {!known ? <option value={value}>{value || placeholder}</option> : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    )
  }

  return (
    <SearchableOptionSelect
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      disabled={disabled}
      id={id}
      className={className}
      aria-label={ariaLabel}
    />
  )
}

type SearchableOptionSelectProps = OptionSelectProps

function SearchableOptionSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  id,
  className,
  "aria-label": ariaLabel,
}: SearchableOptionSelectProps) {
  // Koleksi Combobox harus stabil;重建 tiap render akan mereset teks pencarian.
  const signature = options.map((o) => `${o.value}|${o.label}`).join("||")
  const items = React.useMemo(
    () =>
      Combobox.createItems(options, {
        getValue: (o) => o.value,
        getLabel: (o) => o.label,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- koleksi sengaja dikunci oleh signature
    [signature]
  )

  return (
    <Combobox.Root
      items={items}
      value={value === "" ? null : value}
      onValueChange={(next) => {
        // Base UI bisa mengirim nilai item (string) atau objek opsi.
        const resolved =
          typeof next === "string" ? next : ((next as OptionSelectOption | null)?.value ?? "")
        onChange(resolved)
      }}
      disabled={disabled}
    >
      <Combobox.InputGroup
        className={cn(
          "relative flex h-8 w-full items-center rounded-lg border border-input bg-background transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <Combobox.Input
          id={id}
          aria-label={ariaLabel}
          placeholder={placeholder}
          className="h-full w-full min-w-0 rounded-lg bg-transparent pl-7 pr-16 text-xs outline-none placeholder:text-muted-foreground"
        />
        <div className="absolute right-1 flex h-full items-center gap-0.5">
          {value ? (
            <Combobox.Clear
              aria-label="Bersihkan pilihan"
              className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </Combobox.Clear>
          ) : null}
          <Combobox.Trigger
            aria-label="Buka daftar pilihan"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </Combobox.Trigger>
        </div>
      </Combobox.InputGroup>

      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="z-50 w-[var(--anchor-width)]">
          <Combobox.Popup className="max-h-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md">
            <Combobox.Empty className="px-2 py-3 text-xs text-muted-foreground">
              Tidak ada opsi yang cocok.
            </Combobox.Empty>
            <Combobox.List className="outline-none">
              {(option: OptionSelectOption) => (
                <Combobox.Item
                  key={option.value}
                  value={option.value}
                  className="flex cursor-default select-none flex-col rounded-md px-2 py-1.5 text-xs outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-selected:font-medium"
                >
                  <span>{option.label}</span>
                  {option.description ? (
                    <span className="text-[11px] text-muted-foreground">
                      {option.description}
                    </span>
                  ) : null}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}
