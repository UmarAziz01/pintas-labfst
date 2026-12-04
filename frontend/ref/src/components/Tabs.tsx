import {
  createContext,
  useContext,
  useId,
  useState,
  type ReactNode,
} from "react"
import { cn } from "@/lib/utils"

// ============================================================
// Context
// ============================================================

type TabsVariant = "underline" | "pill" | "segmented"

interface TabsContextValue {
  value: string
  setValue: (value: string) => void
  idBase: string
  variant: TabsVariant
}

const TabsContext = createContext<TabsContextValue | null>(null)

function useTabsContext() {
  const ctx = useContext(TabsContext)
  if (!ctx) throw new Error("Tabs.* components must be used within <Tabs>")
  return ctx
}

// ============================================================
// Root
// ============================================================

interface TabsProps {
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
  variant?: TabsVariant
  children: ReactNode
  className?: string
}

export function Tabs({
  defaultValue,
  value: controlledValue,
  onValueChange,
  variant = "underline",
  children,
  className,
}: TabsProps) {
  const idBase = useId()
  const [internalValue, setInternalValue] = useState(defaultValue ?? "")
  const isControlled = controlledValue !== undefined
  const value = isControlled ? controlledValue : internalValue

  const setValue = (v: string) => {
    if (!isControlled) setInternalValue(v)
    onValueChange?.(v)
  }

  return (
    <TabsContext.Provider value={{ value, setValue, idBase, variant }}>
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  )
}

// ============================================================
// List
// ============================================================

interface TabsListProps {
  children: ReactNode
  className?: string
}

export function TabsList({ children, className }: TabsListProps) {
  const { variant } = useTabsContext()

  return (
    <div
      role="tablist"
      className={cn(
        "flex items-center",
        variant === "underline" &&
          "gap-1 border-b border-zinc-200 dark:border-zinc-800",
        variant === "pill" && "gap-1",
        variant === "segmented" &&
          "gap-0.5 p-1 bg-zinc-100 dark:bg-zinc-900/60 rounded-lg w-fit",
        className
      )}
    >
      {children}
    </div>
  )
}

// ============================================================
// Trigger
// ============================================================

interface TabsTriggerProps {
  value: string
  children: ReactNode
  disabled?: boolean
  className?: string
  icon?: ReactNode
}

export function TabsTrigger({
  value,
  children,
  disabled,
  className,
  icon,
}: TabsTriggerProps) {
  const { value: activeValue, setValue, idBase, variant } = useTabsContext()
  const isActive = activeValue === value

  return (
    <button
      type="button"
      role="tab"
      id={`${idBase}-tab-${value}`}
      aria-selected={isActive}
      aria-controls={`${idBase}-panel-${value}`}
      disabled={disabled}
      onClick={() => !disabled && setValue(value)}
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap",
        variant === "underline" &&
          "border-b-2 -mb-px " +
            (isActive
              ? "border-primary text-primary"
              : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"),
        variant === "pill" &&
          "rounded-full " +
            (isActive
              ? "bg-primary text-primary-foreground"
              : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"),
        variant === "segmented" &&
          "rounded-md px-3 py-1.5 " +
            (isActive
              ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm"
              : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"),
        className
      )}
    >
      {icon}
      {children}
    </button>
  )
}

// ============================================================
// Content
// ============================================================

interface TabsContentProps {
  value: string
  children: ReactNode
  className?: string
}

export function TabsContent({ value, children, className }: TabsContentProps) {
  const { value: activeValue, idBase } = useTabsContext()
  if (activeValue !== value) return null

  return (
    <div
      role="tabpanel"
      id={`${idBase}-panel-${value}`}
      aria-labelledby={`${idBase}-tab-${value}`}
      className={cn("mt-4", className)}
    >
      {children}
    </div>
  )
}
