import { useMemo, useState } from "react"
import {
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Images,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
    if (parent) {
      parent.children.push(node)
    } else {
      roots.push(node)
    }
  })

  const sortNodes = (list: TreeNode[]) => {
    list.sort((a, b) => a.name.localeCompare(b.name))
    list.forEach((node) => sortNodes(node.children))
  }
  sortNodes(roots)
  return roots
}

interface StorageFolderTreeProps {
  folders: StorageFolder[]
  selectedFolderId: string | null
  onSelect: (folderId: string | null) => void
  onCreateChild?: (parent: StorageFolder) => void
  onRename?: (folder: StorageFolder) => void
  onDelete?: (folder: StorageFolder) => void
  onMoveFolder?: (sourceFolderId: string, targetParentId: string | null) => void
  onMoveObject?: (objectId: string, targetFolderId: string) => void
  canManage?: boolean
}

export function StorageFolderTree({
  folders,
  selectedFolderId,
  onSelect,
  onCreateChild,
  onRename,
  onDelete,
  onMoveFolder,
  onMoveObject,
  canManage = false,
}: StorageFolderTreeProps) {
  const tree = useMemo(() => buildTree(folders), [folders])
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [dragOverId, setDragOverId] = useState<string | "ROOT" | null>(null)

  const toggle = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))

  const handleDropOnTarget = (e: React.DragEvent, targetFolderId: string | null) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOverId(null)
    if (!canManage) return

    const draggedFolderId = e.dataTransfer.getData("application/x-storage-folder")
    if (draggedFolderId && draggedFolderId !== targetFolderId && onMoveFolder) {
      onMoveFolder(draggedFolderId, targetFolderId)
      if (targetFolderId) {
        setExpanded((prev) => ({ ...prev, [targetFolderId]: true }))
      }
      return
    }

    const draggedObjectId = e.dataTransfer.getData("application/x-storage-object")
    if (draggedObjectId && targetFolderId && onMoveObject) {
      onMoveObject(draggedObjectId, targetFolderId)
    }
  }

  const renderNode = (node: TreeNode, depth: number) => {
    const hasChildren = node.children.length > 0
    const isOpen = expanded[node.id] ?? false
    const isSelected = selectedFolderId === node.id
    const isDragOver = dragOverId === node.id
    const Icon = node.is_web_asset ? Images : isOpen ? FolderOpen : Folder

    return (
      <li key={node.id}>
        <div
          draggable={canManage && !node.is_system}
          onDragStart={(e) => {
            e.stopPropagation()
            e.dataTransfer.setData("application/x-storage-folder", node.id)
            e.dataTransfer.effectAllowed = "move"
          }}
          onDragOver={(e) => {
            if (!canManage) return
            e.preventDefault()
            e.dataTransfer.dropEffect = "move"
            if (dragOverId !== node.id) setDragOverId(node.id)
          }}
          onDragLeave={() => {
            if (dragOverId === node.id) setDragOverId(null)
          }}
          onDrop={(e) => handleDropOnTarget(e, node.id)}
          className={`group flex items-center gap-1 rounded-md pr-1 text-sm transition-colors ${
            isDragOver
              ? "bg-primary/20 ring-1 ring-primary"
              : isSelected
                ? "bg-primary/10 text-primary"
                : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          }`}
          style={{ paddingLeft: `${depth * 12 + 4}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              aria-label={isOpen ? "Tutup sub-folder" : "Buka sub-folder"}
              onClick={() => toggle(node.id)}
              className="shrink-0 rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <ChevronRight
                className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-90" : ""}`}
              />
            </button>
          ) : (
            <span className="w-4 shrink-0" />
          )}

          <button
            type="button"
            onClick={() => onSelect(node.id)}
            className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left"
          >
            <Icon className="h-4 w-4 shrink-0 opacity-70" />
            <span className="truncate">{node.name}</span>
            {node.object_count > 0 && (
              <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">
                {node.object_count}
              </span>
            )}
          </button>

          {canManage && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                {onCreateChild && (
                  <DropdownMenuItem onSelect={() => onCreateChild(node)}>
                    <FolderPlus className="h-4 w-4" />
                    Sub-folder
                  </DropdownMenuItem>
                )}
                {!node.is_system && onRename && (
                  <DropdownMenuItem onSelect={() => onRename(node)}>
                    <Pencil className="h-4 w-4" />
                    Ubah nama
                  </DropdownMenuItem>
                )}
                {!node.is_system && onDelete && (
                  <DropdownMenuItem
                    className="text-destructive"
                    onSelect={() => onDelete(node)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Hapus folder
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {hasChildren && (
          <Collapsible open={isOpen} onOpenChange={() => toggle(node.id)}>
            <CollapsibleContent>
              <ul className="space-y-0.5">
                {node.children.map((c) => renderNode(c, depth + 1))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        )}
      </li>
    )
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => onSelect(null)}
        onDragOver={(e) => {
          if (!canManage) return
          e.preventDefault()
          setDragOverId("ROOT")
        }}
        onDragLeave={() => {
          if (dragOverId === "ROOT") setDragOverId(null)
        }}
        onDrop={(e) => handleDropOnTarget(e, null)}
        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors ${
          dragOverId === "ROOT"
            ? "bg-primary/20 ring-1 ring-primary"
            : selectedFolderId === null
              ? "bg-primary/10 text-primary"
              : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
        }`}
      >
        <FolderOpen className="h-4 w-4 shrink-0 opacity-70" />
        Semua berkas
      </button>
      <ul className="space-y-0.5">{tree.map((node) => renderNode(node, 0))}</ul>
    </div>
  )
}