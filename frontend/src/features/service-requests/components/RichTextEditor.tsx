import { useEffect, useRef } from "react"
import { Bold, Italic, List, Underline } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "cn"
import { sanitizeRichText } from "@/features/service-requests/utils/richText"

interface RichTextEditorProps {
  /** Isi dalam bentuk HTML sederhana. */
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  "aria-label"?: string
}

type Command = "bold" | "italic" | "underline" | "insertUnorderedList"

/**
 * Editor teks berformat sederhana — tebal, miring, garis bawah, dan daftar.
 *
 * Dipakai untuk kalimat pertanyaan dan deskripsi supaya admin bisa
 * memberi penekanan pada bagian tertentu, seperti Google Forms.
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  className,
  "aria-label": ariaLabel,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  const focusedRef = useRef(false)

  // Selalu pakai tag HTML, bukan style inline, agar hasil simpanan bisa
  // dibersihkan server dengan daftar tag yang sama.
  useEffect(() => {
    try {
      document.execCommand("styleWithCSS", false, "false")
    } catch {
      // Browser tanpa dukungan execCommand — format tombol diabaikan.
    }
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    // Jangan menimpa isi selagi pengguna mengetik.
    if (focusedRef.current) return
    if (editor.innerHTML !== value) editor.innerHTML = value
  }, [value])

  const run = (command: Command) => {
    editorRef.current?.focus()
    try {
      document.execCommand(command, false)
    } catch {
      // Diabaikan — beberapa browser memblokir perintah legacy.
    }
    const html = editorRef.current?.innerHTML ?? ""
    onChange(sanitizeRichText(html))
  }

  const tools: { command: Command; icon: typeof Bold; label: string }[] = [
    { command: "bold", icon: Bold, label: "Tebal" },
    { command: "italic", icon: Italic, label: "Miring" },
    { command: "underline", icon: Underline, label: "Garis bawah" },
    { command: "insertUnorderedList", icon: List, label: "Daftar" },
  ]

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-input bg-background shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
        className,
      )}
    >
      <div className="flex items-center gap-1 border-b bg-muted/40 px-1.5 py-1">
        {tools.map((tool) => (
          <Button
            key={tool.command}
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            title={tool.label}
            aria-label={tool.label}
            onMouseDown={(event) => {
              // Cegah editor kehilangan fokus/seleksi sebelum perintah dijalankan.
              event.preventDefault()
              run(tool.command)
            }}
          >
            <tool.icon className="h-4 w-4" />
          </Button>
        ))}
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder}
        onInput={(event) =>
          onChange(sanitizeRichText((event.target as HTMLDivElement).innerHTML))
        }
        onBlur={() => {
          focusedRef.current = false
          const html = editorRef.current?.innerHTML ?? ""
          onChange(sanitizeRichText(html))
        }}
        onFocus={() => {
          focusedRef.current = true
        }}
        className={cn(
          "min-h-16 px-2.5 py-2 text-sm leading-relaxed outline-none",
          "empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
        )}
      />
    </div>
  )
}
