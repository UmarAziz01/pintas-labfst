// ============================================================
// DynamicFormPage — user-facing RJSF form, route /forms/:slug.
// Public: route is mounted OUTSIDE ProtectedRoute (see App.tsx
// line 118) so anyone with a shared link can open the form. When
// the visitor is unauthenticated we still render the form so they
// can read the questions, but draft/submit controls are hidden
// behind a Login CTA — submission requires a real account.
// ============================================================
import { useEffect, useMemo, useState } from "react"
import { useNavigate, useParams, Link } from "react-router-dom"
import Form from "@rjsf/core"
import validator from "@rjsf/validator-ajv8"
import {
  FileText,
  Send,
  Save,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  Lock,
  ListTree,
  LogIn,
  Sparkles,
  Sun,
  Moon,
  Monitor,
} from "lucide-react"
import type { RJSFSchema, UiSchema } from "@rjsf/utils"

import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import FormErrorBoundary from "@/components/FormErrorBoundary"
import { rjsfWidgets } from "@/components/rjsf/widgets"
import { sanitizeUiSchema } from "./sanitizeUiSchema"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Spinner } from "@/components/Spinner"
import { useTheme } from "@/components/theme-provider"

import {
  usePublicForm,
  useCreateDraft,
  useUpdateDraft,
  useSubmitDraft,
  useMe,
} from "@/api/hooks"
import type {
  DynamicFormTemplate,
  DynamicSubmission,
} from "@/api/endpoints/dynamicForms"

const FORM_RJSF_STYLES = `
.form-rjsf .form-group { margin-bottom: 0.85rem; }
.form-rjsf label.control-label {
  font-size: 12px;
  font-weight: 600;
  color: #3f3f46;
  margin-bottom: 0.35rem;
  display: block;
  letter-spacing: 0.01em;
}
.form-rjsf input.form-control,
.form-rjsf textarea.form-control,
.form-rjsf select.form-control,
.form-rjsf input[type="date"].form-control,
.form-rjsf input[type="time"].form-control,
.form-rjsf input[type="datetime-local"].form-control,
.form-rjsf input[type="number"].form-control {
  width: 100%;
  border: 1px solid #e4e4e7;
  border-radius: 8px;
  padding: 0.55rem 0.75rem;
  font-size: 13px;
  background: #fff;
  line-height: 1.4;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.form-rjsf input.form-control:hover:not(:disabled),
.form-rjsf textarea.form-control:hover:not(:disabled),
.form-rjsf select.form-control:hover:not(:disabled) {
  border-color: #a1a1aa;
}
.form-rjsf input.form-control:focus,
.form-rjsf textarea.form-control:focus,
.form-rjsf select.form-control:focus,
.form-rjsf input[type="date"].form-control:focus,
.form-rjsf input[type="time"].form-control:focus {
  outline: none;
  border-color: var(--primary, #4f46e5);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary, #4f46e5) 18%, transparent);
}
/* Native select gets a chevron via background-image so it feels uniform. */
.form-rjsf select.form-control {
  appearance: none;
  -webkit-appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.65rem center;
  background-size: 12px 12px;
  padding-right: 2rem;
  cursor: pointer;
}
.form-rjsf .field-error { color: #dc2626; font-size: 11px; margin-top: 4px; }
.form-rjsf .text-danger { color: #dc2626; }
.form-rjsf fieldset legend { font-size: 12px; font-weight: 600; }
/* Radio & checkbox — render as card grid when more than 2 options. */
.form-rjsf .checkbox,
.form-rjsf .radio {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.25rem;
}
.form-rjsf .checkbox label,
.form-rjsf .radio label {
  font-size: 13px;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.75rem;
  border: 1px solid #e4e4e7;
  border-radius: 8px;
  cursor: pointer;
  background: #fff;
  transition: border-color 0.15s, background 0.15s;
  min-width: 0;
}
.form-rjsf .checkbox label:hover,
.form-rjsf .radio label:hover {
  border-color: var(--primary, #4f46e5);
  background: color-mix(in srgb, var(--primary, #4f46e5) 4%, #fff);
}
.form-rjsf .checkbox input,
.form-rjsf .radio input {
  accent-color: var(--primary, #4f46e5);
  margin: 0;
}
/* Native date/time pickers get a smaller icon to look consistent. */
.form-rjsf input[type="date"].form-control::-webkit-calendar-picker-indicator,
.form-rjsf input[type="time"].form-control::-webkit-calendar-picker-indicator,
.form-rjsf input[type="datetime-local"].form-control::-webkit-calendar-picker-indicator {
  opacity: 0.55;
  cursor: pointer;
}
/* Help text (description) */
.form-rjsf .form-group .help-block,
.form-rjsf .form-group .field-description {
  font-size: 11px;
  color: #71717a;
  margin-top: 4px;
}
.dark .form-rjsf label.control-label { color: #d4d4d8; }
.dark .form-rjsf input.form-control,
.dark .form-rjsf textarea.form-control,
.dark .form-rjsf select.form-control,
.dark .form-rjsf input[type="date"].form-control,
.dark .form-rjsf input[type="time"].form-control,
.dark .form-rjsf input[type="datetime-local"].form-control,
.dark .form-rjsf input[type="number"].form-control {
  background: #18181b;
  border-color: #27272a;
  color: #e4e4e7;
}
.dark .form-rjsf select.form-control {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23a1a1aa' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
}
.dark .form-rjsf .checkbox label,
.dark .form-rjsf .radio label {
  background: #18181b;
  border-color: #27272a;
  color: #e4e4e7;
}
.dark .form-rjsf .checkbox label:hover,
.dark .form-rjsf .radio label:hover {
  background: color-mix(in srgb, var(--primary, #4f46e5) 12%, #18181b);
}
`

