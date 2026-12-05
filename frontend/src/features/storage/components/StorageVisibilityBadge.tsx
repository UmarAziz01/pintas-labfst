import { Globe, Link2, Lock } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { StorageVisibility } from "@/features/storage/api/useStorage"
import { VISIBILITY_LABEL } from "@/features/storage/utils/format"

const ICONS: Record<StorageVisibility, typeof Lock> = {
  private: Lock,
  restricted: Link2,
  public: Globe,
}

const VARIANTS: Record<StorageVisibility, "secondary" | "outline" | "default"> = {
  private: "secondary",
  restricted: "outline",
  public: "default",
}

export function StorageVisibilityBadge({
  visibility,
  className,
}: {
  visibility: StorageVisibility
  className?: string
}) {
  const Icon = ICONS[visibility] ?? Lock
  return (
    <Badge variant={VARIANTS[visibility] ?? "secondary"} className={className}>
      <Icon className="h-3 w-3" />
      {VISIBILITY_LABEL[visibility] ?? visibility}
    </Badge>
  )
}
