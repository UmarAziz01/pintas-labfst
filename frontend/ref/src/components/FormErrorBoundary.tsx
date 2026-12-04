import { Component, type ErrorInfo, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { AlertTriangle, Copy, RefreshCw } from "lucide-react"

interface Props {
  children: ReactNode
  onRetry?: () => void
  /** Identifier of the form, shown in the fallback UI to help locate it. */
  formId?: string
  /** RJSF schema + ui schema, used in the diagnostic panel. */
  schema?: unknown
  uiSchema?: unknown
  /** Label for the identifier in the fallback (e.g. "Slug" or "Template"). */
  idLabel?: string
}

interface State {
  error: Error | null
}

// FormErrorBoundary catches render-time exceptions thrown by RJSF (e.g.
// a `ui:widget` that doesn't exist for the field's type) and shows a
// readable fallback instead of leaving a blank page. Used both on the
// public form-fill page and the admin form-builder preview.
export default class FormErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error("[FormErrorBoundary]", error, info?.componentStack)
  }

  copyDiagnostics = async () => {
    const { error } = this.state
    const { schema, uiSchema, formId } = this.props
    const payload = {
      formId,
      message: error?.message,
      stack: error?.stack,
      schema,
      uiSchema,
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
    } catch {
      // ignore — clipboard may be unavailable (e.g. insecure context)
    }
  }

  retry = () => {
    this.setState({ error: null })
    this.props.onRetry?.()
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    const { formId, idLabel = "Form" } = this.props
    return (
      <Card className="border-red-200 dark:border-red-900/50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
            <AlertTriangle className="h-5 w-5" />
            Form tidak bisa dirender
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            Skema form mengandung kombinasi yang tidak valid (kemungkinan{" "}
            <code>ui:widget</code> yang tidak cocok dengan tipe field, atau
            field reference yang hilang).
          </p>

          {formId && (
            <p>
              {idLabel}: <code className="font-mono">{formId}</code>
            </p>
          )}

          <div className="rounded-md border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 p-3 font-mono text-xs whitespace-pre-wrap break-words">
            {error.message}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={this.retry}>
              <RefreshCw className="h-3.5 w-3.5 mr-1" />
              Coba lagi
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => window.location.reload()}
            >
              Muat ulang halaman
            </Button>
            <Button size="sm" variant="ghost" onClick={this.copyDiagnostics}>
              <Copy className="h-3.5 w-3.5 mr-1" />
              Salin diagnostik
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            Perbaiki <code>rjsf_schema</code> / <code>ui_schema</code> agar
            tipe setiap field cocok dengan <code>ui:widget</code> yang dipilih.
            Widget yang valid per tipe: <code>string</code> (text, textarea,
            password, email, uri, color, date, time, date-time),{" "}
            <code>number/integer</code> (text, updown, range, radio, select),{" "}
            <code>boolean</code> (checkbox, radio, select),{" "}
            <code>array</code> + items enum (checkboxes, select),{" "}
            <code>array</code> string (default CSV text),{" "}
            <code>object</code> (default fieldset).
          </p>
        </CardContent>
      </Card>
    )
  }
}