export default function DynamicFormPage() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const formQ = usePublicForm(slug)
  const tpl = formQ.data

  // Detect auth passively: when the visitor is anonymous the request to
  // /auth/me returns 401 → useMe flips to isError. We don't block the
  // page on this — form rendering should never wait on a session check.
  const meQ = useMe()
  const isAuthenticated = !meQ.isError && Boolean(meQ.data?.user)

  if (formQ.isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="md" />
      </div>
    )
  }

  if (!tpl) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-6">
        <Card className="p-10 text-center">
          <AlertTriangle className="h-10 w-10 mx-auto text-amber-500 mb-2" />
          <p className="text-sm text-zinc-500">
            Form dengan slug <code className="font-mono">{slug}</code> tidak
            ditemukan, tidak aktif, atau tidak publik.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => navigate("/forms")}
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" />
            Kembali ke daftar form
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <FormView
      key={tpl.id}
      tpl={tpl}
      slug={slug ?? ""}
      navigate={navigate}
      isAuthenticated={isAuthenticated}
    />
  )
}

function FormView({
  tpl,
  slug,
  navigate,
  isAuthenticated,
}: {
  tpl: DynamicFormTemplate
  slug: string
  navigate: ReturnType<typeof useNavigate>
  isAuthenticated: boolean
}) {
  const schema: RJSFSchema =
    (tpl.rjsf_schema as RJSFSchema) ?? { type: "object", properties: {} }
  // Strip ui:widget overrides that don't match the field's type (e.g.
  // `ui:widget: "textarea"` on a `type: "array"` field). RJSF throws on
  // those mismatches; sanitizing first keeps the form renderable.
  const uiSchema: UiSchema = useMemo(
    () => sanitizeUiSchema(schema, (tpl.ui_schema as UiSchema) ?? {}),
    [schema, tpl.ui_schema],
  )

  const [submission, setSubmission] = useState<DynamicSubmission | null>(null)
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const createDraftMut = useCreateDraft()
  const updateDraftMut = useUpdateDraft()
  const submitDraftMut = useSubmitDraft()

  // `from` round-trips the visitor back to this exact form after login.
  // The form remains fillable while anonymous; only the submit lifecycle
  // needs auth, and the handlers below short-circuit to /login on click.
  // Param name `from` matches AuthSessionBridge + LoginPage.safeNext.
  const loginHref = `/login?from=${encodeURIComponent(`/forms/${slug}`)}`

  const approvalSteps = useMemo(() => {
    if (!tpl.approval_flows || tpl.approval_flows.length === 0) return []
    return tpl.approval_flows
      .slice()
      .sort(
        (a: { ordinal: number; mode: string }, b: { ordinal: number; mode: string }) =>
          a.ordinal - b.ordinal,
      )
      .map((f: { ordinal: number; mode: string }) => ({
        ordinal: f.ordinal,
        mode: f.mode,
      }))
  }, [tpl.approval_flows])

  // ── Submission lifecycle handlers. Each one maps axios errors to a
  // user-friendly message — the raw BE message is often too technical
  // (e.g. "Service tidak tersedia (mongo belum dikonfigurasi...)")
  // for end users, so we surface a friendlier alternative when the
  // response is a 503.
  const friendlyError = (
    e: unknown,
    fallback: string,
  ): { message: string; status?: number } => {
    const err = e as {
      response?: { status?: number; data?: { message?: string } }
      message?: string
    }
    const status = err?.response?.status
    const raw = err?.response?.data?.message ?? err?.message ?? fallback
    // 503 from BE = backend storage (Mongo) is down or unconfigured.
    // Don't show the internal diagnostic — tell the user the system
    // is temporarily unavailable and what to do.
    if (status === 503) {
      return {
        status,
        message:
          "Layanan penyimpanan formulir sedang tidak tersedia. Silakan coba lagi dalam beberapa menit. Jika masalah berlanjut, hubungi admin.",
      }
    }
    return { status, message: raw }
  }

  const startDraft = async () => {
    if (!slug) return
    if (!isAuthenticated) {
      // Submission requires a real account. Bounce to /login and
      // round-trip back to this URL via ?next so the user resumes
      // here. We do this proactively instead of waiting for a 401.
      navigate(loginHref, { replace: false })
      return
    }
    setError(null)
    try {
      const created = await createDraftMut.mutateAsync({ form_template_slug: slug })
      setSubmission(created)
      if (created.answers && Object.keys(created.answers).length > 0) {
        setAnswers(created.answers as Record<string, unknown>)
      }
      setInfo("Draft dibuat. Isi formulir lalu klik 'Simpan Draft' untuk menyimpan progres.")
    } catch (e: unknown) {
      setError(friendlyError(e, "Gagal membuat draft.").message)
    }
  }

  const saveDraft = async () => {
    if (!submission) return
    if (!isAuthenticated) {
      navigate(loginHref)
      return
    }
    setError(null)
    try {
      const updated = await updateDraftMut.mutateAsync({
        id: submission.id,
        answers,
      })
      setSubmission(updated)
      setInfo("Draft tersimpan.")
    } catch (e: unknown) {
      setError(friendlyError(e, "Gagal menyimpan draft.").message)
    }
  }

  const submitFinal = async () => {
    if (!submission) {
      // Anonymous user pressed "Kirim" without ever creating a draft
      // (shouldn't happen via the UI, but be defensive). Send them to
      // login; the draft will be created server-side on the first
      // authenticated request after they return.
      if (!isAuthenticated) {
        navigate(loginHref)
        return
      }
    }
    if (!submission) return
    if (!isAuthenticated) {
      navigate(loginHref)
      return
    }
    setError(null)
    try {
      await updateDraftMut.mutateAsync({ id: submission.id, answers })
      const updated = await submitDraftMut.mutateAsync(submission.id)
      setSubmission(updated)
      setInfo("Formulir berhasil dikirim. Menunggu approval.")
      setTimeout(() => navigate(`/submissions/${updated.id}`), 600)
    } catch (e: unknown) {
      setError(friendlyError(e, "Gagal mengirim formulir.").message)
    }
  }

  // In anonymous mode we keep the form fully fillable. The lifecycle
  // buttons (Mulai / Simpan / Kirim) all short-circuit to /login via
  // `loginHref`, and a floating Login FAB at the bottom-right offers
  // the same shortcut at any time — static, persistent on scroll.
  const isAnonymous = !isAuthenticated
  const isDraft = !submission || submission.state === "draft"
  const isSubmitted = submission && submission.state !== "draft"

  // ── Auto-redirect when the template requires auth but the visitor
  // is anonymous. We give them 5s to read the banner, with a live
  // countdown, then bounce to /login (round-tripping back via ?next).
  // The timer is cancelable: if the user logs in (or we somehow
  // detect auth) before it fires, we clear the timeout.
  const REQUIRE_AUTH_GRACE_SEC = 5
  const [requireAuthCountdown, setRequireAuthCountdown] = useState<number | null>(
    tpl.require_auth && isAnonymous ? REQUIRE_AUTH_GRACE_SEC : null,
  )
  useEffect(() => {
    if (requireAuthCountdown === null) return
    if (requireAuthCountdown <= 0) {
      navigate(loginHref, { replace: true })
      return
    }
    const handle = window.setTimeout(
      () => setRequireAuthCountdown((c) => (c === null ? null : c - 1)),
      1000,
    )
    return () => window.clearTimeout(handle)
  }, [requireAuthCountdown, loginHref, navigate])
  // If the visitor authenticates mid-countdown (rare in this static
  // page, but possible via the LoginPage round-trip), cancel the timer.
  useEffect(() => {
    if (isAuthenticated && requireAuthCountdown !== null) {
      setRequireAuthCountdown(null)
    }
  }, [isAuthenticated, requireAuthCountdown])

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <style>{FORM_RJSF_STYLES}</style>

      {isAnonymous ? (
        <PublicHero tpl={tpl} slug={slug} />
      ) : (
        <PageHeader
          breadcrumbs={[]}
          title={tpl.name}
          description={tpl.description || `Slug: ${tpl.slug}`}
          actions={<ThemeToggleButton />}
        />
      )}

      {tpl.require_auth && isAnonymous && (
        <div className="rounded-md border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/20 p-3 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
          <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <span>Pengajuan form ini memerlukan login. Anda akan dialihkan otomatis.</span>
            {requireAuthCountdown !== null && (
              <p className="mt-1 text-[11px] text-amber-600/80 dark:text-amber-400/80">
                Dialihkan ke halaman login dalam{" "}
                <span className="font-mono font-semibold">
                  {requireAuthCountdown}s
                </span>
                …{" "}
                <button
                  type="button"
                  className="underline underline-offset-2 hover:opacity-80"
                  onClick={() => navigate(loginHref, { replace: true })}
                >
                  Pindah sekarang
                </button>
              </p>
            )}
          </div>
        </div>
      )}

      {tpl.approval_flows && tpl.approval_flows.length > 0 && (
        <Card className="p-3 sm:p-4">
          <div className="flex items-center gap-2 mb-2">
            <ListTree className="h-4 w-4 text-primary shrink-0" />
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Alur Approval
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {approvalSteps.map(
              (s: { ordinal: number; mode: string }, idx: number) => (
                <div key={s.ordinal} className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-[10px]">
                    Step {s.ordinal}
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {s.mode}
                  </Badge>
                  {idx < approvalSteps.length - 1 && (
                    <span className="text-zinc-300">→</span>
                  )}
                </div>
              ),
            )}
          </div>
        </Card>
      )}

      {isSubmitted && (
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <CheckCircle className="h-5 w-5 text-green-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Formulir sudah dikirim
              </p>
              <p className="text-xs text-zinc-500">
                State saat ini:{" "}
                <Badge variant="outline" className="text-[10px]">
                  {submission!.state}
                </Badge>{" "}
                · Step {submission!.current_step}
              </p>
            </div>
            <div className="ml-auto shrink-0">
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate(`/submissions/${submission!.id}`)}
              >
                Lihat Detail
              </Button>
            </div>
          </div>
        </Card>
      )}

      {error && (
        <div className="rounded-md border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 p-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}
      {info && (
        <div className="rounded-md border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-950/20 p-3 text-sm text-blue-600 dark:text-blue-400">
          {info}
        </div>
      )}

      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="form-rjsf">
            <FormErrorBoundary
              formId={slug}
              idLabel="Slug"
              schema={schema}
              uiSchema={tpl.ui_schema}
            >
              <Form
                schema={schema}
                uiSchema={uiSchema}
                validator={validator}
                formData={answers}
                widgets={rjsfWidgets}
                onChange={(e) => setAnswers(e.formData ?? {})}
                disabled={!isDraft}
                showErrorList="bottom"
              >
                {/* hide default submit button; we render our own footer */}
                <></>
              </Form>
            </FormErrorBoundary>
          </div>
        </CardContent>
      </Card>

      {isAnonymous ? (
        <div className="flex flex-col gap-2 pb-20 sm:flex-row sm:items-center sm:justify-end">
          <Button onClick={startDraft} disabled={createDraftMut.isPending} className="w-full sm:w-auto">
            <FileText className="h-3.5 w-3.5 mr-1" />
            {createDraftMut.isPending ? "Mengirimkan Formulir..." : "Kirim Formulir"}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 pb-2 sm:flex-row sm:items-center sm:justify-end">
          {!submission ? (
            <Button onClick={startDraft} disabled={createDraftMut.isPending} className="w-full sm:w-auto">
              <FileText className="h-3.5 w-3.5 mr-1" />
              {createDraftMut.isPending ? "Mengirimkan Formulir..." : "Kirim Formulir"}
            </Button>
          ) : isDraft ? (
            <>
              <Button
                variant="outline"
                onClick={saveDraft}
                disabled={updateDraftMut.isPending}
                className="w-full sm:w-auto"
              >
                <Save className="h-3.5 w-3.5 mr-1" />
                {updateDraftMut.isPending ? "Menyimpan..." : "Simpan Draft"}
              </Button>
              <Button
                onClick={submitFinal}
                disabled={
                  submitDraftMut.isPending || updateDraftMut.isPending
                }
                className="w-full sm:w-auto"
              >
                <Send className="h-3.5 w-3.5 mr-1" />
                {submitDraftMut.isPending ? "Mengirim..." : "Kirim untuk Approval"}
              </Button>
            </>
          ) : null}
        </div>
      )}

      {isAnonymous && <FloatingLoginButton href={loginHref} />}
    </div>
  )
}

