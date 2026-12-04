// ============================================================
// FormSchemaEditor — Monaco JSON editor (schema + ui_schema) +
// live RJSF preview. Used by AdminFormBuilderPage.
// ============================================================
import { useMemo, useState, useEffect, useCallback } from "react"
import Editor from "@monaco-editor/react"
import Form from "@rjsf/core"
import type { RJSFSchema, UiSchema } from "@rjsf/utils"
import validator from "@rjsf/validator-ajv8"
import { Copy } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import FormErrorBoundary from "@/components/FormErrorBoundary"
import { rjsfWidgets } from "@/components/rjsf/widgets"
import { sanitizeUiSchema } from "@/pages/dynamic/sanitizeUiSchema"

export interface FormSchemaEditorProps {
  schema: RJSFSchema
  uiSchema?: UiSchema
  onChange: (schema: RJSFSchema, uiSchema: UiSchema) => void
}

interface SampleData {
  data: Record<string, unknown>
}

/**
 * Derive a sensible sample formData from the schema so the preview
 * doesn't show empty fields. Only handles string/number/boolean/select
 * for v1 — anything else stays empty.
 */
function deriveSampleData(schema: RJSFSchema): SampleData {
  const props = (schema?.properties ?? {}) as Record<string, unknown>
  const required = (schema?.required ?? []) as string[]
  const data: Record<string, unknown> = {}
  for (const [key, defRaw] of Object.entries(props)) {
    const def = defRaw as {
      type?: string
      default?: unknown
      enum?: unknown[]
      examples?: unknown[]
      minimum?: number
      maximum?: number
    }
    if (def.default !== undefined) {
      data[key] = def.default
      continue
    }
    if (Array.isArray(def.examples) && def.examples.length > 0) {
      data[key] = def.examples[0]
      continue
    }
    switch (def.type) {
      case "string":
        if (Array.isArray(def.enum) && def.enum.length > 0) {
          data[key] = def.enum[0]
        } else if (required.includes(key)) {
          data[key] = `Sample ${key}`
        }
        break
      case "integer":
      case "number":
        if (typeof def.minimum === "number") data[key] = def.minimum
        else if (typeof def.maximum === "number") data[key] = Math.min(99, def.maximum)
        else if (required.includes(key)) data[key] = 21
        break
      case "boolean":
        if (required.includes(key)) data[key] = true
        break
      default:
        break
    }
  }
  return { data }
}

interface ParseState {
  schemaError: string | null
  uiError: string | null
  schema: RJSFSchema
  uiSchema: UiSchema
}

/**
 * Safely parse the current editor strings. Returns the parsed JSON
 * if valid, or surfaces a parse error for the caller to display.
 */
function safeParse(
  schemaText: string,
  uiText: string,
): ParseState {
  let schema: RJSFSchema = {}
  let uiSchema: UiSchema = {}
  let schemaError: string | null = null
  let uiError: string | null = null
  try {
    schema = JSON.parse(schemaText) as RJSFSchema
  } catch (e) {
    schemaError = (e as Error).message
  }
  try {
    uiSchema = JSON.parse(uiText) as UiSchema
  } catch (e) {
    uiError = (e as Error).message
  }
  return { schemaError, uiError, schema, uiSchema }
}

/** Derive a list of `{{var}}` template-variable placeholders from the schema.
 * For now we expose all top-level property keys as variables — the render
 * template substitutes `{{key}}` with the answer from that property. */
function deriveTemplateVars(schema: RJSFSchema): string[] {
  const props = (schema?.properties ?? {}) as Record<string, unknown>
  return Object.keys(props).map((k) => `{{${k}}}`)
}

