import { Moon, Sun } from "lucide-react"
import { useTheme } from "@/components/theme-provider"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function ModeToggle({ isCollapsed = false }: { isCollapsed?: boolean }) {
  const { setTheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={`w-full h-9 flex items-center rounded-md text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50 transition-colors ${
          isCollapsed ? "justify-center px-0" : "justify-start px-2.5 gap-2.5"
        }`}
        title="Ganti Tema"
      >
        <div className="relative h-4 w-4 shrink-0 flex items-center justify-center">
          <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        </div>
        {!isCollapsed && <span className="truncate">Tema</span>}
      </DropdownMenuTrigger>

      <DropdownMenuContent side={isCollapsed ? "right" : "top"} align="start" className="w-36 mb-1">
        <DropdownMenuItem onClick={() => setTheme("light")} className="cursor-pointer text-xs">
          Terang (Light)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")} className="cursor-pointer text-xs">
          Gelap (Dark)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")} className="cursor-pointer text-xs">
          Sistem (Auto)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}