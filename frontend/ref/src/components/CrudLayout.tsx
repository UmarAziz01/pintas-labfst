import { type ReactNode } from "react"
import { cn } from "@/lib/utils"

interface CrudLayoutProps {
  /** The table / main content area — takes flex-1. */
  children: ReactNode
  /** The optional side editor panel (SplitEditor). */
  panel?: ReactNode
  className?: string
}

/**
 * Flex container for split-panel CRUD pages.
 * Table on the left (flex-1, min-w-0), editor panel on the right.
 *
 * Usage:
 * ```tsx
 * <CrudLayout
 *   panel={
 *     <SplitEditor
 *       open={isOpen}
 *       title={editingId ? "Edit X" : "Tambah X"}
 *       fields={[...]}
 *       onSave={handleSave}
 *       onClose={handleClose}
 *     />
 *   }
 * >
 *   <DataTable ... />
 * </CrudLayout>
 * ```
 */
export function CrudLayout({ children, panel, className }: CrudLayoutProps) {
  return (
    <div className={cn("flex w-full gap-4 items-start", className)}>
      {/* Main column — shrinks when panel takes space; horizontal scroll on
          the wrapper handles narrow viewports. */}
      <div className="flex-1 min-w-0 overflow-x-auto">{children}</div>
      {/* Side-panel editor — rendered inline, NOT as an overlay. */}
      {panel}
    </div>
  )
}
