import { lazy, Suspense } from "react"
import { BrowserRouter, Route, Routes } from "react-router-dom"
import AuthLayoutRoute from "@/components/layouts/AuthLayoutRoute"
import MainLayout from "@/components/layouts/MainLayout"
import { Spinner } from "@/components/Spinner"
import { GuestOnlyRoute, PlatformAdminRoute, ProtectedRoute, RequireAllPermissions } from "@/core/auth/RouteGuards"
import ForgotPasswordPage from "@/pages/ForgotPasswordPage"
import ResetPasswordPage from "@/pages/ResetPasswordPage"

const HomePage = lazy(() => import("@/features/landing/pages/HomePage"))
const PromoLandingPage = lazy(() => import("@/features/landing/pages/NewLandingPage"))
const OldLandingPage = lazy(() => import("@/features/landing/pages/OldLandingPage"))
const LoginPage = lazy(() => import("@/features/auth/pages/LoginPage"))
const RegisterPage = lazy(() => import("@/features/auth/pages/RegisterPage"))
const OidcCallbackPage = lazy(() => import("@/features/auth/pages/OidcCallbackPage"))
const DashboardPage = lazy(() => import("@/features/dashboard/pages/DashboardPage"))

const PublicCalendarPage = lazy(
  () => import("@/features/public-verify/pages/PublicCalendarPage"),
)
const PublicLinkPage = lazy(() => import("@/features/service-requests/pages/PublicLinkServicePage"))
const VerifyDocumentPage = lazy(
  () => import("@/features/public-verify/pages/VerifyDocumentPage"),
)
const QrScannerPage = lazy(() => import("@/features/public-verify/pages/QrScannerPage"))
const TokenLinkPage = lazy(() => import("@/features/public-verify/pages/TokenLinkPage"))
const OneClickApprovalPage = lazy(
  () => import("@/features/public-verify/pages/OneClickApprovalPage"),
)
const ApprovalDecisionPage = lazy(
  () => import("@/features/public-verify/pages/ApprovalDecisionPage"),
)
const SignatureInvitationPage = lazy(
  () => import("@/features/public-verify/pages/SignatureInvitationPage"),
)

const ApprovalInboxPage = lazy(() =>
  import("@/features/approvals/pages/ApprovalPages").then((m) => ({
    default: m.ApprovalInboxPage,
  })),
)
const ApprovalFlowsPage = lazy(() =>
  import("@/features/approvals/pages/ApprovalPages").then((m) => ({
    default: m.ApprovalFlowsPage,
  })),
)

const LettersListPage = lazy(() =>
  import("@/features/letters/pages/LetterPages").then((m) => ({ default: m.LettersListPage })),
)
const LetterCreatePage = lazy(() =>
  import("@/features/letters/pages/LetterPages").then((m) => ({ default: m.LetterCreatePage })),
)
const LetterAdminConfigPage = lazy(() =>
  import("@/features/letters/pages/LetterPages").then((m) => ({
    default: m.LetterAdminConfigPage,
  })),
)
const LetterEditPage = lazy(() =>
  import("@/features/letters/pages/LetterPages").then((m) => ({
    default: m.LetterEditPage,
  })),
)
const LetterNumberingPage = lazy(
  () => import("@/features/lettering/pages/LetterNumberingPage"),
)

const BookingsListPage = lazy(() => import("@/features/bookings/pages/BookingsListPage"))
const RoomsCatalogPage = lazy(() => import("@/features/rooms/pages/RoomsCatalogPage"))
const PracticumCatalogPage = lazy(
  () => import("@/features/practicums/pages/PracticumCatalogPage"),
)
const StudyProgramsPage = lazy(
  () => import("@/features/practicums/pages/StudyProgramsPage"),
)
const InventoryCatalogPage = lazy(
  () => import("@/features/inventory/pages/InventoryCatalogPage"),
)
const ServiceRequestsPage = lazy(
  () => import("@/features/service-requests/pages/ServiceRequestsPage"),
)
const ServiceTypesSettingsPage = lazy(
  () => import("@/features/service-requests/pages/ServiceTypesSettingsPage"),
)
const PublicServiceRequestPage = lazy(
  () => import("@/features/service-requests/pages/PublicServiceRequestPage"),
)
const PublicServiceTypePage = lazy(
  () => import("@/features/service-requests/pages/PublicServiceTypePage"),
)
const PublicTicketTrackerPage = lazy(
  () => import("@/features/service-requests/pages/PublicTicketTrackerPage"),
)

const NotificationsPage = lazy(
  () => import("@/features/notifications/pages/NotificationsPage"),
)
const ProfilePage = lazy(() => import("@/features/profile/pages/ProfilePage"))
const OrgUnitsPage = lazy(() => import("@/features/admin/pages/OrgUnitsPage"))
const UsersAccountsPage = lazy(() => import("@/features/admin/pages/UsersAccountsPage"))
const MemberIdentitiesPage = lazy(
  () => import("@/features/members/pages/MemberIdentitiesPage"),
)
const RolesPermissionsPage = lazy(() => import("@/features/admin/pages/RolesPermissionsPage"))
const PortalLauncherPage = lazy(() =>
  import("@/features/admin/pages/AdminPages").then((m) => ({ default: m.PortalLauncherPage })),
)
const GeneralSettingsPage = lazy(() => import("@/pages/GeneralSettingsPage"))
const AuditLogsPage = lazy(() =>
  import("@/features/admin/pages/AdminPages").then((m) => ({ default: m.AuditLogsPage })),
)
const PlatformTenantsPage = lazy(
  () => import("@/features/tenants/pages/PlatformTenantsPage"),
)
const TenantSsoConfigPage = lazy(
  () => import("@/features/settings/pages/TenantSsoConfigPage"),
)
const SubscriptionPage = lazy(
  () => import("@/features/settings/pages/SubscriptionPage"),
)
const TenantProfilePage = lazy(
  () => import("@/features/settings/pages/TenantProfilePage"),
)
const AppConfigPage = lazy(
  () => import("@/features/settings/pages/AppConfigPage"),
)
const StorageBrowserPage = lazy(
  () => import("@/features/storage/pages/StorageBrowserPage"),
)
const StorageAssetsPage = lazy(
  () => import("@/features/storage/pages/StorageAssetsPage"),
)
const StorageShareLinkPage = lazy(
  () => import("@/features/storage/pages/StorageShareLinkPage"),
)

