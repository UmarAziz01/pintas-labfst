import { Loader2, Users } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import {
  useItemBorrowers,
  type AssetBorrower,
  type AssetItem,
} from "@/features/inventory/api/useAssets"
import { CONDITION_LABEL, LIFECYCLE_LABEL } from "@/features/inventory/api/useAssets"

interface ItemBorrowersDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: AssetItem | null
}

function formatDate(value: string | null): string {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

/** Daftar peminjam aktif untuk satu barang. */
export function ItemBorrowersDialog({ open, onOpenChange, item }: ItemBorrowersDialogProps) {
  const borrowersQ = useItemBorrowers(open && item ? item.id : null)
  const borrowers: AssetBorrower[] = borrowersQ.data ?? []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            Peminjam Aktif — {item?.name ?? "—"}
          </DialogTitle>
          <DialogDescription>
            Unit yang sedang dipinjam dan belum dikembalikan.
          </DialogDescription>
        </DialogHeader>

        {borrowersQ.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat peminjam...
          </div>
        ) : borrowers.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Tidak ada unit yang sedang dipinjam untuk barang ini.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="bg-muted/50">
                <tr className="text-left">
                  <th className="px-3 py-2 font-medium">Kode Aset</th>
                  <th className="px-3 py-2 font-medium">No. Seri</th>
                  <th className="px-3 py-2 font-medium">Lokasi</th>
                  <th className="px-3 py-2 font-medium">Kondisi</th>
                  <th className="px-3 py-2 font-medium">Dipinjam Mulai</th>
                </tr>
              </thead>
              <tbody>
                {borrowers.map((unit) => (
                  <tr key={unit.id} className="border-t">
                    <td className="px-3 py-2 font-mono">
                      {unit.asset_code ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {unit.serial_number ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {unit.location_name ?? "—"}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="outline">
                          {LIFECYCLE_LABEL[unit.lifecycle_status] ?? unit.lifecycle_status}
                        </Badge>
                        <Badge variant="secondary">
                          {CONDITION_LABEL[unit.condition_status] ?? unit.condition_status}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {formatDate(unit.loaned_at ?? unit.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
