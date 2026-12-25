import * as React from "react"
import { Combobox } from "@base-ui/react/combobox"
import { Select } from "@base-ui/react/select"
import { Check, ChevronDown, Search, X } from "lucide-react"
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
  /** Minimal jumlah opsi sebelum dropdown otomatis memakai kolom pencarian. */
  searchThreshold?: number
  /** Ukuran kontrol. `lg` dipakai pada form publik agar lebih mudah diisi. */
  size?: "sm" | "lg"
}

const POPUP_ANIMATION =
  "origin-[var(--transform-origin)] transition-[opacity,transform] duration-150 ease-out data-starting-style:opacity-0 data-starting-style:-translate-y-1 data-starting-style:scale-[0.98] data-ending-style:opacity-0 data-ending-style:-translate-y-1 data-ending-style:scale-[0.98]"

/**
 * Dropdown pilihan kustom (bukan elemen `<select>` bawaan browser).
 *
 * Opsi sedikit (≤ 4) memakai Select base-ui; opsi banyak otomatis memakai
 * Combobox dengan kolom pencarian — daftar panjang seperti tenant/unit/role
 * tidak bisa dinavigasi dengan scroll dropdown biasa.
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
  searchThreshold = 4,
  size = "sm",
}: OptionSelectProps) {
  const searchable = options.length > searchThreshold

  if (!searchable) {
    return (
      <PlainOptionSelect
        value={value}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
        id={id}
        className={className}
        aria-label={ariaLabel}
        size={size}
      />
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
      size={size}
    />
  )
}

type OptionSelectBaseProps = Omit<OptionSelectProps, "searchThreshold">

function PlainOptionSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  id,
  className,
  "aria-label": ariaLabel,
  size = "sm",
}: OptionSelectBaseProps) {
  // Nilai yang tidak ada di daftar tetap ditampilkan agar tidak hilang.
  const known = options.some((o) => o.value === value)
  const items = React.useMemo(
    () => (!known && value ? [{ value, label: value }, ...options] : options),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- daftar opsi ikut berubah saat ada nilai baru
    [known, value, options]
  )

  return (
    <Select.Root
      items={items}
      value={value === "" ? null : value}
      onValueChange={(next) => {
        const resolved =
          typeof next === "string" ? next : ((next as OptionSelectOption | null)?.value ?? "")
        onChange(resolved)
      }}
      disabled={disabled}
    >
      <Select.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          "flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-2.5 text-left text-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
          size === "lg" && "h-11 px-3 text-sm",
          className
        )}
      >
        <Select.Value
          placeholder={placeholder}
          className="truncate data-placeholder:text-muted-foreground"
        />
        <Select.Icon className="shrink-0 text-muted-foreground">
          <ChevronDown className="h-3.5 w-3.5" />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal>
        <Select.Positioner sideOffset={4} className="z-50 w-[var(--anchor-width)]">
          <Select.Popup
            className={cn(
              "max-h-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none",
              POPUP_ANIMATION
            )}
          >
            <Select.List className="outline-none">
              {items.map((opt) => (
                <Select.Item
                  key={opt.value}
                  value={opt.value}
                  className="flex cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-xs outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <Select.ItemIndicator className="shrink-0 text-primary">
                    <Check className="h-3.5 w-3.5" />
                  </Select.ItemIndicator>
                  <Select.ItemText className="min-w-0 flex-1 truncate">
                    {opt.label}
                  </Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

type SearchableOptionSelectProps = OptionSelectBaseProps

function SearchableOptionSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  id,
  className,
  "aria-label": ariaLabel,
  size = "sm",
}: SearchableOptionSelectProps) {
  // Koleksi Combobox harus stabil; rebuild tiap render akan mereset teks pencarian.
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
          size === "lg" && "h-11",
          className
        )}
      >
        <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <Combobox.Input
          id={id}
          aria-label={ariaLabel}
          placeholder={placeholder}
          className={cn(
            "h-full w-full min-w-0 rounded-lg bg-transparent pl-7 pr-16 text-xs outline-none placeholder:text-muted-foreground",
            size === "lg" && "text-sm"
          )}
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
          <Combobox.Popup
            className={cn(
              "max-h-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md outline-none",
              POPUP_ANIMATION
            )}
          >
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
