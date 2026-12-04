// ============================================================
// LetterDetailPage — view a single dynamic letter with its
// rendered HTML and metadata. Route: /letters/:id
// ============================================================
import { useMemo, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import {
  ArrowLeft,
  ScrollText,
  Download,
  Eye,
  EyeOff,
  AlertTriangle,
} from "lucide-react"

import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Spinner } from "@/components/Spinner"

import { useLetter } from "@/api/hooks"
import type { DynamicLetter } from "@/api/endpoints/dynamicForms"

function formatUnix(ts: number | null | undefined): string {
  if (!ts) return "—"
  return new Date(ts * 1000).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

const STATUS_META: Record<string, { label: string; className: string }> = {
  PENDING: {
    label: "Pending",
    className: "border-zinc-300 text-zinc-500",
  },
  GENERATED: {
    label: "Generated",
    className: "border-blue-300 text-blue-600",
  },
  SENT: {
    label: "Sent",
    className: "bg-green-600 text-white border-transparent",
  },
  FAILED: {
    label: "Failed",
    className: "border-red-300 text-red-600",
  },
}

export default function LetterDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const letterQ = useLetter(id)
  const letter: DynamicLetter | undefined = letterQ.data

  const [showSource, setShowSource] = useState(false)

  // Light sanitization for safety. We strip <script> and on* attributes
  // before injecting via dangerouslySetInnerHTML.
  const cleanHtml = useMemo(() => {
    if (!letter?.rendered_html) return ""
    let html = letter.rendered_html
    html = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    html = html.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    return html
  }, [letter?.rendered_html])

  if (letterQ.isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="md" />
      </div>
    )
  }

  if (!letterQ.isLoading && !letter) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          breadcrumbs={[
            { label: "One Gate", href: "/dashboard" },
            { label: "Letters", href: "/letters" },
            { label: id ?? "" },
          ]}
          title="Surat tidak ditemukan"
        />
        <Card className="p-10 text-center">
          <AlertTriangle className="h-10 w-10 mx-auto text-amber-500 mb-2" />
          <p className="text-sm text-zinc-500">
            Surat <code className="font-mono">{id}</code> tidak ditemukan atau
            Anda tidak memiliki akses.
          </p>
        </Card>
      </div>
    )
  }

  if (!letter) return null

  const meta = STATUS_META[letter.status] ?? STATUS_META.PENDING

  const handleDownloadHtml = () => {
    const blob = new Blob([letter.rendered_html], {
      type: "text/html;charset=utf-8",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${letter.document_number || letter.id}.html`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Letters", href: "/letters" },
          { label: letter.document_number },
        ]}
        title={`Surat ${letter.document_number}`}
        description={
          letter.recipient_name
            ? `Untuk: ${letter.recipient_name}`
            : "Surat hasil generate otomatis"
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/letters")}
            >
              <ArrowLeft className="h-3.5 w-3.5 mr-1" />
              Kembali
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowSource(!showSource)}
            >
              {showSource ? (
                <>
                  <EyeOff className="h-3.5 w-3.5 mr-1" />
                  Sembunyikan HTML
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5 mr-1" />
                  Lihat HTML
                </>
              )}
            </Button>
            <Button size="sm" onClick={handleDownloadHtml}>
              <Download className="h-3.5 w-3.5 mr-1" />
              Download
            </Button>
          </div>
        }
      />

      <Card className="p-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
              No. Dokumen
            </p>
            <p className="font-mono text-xs mt-1">{letter.document_number}</p>
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
              Status
            </p>
            <div className="mt-1">
              <Badge variant="outline" className={meta.className}>
                {meta.label}
              </Badge>
            </div>
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
              Generated
            </p>
            <p className="text-xs mt-1">{formatUnix(letter.generated_at)}</p>
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
              Sent
            </p>
            <p className="text-xs mt-1">{formatUnix(letter.sent_at)}</p>
          </div>
        </div>
        {letter.recipient_email && (
          <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-4 text-xs">
            <span className="text-zinc-500">Penerima:</span>
            <span className="font-medium">
              {letter.recipient_name ?? letter.recipient_email}
            </span>
            <span className="text-zinc-400">({letter.recipient_email})</span>
          </div>
        )}
      </Card>

      {showSource ? (
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2 flex items-center gap-2">
              <ScrollText className="h-4 w-4" />
              HTML Source
            </p>
            <pre className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
              {letter.rendered_html}
            </pre>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2 flex items-center gap-2">
              <ScrollText className="h-4 w-4" />
              Rendered Letter
            </p>
            <div
              className="prose prose-sm dark:prose-invert max-w-none rounded-md border border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4"
              dangerouslySetInnerHTML={{ __html: cleanHtml }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  )
}