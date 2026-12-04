import { useMemo, useState } from "react"
import { Link2, CheckCircle2, AlertTriangle, XCircle, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  useOrphanPCAssetsForLabAsset,
  useSearchLabAssets,
  useBulkLinkPCsToLabAssets,
} from "@/api/hooks"
import type {
  BulkLinkPCsResult,
  OrphanPCForLabAsset,
  SearchLabAsset,
} from "@/api/endpoints/api.service"

interface BulkLinkOrphanPCsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (result: BulkLinkPCsResult) => void
}

const REASON_LABEL: Record<string, string> = {
  pc_not_found: "PC tidak ditemukan",
  lab_not_found: "lab asset tidak ditemukan",
  lab_not_pc: "lab asset bukan is_pc",
  lab_mismatch: "lab PC ≠ lab asset",
  not_orphan: "PC sudah ter-link (race)",
}

interface PickerState {
  open: boolean
  query: string
}

export function BulkLinkOrphanPCsDialog({
  open,
  onOpenChange,
  onSuccess,
}: BulkLinkOrphanPCsDialogProps) {
  const [filter, setFilter] = useState("")
  // Map: pc_id → selected lab_asset_id
  const [links, setLinks] = useState<Map<string, string>>(new Map())
  // Picker state per PC: which row is showing the search dropdown
  const [picker, setPicker] = useState<Record<string, PickerState>>({})
  const [result, setResult] = useState<BulkLinkPCsResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const orphanQ = useOrphanPCAssetsForLabAsset(undefined)
  const orphans = useMemo<OrphanPCForLabAsset[]>(
    () => (orphanQ.data ?? []) as OrphanPCForLabAsset[],
    [orphanQ.data],
  )

  const mut = useBulkLinkPCsToLabAssets()

  const filtered = useMemo(() => {
    if (!filter.trim()) return orphans
    const q = filter.toLowerCase()
    return orphans.filter(
      (a) =>
        a.hostname?.toLowerCase().includes(q) ||
        a.alias_pc?.toLowerCase().includes(q) ||
        a.ip_address?.toLowerCase().includes(q),
    )
  }, [orphans, filter])

  const setLink = (pcID: string, laID: string) => {
    setLinks((prev) => {
      const next = new Map(prev)
      next.set(pcID, laID)
      return next
    })
  }

  const togglePicker = (pcID: string) => {
    setPicker((prev) => {
      const cur = prev[pcID] ?? { open: false, query: "" }
      return { ...prev, [pcID]: { open: !cur.open, query: cur.open ? "" : cur.query } }
    })
  }

  const setPickerQuery = (pcID: string, q: string) => {
    setPicker((prev) => ({
      ...prev,
      [pcID]: { open: true, query: q },
    }))
  }

  const submit = async () => {
    setError(null)
    setResult(null)
    if (links.size === 0) {
      setError("Pilih minimal 1 lab_asset target untuk minimal 1 PC")
      return
    }
    if (links.size > 50) {
      setError("Maksimal 50 link per request")
      return
    }
    try {
      const res = await mut.mutateAsync({
        links: [...links.entries()].map(([pc_id, lab_asset_id]) => ({
          pc_id,
          lab_asset_id,
        })),
      })
      setResult(res)
      setLinks(new Map())
      setPicker({})
      onSuccess?.(res)
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Gagal link PC ke lab asset"
      setError(reason)
    }
  }

  const closeAll = () => {
    setError(null)
    setResult(null)
    setLinks(new Map())
    setPicker({})
    setFilter("")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4" />
            Link PC ke Lab Asset
          </DialogTitle>
          <DialogDescription>
            Pilih PC yang belum punya lab_asset (asset_id kosong), lalu pilih
            lab_asset existing yang akan di-link (cari by code/nama). Backend
            hanya override <code>pc_asset.asset_id</code> — tidak membuat
            lab_asset baru. Per-link atomic; kalau 1 gagal, hanya link tsb yang
            ter-skip.
          </DialogDescription>
        </DialogHeader>

        {!result ? (
          <div className="space-y-3 flex-1 overflow-hidden flex flex-col">
            <div>
              <Label>Cari PC</Label>
              <Input
                className="mt-1"
                placeholder="hostname / alias / IP"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>
                {orphanQ.isLoading
                  ? "Memuat…"
                  : `${orphans.length} orphan${filter ? ` / ${filtered.length} setelah filter` : ""}`}
              </span>
              <span>
                {links.size > 0 && (
                  <span className="text-primary font-medium">
                    {links.size} link siap
                  </span>
                )}
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto rounded-md border border-zinc-200 dark:border-zinc-800">
              {filtered.length === 0 ? (
                <p className="p-4 text-center text-xs text-zinc-500">
                  {orphanQ.isLoading
                    ? "Memuat…"
                    : "Tidak ada PC orphan (semua PC sudah punya lab_asset atau belum ada PC)."}
                </p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filtered.map((a) => (
                    <PcpickerRow
                      key={a.id}
                      pc={a}
                      selectedLabAssetID={links.get(a.id) ?? null}
                      pickerState={picker[a.id] ?? { open: false, query: "" }}
                      onOpenPicker={() => togglePicker(a.id)}
                      onChangeQuery={(q) => setPickerQuery(a.id, q)}
                      onPick={(la) => {
                        setLink(a.id, la.id)
                        setPicker((prev) => ({
                          ...prev,
                          [a.id]: { open: false, query: "" },
                        }))
                      }}
                      onClear={() => {
                        setLinks((prev) => {
                          const next = new Map(prev)
                          next.delete(a.id)
                          return next
                        })
                      }}
                    />
                  ))}
                </ul>
              )}
            </div>

            {error && (
              <p className="text-xs text-destructive" role="alert">
                {error}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3 flex-1 overflow-y-auto">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 p-2">
                <p className="text-xs text-emerald-700 dark:text-emerald-400">Linked</p>
                <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                  {result.linked.length}
                </p>
              </div>
              <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 p-2">
                <p className="text-xs text-amber-700 dark:text-amber-400">Skipped</p>
                <p className="text-2xl font-bold text-amber-700 dark:text-amber-400">
                  {result.skipped.length}
                </p>
              </div>
              <div className="rounded-md bg-red-50 dark:bg-red-950/30 p-2">
                <p className="text-xs text-red-700 dark:text-red-400">Errors</p>
                <p className="text-2xl font-bold text-red-700 dark:text-red-400">
                  {result.errors.length}
                </p>
              </div>
            </div>

            {result.linked.length > 0 && (
              <section>
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Linked ({result.linked.length})
                </h4>
                <ul className="mt-1 max-h-32 overflow-y-auto text-[11px] font-mono space-y-0.5">
                  {result.linked.map((l, i) => (
                    <li key={i}>
                      <span className="text-zinc-500">{l.pc_id.slice(0, 8)}</span>
                      {" → "}
                      <span className="text-primary">{l.asset_code}</span>
                      {l.lab_name ? (
                        <span className="text-zinc-400"> ({l.lab_name})</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {result.skipped.length > 0 && (
              <section>
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Skipped ({result.skipped.length})
                </h4>
                <ul className="mt-1 max-h-32 overflow-y-auto text-[11px] space-y-0.5">
                  {result.skipped.map((s, i) => (
                    <li key={i}>
                      <span className="font-mono text-zinc-500">{s.pc_id.slice(0, 8)}</span>
                      {" — "}
                      <span className="text-amber-700 dark:text-amber-400">
                        {REASON_LABEL[s.reason] ?? s.reason}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {result.errors.length > 0 && (
              <section>
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
                  <XCircle className="h-3.5 w-3.5" />
                  Errors ({result.errors.length})
                </h4>
                <ul className="mt-1 max-h-32 overflow-y-auto text-[11px] space-y-0.5">
                  {result.errors.map((e, i) => (
                    <li key={i}>
                      <span className="font-mono text-zinc-500">{e.pc_id.slice(0, 8)}</span>
                      {" — "}
                      <span className="text-red-700 dark:text-red-400">{e.reason}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={closeAll}>
            {result ? "Tutup" : "Batal"}
          </Button>
          {!result && (
            <Button
              onClick={submit}
              disabled={mut.isPending || links.size === 0}
            >
              {mut.isPending
                ? "Linking…"
                : `Link ${links.size} PC`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface PcpickerRowProps {
  pc: OrphanPCForLabAsset
  selectedLabAssetID: string | null
  pickerState: PickerState
  onOpenPicker: () => void
  onChangeQuery: (q: string) => void
  onPick: (la: SearchLabAsset) => void
  onClear: () => void
}

function PcpickerRow({
  pc,
  selectedLabAssetID,
  pickerState,
  onOpenPicker,
  onChangeQuery,
  onPick,
  onClear,
}: PcpickerRowProps) {
  return (
    <li className="p-2 hover:bg-zinc-50 dark:hover:bg-zinc-900/40 space-y-1.5">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-mono font-semibold text-primary truncate">
            {pc.alias_pc ?? pc.hostname}
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
            {pc.hostname}
          </p>
        </div>
        <span className="text-[10px] text-zinc-400 shrink-0">
          {pc.laboratory_name ?? pc.laboratory_id.slice(0, 8)}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        {selectedLabAssetID ? (
          <SelectedLabAssetBadge
            pcID={pc.id}
            selectedLabAssetID={selectedLabAssetID}
            onClear={onClear}
            onOpenPicker={onOpenPicker}
          />
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={onOpenPicker}
            className="h-7 text-xs"
          >
            <Search className="h-3 w-3 mr-1" />
            Pilih lab_asset…
          </Button>
        )}
      </div>
      {pickerState.open && (
        <LabAssetPickerPanel
          query={pickerState.query}
          onChangeQuery={onChangeQuery}
          onPick={onPick}
        />
      )}
    </li>
  )
}

function SelectedLabAssetBadge({
  pcID,
  selectedLabAssetID,
  onClear,
  onOpenPicker,
}: {
  pcID: string
  selectedLabAssetID: string
  onClear: () => void
  onOpenPicker: () => void
}) {
  // Tampilkan asset_code + name dari cache search (kalau ada). Lookup manual
  // via short id kalau tidak — fallback saja, user bisa clear & pilih ulang.
  const searchQ = useSearchLabAssets("", undefined, true)
  const found = useMemo(
    () => (searchQ.data ?? []).find((la) => la.id === selectedLabAssetID) ?? null,
    [searchQ.data, selectedLabAssetID],
  )
  void pcID // pcID cuma untuk key React di parent; tidak dipakai di sini
  if (found) {
    return (
      <div className="flex items-center gap-1.5 flex-1 min-w-0">
        <span className="inline-flex items-center gap-1 px-2 h-7 rounded-md border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 text-[11px] font-mono truncate">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          <span className="truncate">{found.asset_code} — {found.name}</span>
        </span>
        <Button size="sm" variant="ghost" onClick={onOpenPicker} className="h-7 text-xs">
          Ganti
        </Button>
        <Button size="sm" variant="ghost" onClick={onClear} className="h-7 text-xs">
          Hapus
        </Button>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-1.5 flex-1 min-w-0">
      <span className="inline-flex items-center gap-1 px-2 h-7 rounded-md border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 text-[11px] font-mono truncate">
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        <span className="truncate">lab_asset: {selectedLabAssetID.slice(0, 8)}</span>
      </span>
      <Button size="sm" variant="ghost" onClick={onOpenPicker} className="h-7 text-xs">
        Ganti
      </Button>
      <Button size="sm" variant="ghost" onClick={onClear} className="h-7 text-xs">
        Hapus
      </Button>
    </div>
  )
}

function LabAssetPickerPanel({
  query,
  onChangeQuery,
  onPick,
}: {
  query: string
  onChangeQuery: (q: string) => void
  onPick: (la: SearchLabAsset) => void
}) {
  const searchQ = useSearchLabAssets(query, undefined, true)
  const items = useMemo<SearchLabAsset[]>(
    () => (searchQ.data ?? []) as SearchLabAsset[],
    [searchQ.data],
  )

  return (
    <div className="rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/40 p-2 space-y-2">
      <Input
        autoFocus
        className="h-7 text-xs"
        placeholder="Cari asset_code atau nama…"
        value={query}
        onChange={(e) => onChangeQuery(e.target.value)}
      />
      <div className="max-h-40 overflow-y-auto rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
        {searchQ.isLoading ? (
          <p className="p-2 text-center text-[11px] text-zinc-500">Memuat…</p>
        ) : items.length === 0 ? (
          <p className="p-2 text-center text-[11px] text-zinc-500">
            Tidak ada lab_asset (is_pc=true) yang cocok.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((la) => (
              <li
                key={la.id}
                className="flex items-center gap-2 p-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-900/40 cursor-pointer"
                onClick={() => onPick(la)}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-mono font-semibold text-primary truncate">
                    {la.asset_code}
                  </p>
                  <p className="text-[10px] text-zinc-600 dark:text-zinc-400 truncate">
                    {la.name}
                  </p>
                </div>
                <span className="text-[10px] text-zinc-400 shrink-0">
                  {la.laboratory_name ?? la.laboratory_id.slice(0, 8)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
