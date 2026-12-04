import type { RJSFSchema, UiSchema } from "@rjsf/utils"

// ui-widget types accepted by RJSF v6, grouped by JSON-Schema type.
// Source: @rjsf/core/src/components/widgets/. Widgets not listed here
// for a given type cause RJSF to throw at render time, which is what
// blanked the form before this sanitizer existed.
const STRING_WIDGETS = new Set([
  "text",
  "textarea",
  "password",
  "email",
  "uri",
  "data-url",
  "color",
  // Custom widgets registered via the project-level registry
  // (src/components/rjsf/widgets.ts). We allow them on string fields
  // so the sanitizer doesn't drop them when used in `ui:widget`.
  "ReferenceSelect",
  "SearchableSelect",
])

// Some format-based widgets are also string widgets. We accept both the
// plain widget name and the typed alias (e.g. "DateWidget" / "date").
const STRING_WIDGET_ALIASES = new Set([
  "DateWidget",
  "TimeWidget",
  "DateTimeWidget",
  "EmailWidget",
  "URLWidget",
  "ColorWidget",
  "FileWidget",
  "TextWidget",
])

const NUMBER_WIDGETS = new Set([
  "text",
  "updown",
  "range",
  "radio",
  "select",
])

const BOOLEAN_WIDGETS = new Set(["checkbox", "radio", "select", "switch"])

const ARRAY_WIDGETS = new Set([
  "checkboxes", // items: string + enum
  "select", // items: string + enum (SelectMultipleWidget)
])

// Returns true if `widget` is a valid widget name for a field whose JSON
// Schema is `fieldSchema`. Conservative: when in doubt, return false so
// RJSF keeps its default widget rather than throwing.
function isWidgetValidForSchema(
  widget: string,
  fieldSchema: RJSFSchema | undefined,
): boolean {
  if (!fieldSchema) return true
  const t = fieldSchema.type
  if (t === "string") {
    if (STRING_WIDGETS.has(widget)) return true
    if (STRING_WIDGET_ALIASES.has(widget)) return true
    // format-based defaults
    if (fieldSchema.format === "date" && widget === "date") return true
    if (fieldSchema.format === "time" && widget === "time") return true
    if (fieldSchema.format === "date-time" && widget === "date-time") return true
    if (fieldSchema.format === "email" && widget === "email") return true
    if (fieldSchema.format === "uri" && widget === "uri") return true
    if (fieldSchema.format === "data-url" && widget === "file") return true
    if (fieldSchema.format === "color" && widget === "color") return true
    return false
  }
  if (t === "number" || t === "integer") return NUMBER_WIDGETS.has(widget)
  if (t === "boolean") return BOOLEAN_WIDGETS.has(widget)
  if (t === "array") {
    // Default array widget (no override) is always valid.
    return ARRAY_WIDGETS.has(widget)
  }
  // object, undefined, etc. — let RJSF use its default fieldset.
  return true
}

// Resolve the field schema for a given uiSchema path, walking into
// properties. `path` is the dotted name as it appears under ui: order /
// in nested ui:schemas.
function resolveFieldSchema(
  root: RJSFSchema,
  path: string,
): RJSFSchema | undefined {
  if (!path) return root
  const parts = path.split(".")
  let cur: RJSFSchema | undefined = root
  for (const p of parts) {
    if (!cur) return undefined
    const props = cur.properties as Record<string, RJSFSchema> | undefined
    if (!props) return undefined
    cur = props[p]
  }
  return cur
}

// sanitizeUiSchema returns a copy of `ui` with any `ui:widget` override
// that doesn't match the underlying field type stripped. We log to the
// console so admins can see what was dropped when fixing the form.
export function sanitizeUiSchema(
  rootSchema: RJSFSchema,
  ui: UiSchema | undefined,
  path = "",
): UiSchema {
  if (!ui || typeof ui !== "object") return {}
  const out: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(ui)) {
    if (key === "ui:widget") {
      const widgetName = String(value)
      const fieldSchema = resolveFieldSchema(rootSchema, path)
      if (isWidgetValidForSchema(widgetName, fieldSchema)) {
        out[key] = value
      } else {
        const label = path || "(root)"
        // eslint-disable-next-line no-console
        console.warn(
          `[sanitizeUiSchema] Dropping invalid ui:widget "${widgetName}" for field "${label}" (schema type: ${String(
            fieldSchema?.type ?? "unknown",
          )}). Using RJSF default instead.`,
        )
      }
      continue
    }

    // Recurse into per-field configs
    if (
      key !== "ui:order" &&
      key !== "ui:submitButtonOptions" &&
      !key.startsWith("ui:") &&
      value &&
      typeof value === "object"
    ) {
      const childPath = path ? `${path}.${key}` : key
      out[key] = sanitizeUiSchema(
        rootSchema,
        value as UiSchema,
        childPath,
      )
      continue
    }

    out[key] = value
  }

  return out as UiSchema
}
