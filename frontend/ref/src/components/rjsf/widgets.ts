import ReferenceSelectWidget from "./ReferenceSelectWidget"
import SearchableSelectWidget from "./SearchableSelectWidget"

// Centralized widget registry. Pass this object to <Form widgets={…}>
// in both the public form-fill page and the admin form-builder preview
// so a field declared with `ui:widget: "ReferenceSelect"` or
// `ui:widget: "SearchableSelect"` resolves here instead of falling
// through to the RJSF default.
export const rjsfWidgets = {
  ReferenceSelect: ReferenceSelectWidget,
  SearchableSelect: SearchableSelectWidget,
} as const

export type RjsfWidgetName = keyof typeof rjsfWidgets
