import { useEffect, useRef, useState, type ReactNode } from "react"
import { ChevronDown } from "lucide-react"

interface HeaderMenuDropdownProps {
  label: string
  children: ReactNode
}

export function HeaderMenuDropdown({ label, children }: HeaderMenuDropdownProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDocClick)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onDocClick)
      window.removeEventListener("keydown", onKeyDown)
      if (closeTimer.current) clearTimeout(closeTimer.current)
    }
  }, [])

  const handleEnter = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    setOpen(true)
  }

  const handleLeave = () => {
    closeTimer.current = setTimeout(() => setOpen(false), 120)
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 py-2 text-xs font-medium hover:text-primary transition-colors"
      >
        <span>{label}</span>
        <ChevronDown className={`h-3 w-3 opacity-60 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="absolute left-0 top-full mt-1 min-w-[260px] rounded-xl border bg-popover text-popover-foreground shadow-xl p-2 z-50"
        >
          {children}
        </div>
      )}
    </div>
  )
}
