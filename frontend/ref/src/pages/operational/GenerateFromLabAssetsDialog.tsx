import { useMemo, useState } from "react"
import { Link2, CheckCircle2, AlertTriangle, XCircle } from "lucide-react"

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
  useEligibleLabAssetsForPC,
  useCreatePCFromLabAssets,
  useLaboratories,
} from "@/api/hooks"
import type {
  CreatePCFromLabAssetsResult,
  EligibleLabAssetForPC,
  Laboratory,
} from "@/api/endpoints/api.service"

interface GenerateFromLabAssetsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (result: CreatePCFromLabAssetsResult) => void
}

const REASON_LABEL: Record<string, string> = {
  not_found: "lab asset tidak ditemukan",
  already_has_pc: "sudah punya PC",
  not_pc: "is_pc=false",
  lab_rollback: "gagal (rollback group lab)",
  capacity_exceeded: "kapasitas lab penuh",
}

export function GenerateFromLabAssetsDialog({
  open,
  onOpenChange,
  onSuccess,
}: GenerateFromLabAssetsDialogProps) {
  const [labID, setLabID] = useState("")
  const [filter, setFilter] = useState("")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [result, setResult] = useState<CreatePCFromLabAssetsResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const labsQ = useLaboratories({ page: 1, page_size: 200 })
  const labs = useMemo<Laboratory[]>(
    () => (labsQ.data?.data ?? []) as Laboratory[],
    [labsQ.data],
  )

  const eligibleQ = useEligibleLabAssetsForPC(labID || undefined)
  const eligible = useMemo<EligibleLabAssetForPC[]>(
    () => (eligibleQ.data ?? []) as EligibleLabAssetForPC[],
    [eligibleQ.data],
  )

  const mut = useCreatePCFromLabAssets()

  const filtered = useMemo(() => {
    if (!filter.trim()) return eligible
    const q = filter.toLowerCase()
    return eligible.filter(
      (a) =>
        a.asset_code?.toLowerCase().includes(q) ||
        a.name?.toLowerCase().includes(q),
    )
  }, [eligible, filter])

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    if (selected.size === filtered.length) setSelected(new Set())
    else setSelected(new Set(filtered.map((a) => a.id)))
  }

  const submit = async () => {
    setError(null)
    setResult(null)
    if (selected.size === 0) {
      setError("Pilih minimal 1 lab asset")
      return
    }
    if (selected.size > 50) {
      setError("Maksimal 50 lab asset per request")
      return
    }
    try {
      const res = await mut.mutateAsync({ lab_asset_ids: [...selected] })
      setResult(res)
      setSelected(new Set())
      onSuccess?.(res)
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Gagal generate PC"
      setError(reason)
    }
  }

  const closeAll = () => {
    setError(null)
    setResult(null)
    setSelected(new Set())
    setFilter("")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4" />
            Generate PC dari Lab Asset
          </DialogTitle>
          <DialogDescription>
            Pilih lab_asset yang sudah ditandai is_pc=true dan belum punya PC.
            Backend akan generate hostname otomatis dari template lab, link ke
            lab_asset, dan per-lab atomic (kalau 1 lab rollback, lab lain tetap).
          </DialogDescription>
        </DialogHeader>

        {!result ? (
          <div className="space-y-3 flex-1 overflow-hidden flex flex-col">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Filter Lab</Label>
                <select
                  className="mt-1 w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                  value={labID}
                  onChange={(e) => {
                    setLabID(e.target.value)
                    setSelected(new Set())
                  }}
                >
                  <option value="">Semua Lab</option>
                  {labs.map((l) => (
                    <option key={l.id} value={l.id}>
                      [{l.code}] {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Cari</Label>
                <Input
                  className="mt-1"
                  placeholder="asset_code / nama"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>
                {eligibleQ.isLoading
                  ? "Memuat…"
                  : `${eligible.length} eligible${filter ? ` / ${filtered.length} setelah filter` : ""}`}
              </span>
              {filtered.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-primary hover:underline"
                >
                  {selected.size === filtered.length
                    ? "Hapus semua pilihan"
                    : "Pilih semua tampil"}
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto rounded-md border border-zinc-200 dark:border-zinc-800">
              {filtered.length === 0 ? (
                <p className="p-4 text-center text-xs text-zinc-500">
                  {eligibleQ.isLoading
                    ? "Memuat…"
                    : "Tidak ada lab asset eligible (is_pc=true & belum punya PC)."}
                </p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filtered.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center gap-2 p-2 hover:bg-zinc-50 dark:hover:bg-zinc-900/40"
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(a.id)}
                        onChange={() => toggle(a.id)}
                        className="h-4 w-4 rounded border-zinc-300 text-primary"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-mono font-semibold text-primary truncate">
                          {a.asset_code}
                        </p>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                          {a.name}
                        </p>
                      </div>
                      <span className="text-[10px] text-zinc-400 shrink-0">
                        {a.laboratory_name ?? a.laboratory_id.slice(0, 8)}
                      </span>
                    </li>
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
                <p className="text-xs text-emerald-700 dark:text-emerald-400">Created</p>
                <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                  {result.created.length}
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

            {result.created.length > 0 && (
              <section>
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Created ({result.created.length})
                </h4>
                <ul className="mt-1 max-h-32 overflow-y-auto text-[11px] font-mono space-y-0.5">
                  {result.created.map((c) => (
                    <li key={c.pc_id}>
                      <span className="text-zinc-500">{c.lab_asset_id.slice(0, 8)}</span>
                      {" → "}
                      <span className="text-primary">{c.hostname}</span>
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
                      <span className="font-mono text-zinc-500">{s.lab_asset_id.slice(0, 8)}</span>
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
                      <span className="font-mono text-zinc-500">{e.lab_asset_id.slice(0, 8)}</span>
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
              disabled={mut.isPending || selected.size === 0}
            >
              {mut.isPending
                ? "Generating…"
                : `Generate ${selected.size} PC`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}