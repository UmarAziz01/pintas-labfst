import { ImagePlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import type { AppConfigItemField } from "@/features/settings/api/useAppConfig"
import { ObjectListEditor, StringListEditor } from "./SettingListEditor"

interface AppConfigControlProps {
  type: string
  value: unknown
  options: string[]
  itemFields: AppConfigItemField[]
  isSet: boolean
  onChange: (next: unknown) => void
  onPickImage?: (index: number, fieldKey: string) => void
  /** Buka pemilih aset untuk setting bertipe `asset`. */
  onPickAsset?: () => void
}

/**
 * Kontrol form untuk satu setting, dipilih berdasarkan tipe dari backend.
 */
export function AppConfigControl({
  type,
  value,
  options,
  itemFields,
  isSet,
  onChange,
  onPickImage,
  onPickAsset,
}: AppConfigControlProps) {
  if (type === "bool") {
    return (
      <Switch
        checked={Boolean(value)}
        onCheckedChange={(checked) => onChange(checked)}
      />
    )
  }

  if (type === "select") {
    return (
      <select
        aria-label="Nilai"
        value={String(value ?? "")}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    )
  }

  if (type === "password") {
    return (
      <Input
        type="password"
        value={String(value ?? "")}
        placeholder={
          isSet ? "•••••••• (kosongkan bila tidak diubah)" : "Belum ada nilai"
        }
        autoComplete="new-password"
        onChange={(e) => onChange(e.target.value)}
        className="h-9"
      />
    )
  }

  if (type === "int") {
    return (
      <Input
        type="number"
        value={String(value ?? "")}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        className="h-9"
      />
    )
  }

  if (type === "color") {
    const text = String(value ?? "")
    return (
      <div className="flex items-center gap-2">
        <Input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(text) ? text : "#2563eb"}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-14 p-1"
          aria-label="Pilih warna"
        />
        <Input
          type="text"
          value={text}
          placeholder="#2563EB"
          onChange={(e) => onChange(e.target.value)}
          className="h-9"
        />
      </div>
    )
  }

  if (type === "string_list") {
    return (
      <StringListEditor
        values={Array.isArray(value) ? (value as string[]) : []}
        onChange={(next) => onChange(next)}
      />
    )
  }

  if (type === "list") {
    return (
      <ObjectListEditor
        items={Array.isArray(value) ? (value as Array<Record<string, string>>) : []}
        itemFields={itemFields}
        onChange={(next) => onChange(next)}
        onPickImage={onPickImage}
      />
    )
  }

  if (type === "asset") {
    const url = String(value ?? "")
    return (
      <div className="flex items-center gap-2">
        <Input
          type="url"
          value={url}
          onChange={(e) => onChange(e.target.value)}
          className="h-9"
        />
        {onPickAsset && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Pilih aset dari pustaka"
            onClick={onPickAsset}
          >
            <ImagePlus className="h-4 w-4" />
          </Button>
        )}
        {url && (
          <img
            src={url}
            alt=""
            className="h-9 w-9 rounded-md border border-border object-contain"
          />
        )}
      </div>
    )
  }

  return (
    <Input
      type={type === "url" ? "url" : "text"}
      value={String(value ?? "")}
      onChange={(e) => onChange(e.target.value)}
      className="h-9"
    />
  )
}
