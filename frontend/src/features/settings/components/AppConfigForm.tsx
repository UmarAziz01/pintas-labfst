import { useMemo, useState } from "react"
import { RotateCcw, Save } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { StorageAssetPicker } from "@/features/storage/components/StorageAssetPicker"
import { AppConfigControl } from "@/features/settings/components/AppConfigControl"
import type {
  AppConfigCatalog,
  AppConfigScopeMode,
  AppConfigValue,
} from "@/features/settings/api/useAppConfig"

interface PickerTarget {
  key: string
  /** null untuk setting biasa (bukan item dalam daftar). */
  index: number | null
  fieldKey: string | null
}

export interface AppConfigFormProps {
  scope: AppConfigScopeMode
  catalog: AppConfigCatalog
  entries: AppConfigValue[]
  isSaving: boolean
  onSubmit: (payload: {
    values: Record<string, unknown>
    reset: string[]
  }) => Promise<void>
  feedback: { type: "ok" | "err"; text: string } | null
}

function formatPreview(value: unknown, type: string): string {
  if (value === null || value === undefined || value === "") return "—"
  if (type === "list" && Array.isArray(value)) return `${value.length} item`
  if (type === "string_list" && Array.isArray(value)) return `${value.length} baris`
  if (typeof value === "boolean") return value ? "aktif" : "nonaktif"
  return String(value)
}

/**
 * Form konfigurasi aplikasi.
 *
 * State draft dipegang di komponen ini (bukan di halaman induk) supaya
 * perpindahan scope cukup me-remount lewat `key` — tanpa menyalin state
 * server secara manual lewat effect.
 */
export function AppConfigForm({
  scope,
  catalog,
  entries,
  isSaving,
  onSubmit,
  feedback,
}: AppConfigFormProps) {
  const catalogMap = useMemo(() => {
    const map = new Map<string, AppConfigCatalog["settings"][number]>()
    for (const setting of catalog.settings) map.set(setting.key, setting)
    return map
  }, [catalog])

  const valueMap = useMemo(() => {
    const map = new Map<string, AppConfigValue>()
    for (const entry of entries) map.set(entry.key, entry)
    return map
  }, [entries])

  const [draft, setDraft] = useState<Record<string, unknown>>(() => {
    const initial: Record<string, unknown> = {}
    for (const entry of entries) {
      initial[entry.key] = entry.secret ? "" : entry.value
    }
    return initial
  })
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [resetKeys, setResetKeys] = useState<string[]>([])
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null)

  const visibleGroups = useMemo(
    () => catalog.groups.filter((group) => group.settings.some((key) => catalogMap.has(key))),
    [catalog.groups, catalogMap],
  )
  const [activeGroup, setActiveGroup] = useState(() => visibleGroups[0]?.id ?? "")
  const currentGroup =
    visibleGroups.find((group) => group.id === activeGroup) ?? visibleGroups[0]

  const isDirty = Object.values(touched).some(Boolean) || resetKeys.length > 0

  const handleChange = (key: string, next: unknown) => {
    setDraft((prev) => ({ ...prev, [key]: next }))
    setTouched((prev) => ({ ...prev, [key]: true }))
    setResetKeys((prev) => prev.filter((k) => k !== key))
  }

  const handleReset = (key: string) => {
    setTouched((prev) => ({ ...prev, [key]: false }))
    setResetKeys((prev) => (prev.includes(key) ? prev : [...prev, key]))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const values: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(draft)) {
      if (!touched[key]) continue
      const spec = catalogMap.get(key)
      if (spec?.secret && (value === "" || value === null || value === undefined)) continue
      values[key] = value
    }
    await onSubmit({ values, reset: resetKeys })
  }

  const applyPickedImage = (url: string) => {
    if (!pickerTarget) return
    if (pickerTarget.index === null) {
      handleChange(pickerTarget.key, url)
      return
    }
    const list = (draft[pickerTarget.key] ?? []) as Array<Record<string, string>>
    const copy = list.map((item) => ({ ...item }))
    const target = copy[pickerTarget.index]
    if (target) {
      copy[pickerTarget.index] = { ...target, [pickerTarget.fieldKey!]: url }
      handleChange(pickerTarget.key, copy)
    }
  }

  return (
    <>
      <div className="flex flex-wrap gap-2 border-b border-border/60 pb-2">
        {visibleGroups.map((group) => (
          <button
            key={group.id}
            type="button"
            onClick={() => setActiveGroup(group.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              currentGroup?.id === group.id
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {group.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        {currentGroup?.settings.map((key) => {
          const spec = catalogMap.get(key)
          const entry = valueMap.get(key)
          if (!spec || !entry) return null

          const locked = scope === "tenant" && !spec.tenant_overridable
          const currentValue = draft[key] ?? ""

          return (
            <Card key={key}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm">{spec.label}</CardTitle>
                    {spec.description && <CardDescription>{spec.description}</CardDescription>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {entry.is_overridden && <Badge variant="secondary">Override</Badge>}
                    <Badge variant="outline">
                      {spec.live ? "Berlaku langsung" : "Perlu restart"}
                    </Badge>
                    {locked && <Badge variant="outline">Khusus platform</Badge>}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor={`cfg-${key}`} className="text-xs">
                    {spec.label}
                  </Label>
                  {locked ? (
                    <Input
                      id={`cfg-${key}`}
                      value={String(entry.value ?? "")}
                      readOnly
                      disabled
                      className="h-9"
                    />
                  ) : (
                    <AppConfigControl
                      type={spec.type}
                      value={currentValue}
                      options={spec.options}
                      itemFields={spec.item_fields}
                      isSet={entry.is_set}
                      onChange={(next) => handleChange(key, next)}
                      onPickImage={(index, fieldKey) =>
                        setPickerTarget({ key, index, fieldKey })
                      }
                      onPickAsset={() => setPickerTarget({ key, index: null, fieldKey: null })}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {scope === "tenant" ? "Default platform" : "Default"}:{" "}
                    {formatPreview(entry.default, spec.type)}
                  </span>
                  {entry.is_overridden && !locked && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => handleReset(key)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Kembalikan ke default
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}

        {feedback && (
          <div
            className={`rounded-md border px-3 py-2 text-xs ${
              feedback.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300"
                : "border-red-200 bg-red-50 text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="flex items-center gap-2">
          <Button type="submit" disabled={isSaving || !isDirty}>
            <Save className="h-4 w-4" />
            {isSaving ? "Menyimpan..." : "Simpan Pengaturan"}
          </Button>
          <StatusBadge
            status={isDirty ? "draft" : "active"}
            label={isDirty ? "Belum disimpan" : "Tersimpan"}
          />
        </div>
      </form>

      <StorageAssetPicker
        open={pickerTarget !== null}
        title="Pilih Gambar"
        description="Pilih aset gambar yang sudah dipublikasikan untuk dipakai di daftar ini."
        onOpenChange={(open) => {
          if (!open) setPickerTarget(null)
        }}
        onSelect={(asset) => {
          if (asset.url) applyPickedImage(asset.url)
          setPickerTarget(null)
        }}
      />
    </>
  )
}
