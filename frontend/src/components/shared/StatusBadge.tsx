import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

const STATUS_STYLES: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  cleared: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  completed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  healthy: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  submitted: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
  in_use: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
  taken: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
  draft: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  rejected: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
  revoked: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
  unhealthy: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
  suspended: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
}

interface StatusBadgeProps {
  status: string
  label?: string
  className?: string
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const key = status.toLowerCase()
  const style =
    STATUS_STYLES[key] ?? "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"

  return (
    <Badge
      variant="secondary"
      className={cn("font-medium capitalize border-0", style, className)}
    >
      {label ?? status.replace(/_/g, " ")}
    </Badge>
  )
}