export function FormSchemaEditor({
  schema,
  uiSchema = {},
  onChange,
}: FormSchemaEditorProps) {
  const [schemaText, setSchemaText] = useState(() =>
    JSON.stringify(schema ?? {}, null, 2),
  )
  const [uiText, setUiText] = useState(() =>
    JSON.stringify(uiSchema ?? {}, null, 2),
  )

  // Re-sync editor text when external schema/uiSchema change
  // (e.g. user switched templates in the parent).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    setSchemaText(JSON.stringify(schema ?? {}, null, 2))
  }, [schema])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    setUiText(JSON.stringify(uiSchema ?? {}, null, 2))
  }, [uiSchema])

  const parsed = useMemo(
    () => safeParse(schemaText, uiText),
    [schemaText, uiText],
  )

  // Only push to parent if both editor JSONs are valid.
  const commit = useCallback(
    (nextSchema: RJSFSchema, nextUi: UiSchema) => {
      onChange(nextSchema, nextUi)
    },
    [onChange],
  )

  // Live preview data
  const { data: sampleData } = useMemo(
    () => deriveSampleData(parsed.schema ?? {}),
    [parsed.schema],
  )

  // Sanitize the UI schema before handing it to <Form> so that an
  // `ui:widget` override that doesn't match the field's type is dropped
  // (RJSF throws on those, which used to blank the preview pane).
  const safeUiSchema = useMemo<UiSchema>(
    () =>
      parsed.schemaError
        ? {}
        : sanitizeUiSchema(parsed.schema ?? {}, parsed.uiSchema ?? {}),
    [parsed.schema, parsed.uiSchema, parsed.schemaError],
  )

  const vars = useMemo(
    () => deriveTemplateVars(parsed.schema ?? {}),
    [parsed.schema],
  )

  const copyVar = (v: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(v)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      {/* ── Left: JSON editors ──────────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        <div className="rounded-md border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="px-3 py-1.5 bg-zinc-100 dark:bg-zinc-900/80 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-800">
            rjsf_schema (JSON Schema)
          </div>
          <Editor
            height="280px"
            defaultLanguage="json"
            value={schemaText}
            onChange={(v) => setSchemaText(v ?? "")}
            options={{
              minimap: { enabled: false },
              fontSize: 12,
              lineNumbers: "on",
              tabSize: 2,
              formatOnPaste: true,
              scrollBeyondLastLine: false,
            }}
          />
        </div>
        {parsed.schemaError && (
          <p className="text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded px-2 py-1">
            Schema JSON invalid: {parsed.schemaError}
          </p>
        )}

        <div className="rounded-md border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="px-3 py-1.5 bg-zinc-100 dark:bg-zinc-900/80 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-800">
            ui_schema (optional)
          </div>
          <Editor
            height="160px"
            defaultLanguage="json"
            value={uiText}
            onChange={(v) => setUiText(v ?? "")}
            options={{
              minimap: { enabled: false },
              fontSize: 12,
              lineNumbers: "on",
              tabSize: 2,
              formatOnPaste: true,
              scrollBeyondLastLine: false,
            }}
          />
        </div>
        {parsed.uiError && (
          <p className="text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded px-2 py-1">
            UI schema JSON invalid: {parsed.uiError}
          </p>
        )}

        <Button
          size="sm"
          variant="outline"
          onClick={() => commit(parsed.schema ?? {}, parsed.uiSchema ?? {})}
          disabled={Boolean(parsed.schemaError) || Boolean(parsed.uiError)}
        >
          Terapkan ke pratinjau
        </Button>
      </div>

      {/* ── Right: live RJSF preview ────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        <Card className="p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Live Preview
            </p>
            <span className="text-[10px] text-zinc-400 font-mono">
              {sampleData ? Object.keys(sampleData).length : 0} sample fields
            </span>
          </div>
          {parsed.schemaError || parsed.uiError ? (
            <p className="text-xs text-zinc-500 italic py-6 text-center">
              Fix JSON errors on the left to see the preview.
            </p>
          ) : (
            <div className="space-y-2">
              <FormErrorBoundary
                formId={
                  (parsed.schema as { title?: string })?.title ?? "preview"
                }
                idLabel="Schema"
                schema={parsed.schema}
                uiSchema={parsed.uiSchema}
              >
                <Form
                  schema={parsed.schema ?? {}}
                  uiSchema={safeUiSchema}
                  validator={validator}
                  widgets={rjsfWidgets}
                  formData={sampleData}
                  readonly
                  showErrorList="bottom"
                  onSubmit={() => undefined}
                />
              </FormErrorBoundary>
            </div>
          )}
        </Card>

        <Card className="p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
            Template Variables ({vars.length})
          </p>
          {vars.length === 0 ? (
            <p className="text-xs text-zinc-400 italic">
              Tambahkan property pada schema untuk menghasilkan variabel.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {vars.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => copyVar(v)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  title="Klik untuk menyalin"
                >
                  <Copy className="h-3 w-3" />
                  {v}
                </button>
              ))}
            </div>
          )}
          <p className="text-[10px] text-zinc-400 mt-2">
            Variabel ini dapat digunakan di Render Template dengan sintaks
            <code className="mx-1 font-mono">{`{{key}}`}</code>.
          </p>
        </Card>
      </div>
    </div>
  )
}