function RouteFallback() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px]">
      <Spinner size="xxxxl" />
    </div>
  )
}
const LabDetailPage = lazy(() => import("@/features/landing/pages/LabDetailPage"))
const LabStructurePage = lazy(() => import("@/features/landing/pages/LabStructurePage"))

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/tentang-platform" element={<PromoLandingPage />} />
          <Route path="/old" element={<OldLandingPage />} />
          <Route path="/struktur" element={<LabStructurePage />} />
          {/* /profil/:code = alias lama, /laboratorium/:code = URL canonical */}
          <Route path="/profil/:code" element={<LabDetailPage />} />
          <Route path="/laboratorium/:code" element={<LabDetailPage />} />

          {/* Public routes (tanpa login) */}
          <Route path="/public/calendar" element={<PublicCalendarPage />} />
          <Route path="/link" element={<PublicLinkPage />} />
          <Route path="/forms" element={<PublicServiceRequestPage />} />
          <Route path="/forms/:slug" element={<PublicServiceTypePage />} />
          <Route path="/public/track" element={<PublicTicketTrackerPage />} />
          <Route path="/public/verify/:qrToken" element={<VerifyDocumentPage />} />
          <Route path="/verify" element={<QrScannerPage />} />
          <Route path="/verify/:qrToken" element={<VerifyDocumentPage />} />
          <Route path="/public/approvals/one-click" element={<OneClickApprovalPage />} />
          <Route path="/public/approvals/decision" element={<ApprovalDecisionPage />} />
          <Route path="/sign/invite/:token" element={<SignatureInvitationPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/s/:token" element={<StorageShareLinkPage />} />

          {/* Guest-only Auth routes (desain lama AuthLayoutRoute) */}
          <Route element={<GuestOnlyRoute />}>
            <Route element={<AuthLayoutRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/auth/oidc/callback" element={<OidcCallbackPage />} />
            </Route>
          </Route>

          {/* Protected routes (desain lama MainLayout + Sidebar) */}
          <Route element={<ProtectedRoute />}>
            <Route element={<MainLayout />}>
              <Route path="/beranda" element={<DashboardPage />} />
              <Route path="/approvals" element={<ApprovalInboxPage />} />
              <Route path="/approvals/flows" element={<ApprovalFlowsPage />} />
              <Route path="/letters" element={<LettersListPage />} />
              <Route path="/letters/new" element={<LetterCreatePage />} />
              <Route path="/letters/:id/edit" element={<LetterEditPage />} />
              <Route path="/letters/config" element={<LetterAdminConfigPage />} />
              <Route path="/letters/numbering" element={<LetterNumberingPage />} />
              <Route path="/bookings" element={<BookingsListPage />} />
              <Route path="/rooms" element={<RoomsCatalogPage />} />
              <Route path="/practicums" element={<PracticumCatalogPage />} />
              <Route path="/practicums/programs" element={<StudyProgramsPage />} />
              <Route path="/inventory" element={<InventoryCatalogPage />} />
              <Route path="/services" element={<ServiceRequestsPage />} />
              <Route path="/services/settings" element={<ServiceTypesSettingsPage />} />
              <Route path="/storage" element={<StorageBrowserPage />} />
              <Route path="/storage/assets" element={<StorageAssetsPage />} />
              <Route path="/org-units" element={<OrgUnitsPage />} />
              <Route path="/users" element={<UsersAccountsPage />} />
              <Route path="/members/identities" element={<MemberIdentitiesPage />} />
              <Route path="/iam/roles" element={<RolesPermissionsPage />} />
              <Route path="/portal" element={<PortalLauncherPage />} />
              <Route path="/settings/general" element={<GeneralSettingsPage />} />
              <Route path="/settings/tenant" element={<TenantProfilePage />} />
              <Route path="/settings/subscription" element={<SubscriptionPage />} />
              <Route path="/settings/sso" element={<TenantSsoConfigPage />} />
              <Route
                element={<RequireAllPermissions permissions={["conf_app:read", "conf_app:manage"]} />}
              >
                <Route path="/settings/app-config" element={<AppConfigPage />} />
              </Route>
              <Route path="/settings/audit-logs" element={<AuditLogsPage />} />
              <Route path="/profil" element={<ProfilePage />} />
              <Route path="/notifikasi" element={<NotificationsPage />} />

              <Route element={<PlatformAdminRoute />}>
                <Route path="/platform/tenants" element={<PlatformTenantsPage />} />
                <Route path="/platform/users" element={<UsersAccountsPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<TokenLinkPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
