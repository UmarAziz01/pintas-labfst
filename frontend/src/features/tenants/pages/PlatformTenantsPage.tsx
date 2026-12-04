import { useState } from "react"
import { Link } from "react-router-dom"
import { Building2, FlaskConical, Globe, KeyRound, Plus } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/PageHeader"
import { StatusBadge } from "@/components/shared/StatusBadge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { normalizeApiError } from "@/core/api/errorHandler"
import { usePlatformOverview } from "@/features/auth/api/useAuthMutations"
import { useCreateDepartment, useCreateTenant } from "@/features/tenants/api/useTenantAdmin"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function PlatformTenantsPage() {
  useDocumentTitle("Kelola Tenant & Seluruh Lab")
  const overviewQ = usePlatformOverview(true)
  const createTenant = useCreateTenant()
  const createDept = useCreateDepartment()

  const [selectedTenantFilter, setSelectedTenantFilter] = useState<string>("all")
  const [showTenantModal, setShowTenantModal] = useState(false)
  const [showLabModal, setShowLabModal] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Tenant form state
  const [tCode, setTCode] = useState("")
  const [tSlug, setTSlug] = useState("")
  const [tName, setTName] = useState("")
  const [tType, setTType] = useState<"university" | "school" | "company" | "government">("university")
  const [tEmail, setTEmail] = useState("")

  // Lab/Department form state
  const [lTenantId, setLTenantId] = useState("")
  const [lType, setLType] = useState<"faculty" | "study_program" | "laboratory" | "department">("laboratory")
  const [lCode, setLCode] = useState("")
  const [lName, setLName] = useState("")
  const [lColor, setLColor] = useState("#10B981")

  const tenants = overviewQ.data?.tenants ?? []
  const departments = overviewQ.data?.departments ?? []
  const filteredDepartments =
    selectedTenantFilter === "all"
      ? departments
      : departments.filter((d) => d.tenant_id === selectedTenantFilter)

  const handleCreateTenant = async () => {
    setFormError(null)
    try {
      await createTenant.mutateAsync({
        code: tCode.trim(),
        slug: tSlug.trim(),
        name: tName.trim(),
        institution_type: tType,
        email: tEmail.trim() || undefined,
      })
      setShowTenantModal(false)
      setTCode("")
      setTSlug("")
      setTName("")
      setTEmail("")
    } catch (err) {
      setFormError(normalizeApiError(err).message)
    }
  }

  const handleCreateLab = async () => {
    setFormError(null)
    try {
      await createDept.mutateAsync({
        tenant_id: lTenantId || tenants[0]?.id,
        type: lType,
        code: lCode.trim(),
        name: lName.trim(),
        color_hex: lColor,
      })
      setShowLabModal(false)
      setLCode("")
      setLName("")
    } catch (err) {
      setFormError(normalizeApiError(err).message)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader
          title="Manajemen Tenant & Seluruh Lab"
          subtitle="Level Platform Admin: buat tenant baru, pantau seluruh laboratorium/departemen, dan atur SSO."
          icon={Globe}
        />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFormError(null)
              setLTenantId(tenants[0]?.id ?? "")
              setShowLabModal(true)
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" /> Tambah Lab / Dept
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setFormError(null)
              setShowTenantModal(true)
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" /> Buat Tenant Baru
          </Button>
        </div>
      </div>

      {/* Daftar Tenant */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" /> Daftar Tenant ({tenants.length})
          </CardTitle>
          <CardDescription>Klik "Atur SSO" untuk mengonfigurasi Keycloak / OIDC pada tenant terkait.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y">
            {tenants.map((t) => (
              <div key={t.id} className="py-3 flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <div className="font-semibold text-sm flex items-center gap-2">
                    <span>{t.name}</span>
                    <StatusBadge status={t.is_active ? "active" : "suspended"} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Kode: <strong>{t.code}</strong> • Slug: <strong>{t.slug}</strong>
                    {t.email ? ` • ${t.email}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedTenantFilter(t.id)}
                  >
                    Filter Lab
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    render={<Link to={`/settings/sso?tenantId=${t.id}`} />}
                  >
                    <KeyRound className="h-3.5 w-3.5 mr-1.5" /> Atur SSO
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Seluruh Lab & Departemen */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 flex-wrap">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-primary" /> Seluruh Lab & Departemen ({filteredDepartments.length})
            </CardTitle>
            <CardDescription>Unit organisasi, program studi, dan laboratorium lintas tenant.</CardDescription>
          </div>
          <select
            aria-label="Filter tenant"
            value={selectedTenantFilter}
            onChange={(e) => setSelectedTenantFilter(e.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-xs"
          >
            <option value="all">Semua Tenant</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent>
          <div className="divide-y">
            {filteredDepartments.map((d) => (
              <div key={d.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 rounded-full shrink-0 border"
                    style={{ backgroundColor: d.color_hex ?? "#94a3b8" }}
                  />
                  <div>
                    <div className="font-medium">
                      {d.code} — {d.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {(d as { tenant_name?: string }).tenant_name ?? d.tenant_id} • {d.type}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {filteredDepartments.length === 0 && (
              <p className="text-sm text-muted-foreground py-6 text-center">
                Belum ada lab/departemen pada filter ini.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Modal Buat Tenant */}
      <Dialog open={showTenantModal} onOpenChange={setShowTenantModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buat Tenant Baru</DialogTitle>
            <DialogDescription>
              Tambahkan institusi/kampus/organisasi baru ke dalam platform.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="t_code">Kode Tenant</Label>
                <Input id="t_code" placeholder="FST2" value={tCode} onChange={(e) => setTCode(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t_slug">Slug Subdomain</Label>
                <Input id="t_slug" placeholder="fst-uinsa" value={tSlug} onChange={(e) => setTSlug(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t_name">Nama Organisasi / Tenant</Label>
              <Input
                id="t_name"
                placeholder="Fakultas Sains dan Teknologi"
                value={tName}
                onChange={(e) => setTName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="t_type">Jenis Institusi</Label>
                <select
                  id="t_type"
                  value={tType}
                  onChange={(e) => setTType(e.target.value as typeof tType)}
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                >
                  <option value="university">University</option>
                  <option value="school">School</option>
                  <option value="company">Company</option>
                  <option value="government">Government</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t_email">Email Resmi</Label>
                <Input id="t_email" placeholder="admin@fst.ac.id" value={tEmail} onChange={(e) => setTEmail(e.target.value)} />
              </div>
            </div>
            {formError && <p className="text-xs text-red-500">{formError}</p>}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowTenantModal(false)}>
              Batal
            </Button>
            <Button disabled={!tCode || !tSlug || !tName || createTenant.isPending} onClick={handleCreateTenant}>
              {createTenant.isPending ? "Menyimpan..." : "Simpan Tenant"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Tambah Lab / Departemen */}
      <Dialog open={showLabModal} onOpenChange={setShowLabModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Lab / Departemen</DialogTitle>
            <DialogDescription>Tambahkan unit laboratorium atau departemen di bawah tenant.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="l_tenant">Tenant</Label>
              <select
                id="l_tenant"
                value={lTenantId}
                onChange={(e) => setLTenantId(e.target.value)}
                className="w-full h-9 rounded-md border bg-background px-3 text-sm"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="l_type">Tipe Unit</Label>
                <select
                  id="l_type"
                  value={lType}
                  onChange={(e) => setLType(e.target.value as typeof lType)}
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                >
                  <option value="laboratory">Laboratory</option>
                  <option value="department">Department</option>
                  <option value="study_program">Study Program</option>
                  <option value="faculty">Faculty</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="l_code">Kode Unit</Label>
                <Input id="l_code" placeholder="LAB-RPL" value={lCode} onChange={(e) => setLCode(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="l_name">Nama Lab / Departemen</Label>
                <Input id="l_name" placeholder="Lab Rekayasa Perangkat Lunak" value={lName} onChange={(e) => setLName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="l_color">Warna Kalender</Label>
                <Input id="l_color" type="color" value={lColor} onChange={(e) => setLColor(e.target.value)} />
              </div>
            </div>
            {formError && <p className="text-xs text-red-500">{formError}</p>}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowLabModal(false)}>
              Batal
            </Button>
            <Button disabled={!lCode || !lName || createDept.isPending} onClick={handleCreateLab}>
              {createDept.isPending ? "Menyimpan..." : "Simpan Lab"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
