import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
import { ThemeProvider } from "@/components/theme-provider"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      gcTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false,
    },
  },
})

import LoginPage from "@/pages/auth/LoginPage"
import RegisterPage from "@/pages/auth/RegisterPage"
import ResetPasswordPage from "@/pages/auth/ResetPasswordPage"
import AuthLayoutRoute from "@/components/layouts/AuthLayoutRoute"
import ProtectedRoute from "@/components/auth/ProtectedRoute"
import { AuthSessionBridge } from "@/components/auth/AuthSessionBridge"
import MainLayout from "@/components/layouts/MainLayout"
import DashboardPage from "@/pages/DashboardPage"
import ProfilePage from "@/pages/ProfilePage"
import UsersPage from "@/pages/UsersPage"
import GeneralSettingsPage from "./pages/settings/GeneralSettingsPage"
import NotificationSimulatorPage from "@/pages/NotificationSimulatorPage"
import ManageProdiLabPage from "@/pages/lab/ManageProdiLabPage"
import AcademicHierarchyPage from "@/pages/lab/AcademicHierarchyPage"
import DeploymentCenterPage from "@/pages/lab/DeploymentCenterPage"
import LabDetailPage from "@/pages/LabDetailPage"
import AssetCategoriesPage from "@/pages/inventory/AssetCategoriesPage"
import AssetTypesPage from "@/pages/inventory/AssetTypesPage"
import LongTermAssetsPage from "@/pages/inventory/LongTermAssetsPage"
import ConsumablesPage from "@/pages/inventory/ConsumablesPage"
import DamageReportsPage from "@/pages/inventory/DamageReportsPage"
import PlaceholderPage from "@/pages/PlaceholderPage"
import UsersAdminPage from "@/pages/UsersAdminPage"
import RolesPermissionsPage from "@/pages/RolesPermissionsPage"
import AcademicPeriodsPage from "@/pages/AcademicPeriodsPage"
import InstitutionsPage from "@/pages/InstitutionsPage"
import FacultiesProdiPage from "@/pages/FacultiesProdiPage"
import OrganizationsPage from "@/pages/OrganizationsPage"
import MahasiswaPage from "@/pages/MahasiswaPage"
import DosenPage from "@/pages/DosenPage"
import AslabStaffPage from "@/pages/AslabStaffPage"
import StaffAssignmentsPage from "@/pages/StaffAssignmentsPage"
import ReservationsSchedulePage from "@/pages/operational/ReservationsSchedulePage"
import InventoryAssetsPage from "@/pages/operational/InventoryAssetsPage"
import MaintenanceReportsPage from "@/pages/operational/MaintenanceReportsPage"
import ApprovalQueuePage from "@/pages/operational/ApprovalQueuePage"
import WorkstationMonitorPage from "@/pages/operational/WorkstationMonitorPage"
import LetterTemplatesPage from "@/pages/letter/LetterTemplatesPage"
import CreateSuratPage from "@/pages/letter/CreateSuratPage"
import SuratListPage from "@/pages/letter/SuratListPage"
import SuratDetailPage from "@/pages/letter/SuratDetailPage"
import PublicLetterFormPage from "@/pages/letter/PublicLetterFormPage"
import AdminFormBuilderPage from "@/pages/formbuilder/AdminFormBuilderPage"
import ApprovalFlowsListPage from "@/pages/formbuilder/ApprovalFlowsListPage"
import DynamicFormPage from "@/pages/dynamic/DynamicFormPage"
import SubmissionsListPage from "@/pages/dynamic/SubmissionsListPage"
import SubmissionDetailPage from "@/pages/dynamic/SubmissionDetailPage"
import ApprovalInboxPage from "@/pages/dynamic/ApprovalInboxPage"
import LettersListPage from "@/pages/dynamic/LettersListPage"
import LetterDetailPage from "@/pages/dynamic/LetterDetailPage"
import NotFoundPage from "@/pages/NotFoundPage"
import KioskLayout from "@/pages/kiosk/KioskLayout"
import KioskLoginPage from "@/pages/kiosk/KioskLoginPage"
import KioskShutdownPage from "@/pages/kiosk/KioskShutdownPage"

import { RequireRole } from "@/components/auth/RequireRole"
import {
  ROLES,
  ADMIN_ROLES,
  LAB_ADMIN_ROLES,
  INVENTORY_ROLES,
  LETTER_ROLES,
  RESERVATION_ROLES,
} from "@/lib/routeGates"

import "./sidebar.css"

