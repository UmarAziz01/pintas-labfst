import { useMemo, useState } from "react"
import { ChevronRight, Folder, FolderOpen, Images } from "lucide-react"
import type { StorageFolder } from "@/features/storage/api/useStorage"

interface TreeNode extends StorageFolder {
  children: TreeNode[]
}

function buildTree(folders: StorageFolder[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>()
  folders.forEach((folder) => nodes.set(folder.id, { ...folder, children: [] }))

  const roots: TreeNode[] = []
  nodes.forEach((node) => {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  })

  const sortNodes = (list: TreeNode[]) => {
    list.sort((a, b) => a.name.localeCompare(b.name))
    list.forEach((node) => sortNodes(node.children))
  }
  sortNodes(roots)
  return roots
}

interface StorageFolderPanelProps {
  folders: StorageFolder[]
  selectedFolderId: string | null
  onSelect: (folderId: string | null) => void
  /** Ubah status sinkronisasi Drive satu folder. */
  onToggleDrive?: (folder: StorageFolder, enabled: boolean) => void
  /** Folder yang mewarisi status sinkron dari induknya (checkbox terkunci). */
  inheritedDriveIds?: Set<string>
  canManage?: boolean
}

/**
 * Panel kiri penyimpanan: pohon folder dengan penanda sinkronisasi Drive.
 *
 * Folder anak mewarisi status sinkron dari induknya, jadi checkbox-nya
 * terkunci (tercentang tapi tidak bisa diubah sendiri).
 */
export function StorageFolderPanel({
  folders,
  selectedFolderId,
  onSelect,
  onToggleDrive,
  inheritedDriveIds,
  canManage,
}: StorageFolderPanelProps) {
  const tree = useMemo(() => buildTree(folders), [folders])
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const renderNode = (node: TreeNode, depth: number) => {
    const open = expanded.has(node.id)
    const inherited = inheritedDriveIds?.has(node.id) ?? false
    const driveOn = node.sync_to_drive || inherited
    const active = selectedFolderId === node.id

    return (
      <div key={node.id}>
        <div
          className={`group flex items-center gap-1 rounded-md py-1.5 pr-2 text-sm ${
            active ? "bg-accent font-medium" : "hover:bg-muted/60"
          }`}
          style={{ paddingLeft: 6 + depth * 14 }}
        >
          {node.children.length > 0 ? (
            <button
              type="button"
              aria-label={open ? "Tutup folder" : "Buka folder"}
              onClick={() => toggleExpand(node.id)}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted"
            >
              <ChevronRight
                className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`}
              />
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}

          <button
            type="button"
            onClick={() => onSelect(node.id)}
            className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-left"
          >
            {node.is_web_asset ? (
              <Images className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            ) : open ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate">{node.name}</span>
          </button>

          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
            {node.object_count}
          </span>

          {onToggleDrive && (
            <input
              type="checkbox"
              aria-label={`Sinkronkan ${node.name} ke Google Drive`}
              checked={driveOn}
              disabled={inherited || !canManage}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onToggleDrive(node, e.target.checked)}
              className="h-4 w-4 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
            />
          )}
        </div>

        {open && node.children.map((child) => renderNode(child, depth + 1))}
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto p-2">
      {tree.length === 0 ? (
        <p className="px-2 py-6 text-center text-xs text-muted-foreground">
          Belum ada folder.
        </p>
      ) : (
        tree.map((node) => renderNode(node, 0))
      )}
    </div>
  )
}