// FloatingLoginButton — fixed bottom-right Login shortcut, visible only
// for anonymous visitors. Persistent on scroll, shadowed pill, sits
// above page content. The href carries ?next=<current path> so the
// login page round-trips the user back here.
function FloatingLoginButton({ href }: { href: string }) {
  return (
    <Link
      to={href}
      className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground shadow-lg hover:shadow-xl hover:opacity-95 transition-all px-4 py-2.5 text-sm font-medium sm:bottom-6 sm:right-6"
      aria-label="Login untuk menyimpan dan mengirim formulir"
    >
      <LogIn className="h-4 w-4" />
      <span>Login</span>
    </Link>
  )
}

// PublicHero — branded header for the unauthenticated view. Renders
// only when the route is hit outside a logged-in session, so the page
// still feels like a deliberate landing instead of a half-stripped
// app shell. Mirrors the Form Builder brand (sparkles + name) so the
// visual language stays consistent across admin + public forms.
function PublicHero({
  tpl,
  slug,
}: {
  tpl: DynamicFormTemplate
  slug: string
}) {
  return (
    <header className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-gradient-to-br from-white via-white to-indigo-50/60 dark:from-zinc-950 dark:via-zinc-950 dark:to-indigo-950/30 p-4 sm:p-6 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
          <Sparkles className="h-3.5 w-3.5" />
          Formulir Publik · One Gate Lab
        </div>
        <ThemeToggleButton />
      </div>
      <h1 className="mt-1 text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-2xl">
        {tpl.name}
      </h1>
      {tpl.description && (
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {tpl.description}
        </p>
      )}
      <p className="mt-2 text-[11px] text-zinc-400 font-mono break-all">
        /forms/{slug}
      </p>
    </header>
  )
}

// ThemeToggleButton — cycles light → dark → system → light. Used in
// both the public header (anonymous) and the PageHeader actions slot
// (authenticated), since the MainLayout's own theme switcher is only
// mounted inside the protected shell. This keeps the theme picker
// accessible regardless of which gate the user entered through.
function ThemeToggleButton() {
  const { theme, setTheme } = useTheme()
  const cycleTheme = () => {
    const next: Record<typeof theme, typeof theme> = {
      light: "dark",
      dark: "system",
      system: "light",
    }
    setTheme(next[theme])
  }
  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor
  return (
    <button
      type="button"
      onClick={cycleTheme}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/60 text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900 transition-colors shrink-0"
      aria-label={`Tema saat ini: ${theme}. Klik untuk ganti.`}
      title={`Tema: ${theme}`}
    >
      <ThemeIcon className="h-3.5 w-3.5" />
    </button>
  )
}