const PLACEHOLDER_ROUTES: Array<[string, string]> = [
  ["/dashboard/analytics", "Stat Analytics"],
  ["/security/mfa", "Keamanan & MFA"],
  ["/security/sessions", "Active Sessions"],
  ["/role-requests", "Pengajuan Peran"],
  ["/admin/role-approvals", "Persetujuan Peran"],
  ["/inventory/consumable-logs", "Log Mutasi Stok (BE)"],
  ["/maintenance/reports/new", "Laporkan Kerusakan (Form)"],
  ["/maintenance/logs", "Histori Perbaikan"],
  ["/reservations/new", "Pengajuan Reservasi"],
  ["/verify-surat", "Validasi QR Surat"],
  ["/monitoring/alerts", "Security Alerts"],
  ["/monitoring/ai-telemetry", "AI Telemetry Logs"],
  ["/notifications", "In-App Notifications"],
  ["/admin/outbox-monitor", "Outbox Delivery Monitor"],
  ["/admin/external-apps", "Portal App Eksternal"],
  ["/admin/audit-logs", "Audit Logs System"],
  ["/settings/preferences", "Preferensi Sistem"],
  ["/laboratorium/jadwal", "Jadwal Penggunaan Lab"], // Fixed missing slash
  ["/laboratorium/inventaris", ""],
  ["/sso-client", ""],
  ["/logs", ""],
  ["/settings/security", ""],
]

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="light" storageKey="onegate-ui-theme">
        <BrowserRouter>
          <AuthSessionBridge />
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />

            {/* Auth Layout */}
            <Route element={<AuthLayoutRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
            </Route>

            {/* Public forms */}
            <Route path="/letter/:slug" element={<PublicLetterFormPage />} />
            <Route path="/forms/:slug" element={<DynamicFormPage />} />

            {/* Protected authenticated routes */}
            <Route element={<ProtectedRoute />}>
              <Route element={<MainLayout />}>
                {/* 1. Base Auth-only routes (Semua role login boleh akses) */}
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/settings/general" element={<GeneralSettingsPage />} />
                <Route path="/users" element={<UsersPage />} />
                <Route path="/notification-simulator" element={<NotificationSimulatorPage />} />
                <Route path="/forms" element={<SubmissionsListPage />} />
                <Route path="/submissions" element={<SubmissionsListPage />} />
                <Route path="/submissions/:id" element={<SubmissionDetailPage />} />
                <Route path="/inbox" element={<ApprovalInboxPage />} />
                <Route path="/letters" element={<LettersListPage />} />
                <Route path="/letters/:id" element={<LetterDetailPage />} />

                {/* 2. Super Admin Only */}
                <Route element={<RequireRole roles={[ROLES.SUPER_ADMIN]} />}>
                  <Route path="/admin/role-approvals" element={<PlaceholderPage title="Persetujuan Peran" />} />
                </Route>

                {/* 3. Core Admin Management (SUPER_ADMIN, ADMIN) */}
                <Route element={<RequireRole roles={ADMIN_ROLES} />}>
                  <Route path="/admin/users" element={<UsersAdminPage />} />
                  <Route path="/admin/roles-permissions" element={<RolesPermissionsPage />} />
                  <Route path="/admin/academic-periods" element={<AcademicPeriodsPage />} />
                  <Route path="/admin/institutions" element={<InstitutionsPage />} />
                  <Route path="/admin/faculties-prodi" element={<FacultiesProdiPage />} />
                  <Route path="/admin/organizations" element={<OrganizationsPage />} />
                  <Route path="/admin/mahasiswa" element={<MahasiswaPage />} />
                  <Route path="/admin/dosen" element={<DosenPage />} />
                  <Route path="/admin/aslab-staff" element={<AslabStaffPage />} />
                  <Route path="/admin/staff-assignments" element={<StaffAssignmentsPage />} />
                  <Route path="/admin/form-templates" element={<AdminFormBuilderPage />} />
                  <Route path="/admin/approval-flows" element={<ApprovalFlowsListPage />} />
                </Route>

                {/* 4. Laboratory Operations (SUPER_ADMIN, ADMIN, KALAB) */}
                <Route element={<RequireRole roles={LAB_ADMIN_ROLES} />}>
                  <Route path="/laboratorium/master" element={<ManageProdiLabPage />} />
                  <Route path="/laboratorium/hierarki" element={<AcademicHierarchyPage />} />
                  <Route path="/admin/laboratories/deployment" element={<DeploymentCenterPage />} />
                  <Route path="/admin/laboratories/:id" element={<LabDetailPage />} />
                </Route>

                {/* 5. Inventory & Maintenance (SUPER_ADMIN, ADMIN, KALAB, ASLAB) */}
                <Route element={<RequireRole roles={INVENTORY_ROLES} />}>
                  <Route path="/inventory/categories" element={<AssetCategoriesPage />} />
                  <Route path="/inventory/asset-types" element={<AssetTypesPage />} />
                  <Route path="/inventory/asset-lists" element={<LongTermAssetsPage />} />
                  <Route path="/inventory/consumables" element={<ConsumablesPage />} />
                  <Route path="/inventory/damages" element={<DamageReportsPage />} />
                  <Route path="/inventory/assets" element={<InventoryAssetsPage />} />
                  <Route path="/maintenance/reports" element={<MaintenanceReportsPage />} />
                  <Route path="/monitoring/workstations" element={<WorkstationMonitorPage />} />
                </Route>

                {/* 6. Letters & Surat */}
                <Route element={<RequireRole roles={LETTER_ROLES} />}>
                  <Route path="/letter/templates" element={<LetterTemplatesPage />} />
                  <Route path="/surat" element={<SuratListPage />} />
                  <Route path="/surat/new" element={<CreateSuratPage />} />
                  <Route path="/surat/:id" element={<SuratDetailPage />} />
                </Route>

                {/* 7. Reservations */}
                <Route element={<RequireRole roles={RESERVATION_ROLES} />}>
                  <Route path="/reservations/schedule" element={<ReservationsSchedulePage />} />
                  <Route path="/reservations/approval-queue" element={<ApprovalQueuePage />} />
                </Route>

                {/* Placeholder routes */}
                {PLACEHOLDER_ROUTES.map(([path, title]) => (
                  <Route
                    key={path}
                    path={path}
                    element={<PlaceholderPage title={title} />}
                  />
                ))}
              </Route>
            </Route>

            {/* Kiosk routes */}
            <Route element={<KioskLayout />}>
              <Route path="/kiosk" element={<KioskLoginPage />} />
              <Route path="/kiosk/shutdown" element={<KioskShutdownPage />} />
            </Route>

            {/* Catch-all 404 */}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}