import { getActiveTenantSlug } from "@/core/tenant/tenantResolver"

export const queryKeys = {
  health: () => ["health"] as const,
  auth: {
    me: (tenantSlug = getActiveTenantSlug()) => ["auth", tenantSlug, "me"] as const,
  },
  public: {
    calendar: (tenantSlug = getActiveTenantSlug(), filters?: Record<string, unknown>) =>
      ["public", tenantSlug, "calendar", filters ?? {}] as const,
    verifyLetter: (qrToken: string) => ["public", "verify", "letter", qrToken] as const,
    verifyBooking: (qrToken: string) => ["public", "verify", "booking", qrToken] as const,
    rooms: (tenantSlug = getActiveTenantSlug()) => ["public", tenantSlug, "rooms"] as const,
    assetItems: (pool?: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["public", tenantSlug, "assetItems", pool ?? "all"] as const,
    verifiers: (tenantSlug = getActiveTenantSlug()) =>
      ["public", tenantSlug, "verifiers"] as const,
    approvalInfo: (token: string | null) =>
      ["public", "approval", token ?? "none"] as const,
    approvalDecisionInfo: (token: string | null) =>
      ["public", "approval-decision", token ?? "none"] as const,
    studyPrograms: (tenantSlug = getActiveTenantSlug()) =>
      ["public", tenantSlug, "studyPrograms"] as const,
    identityLookup: (identifier: string, tenantSlug = getActiveTenantSlug()) =>
      ["public", tenantSlug, "identityLookup", identifier] as const,
    practicumPrograms: (tenantSlug = getActiveTenantSlug()) =>
      ["public", tenantSlug, "practicumPrograms"] as const,
    practicumSubjects: (
      studyProgramId: string | null,
      tenantSlug = getActiveTenantSlug(),
    ) => ["public", tenantSlug, "practicumSubjects", studyProgramId ?? "all"] as const,
    practicumCourses: (
      studyProgramId: string | null,
      tenantSlug = getActiveTenantSlug(),
    ) => ["public", tenantSlug, "practicumCourses", studyProgramId ?? "all"] as const,
    practicumModules: (courseId: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["public", tenantSlug, "practicumModules", courseId] as const,
    landing: (tenantSlug = getActiveTenantSlug()) =>
      ["public", tenantSlug, "landing"] as const,
  },
  approvals: {
    inbox: (tenantSlug = getActiveTenantSlug()) => ["approvals", tenantSlug, "inbox"] as const,
    flows: (tenantSlug = getActiveTenantSlug()) => ["approvals", tenantSlug, "flows"] as const,
    approverTypes: (tenantSlug = getActiveTenantSlug()) =>
      ["approvals", tenantSlug, "approver-types"] as const,
    approverCandidates: (tenantSlug = getActiveTenantSlug()) =>
      ["approvals", tenantSlug, "approver-candidates"] as const,
    approverRoles: (tenantSlug = getActiveTenantSlug()) =>
      ["approvals", tenantSlug, "approver-roles"] as const,
  },
  notifications: {
    all: (tenantSlug = getActiveTenantSlug()) => ["notifications", tenantSlug] as const,
    list: (tenantSlug = getActiveTenantSlug()) =>
      ["notifications", tenantSlug, "list"] as const,
    archive: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["notifications", tenantSlug, "archive", filters ?? {}] as const,
    unreadCount: (tenantSlug = getActiveTenantSlug()) =>
      ["notifications", tenantSlug, "unread-count"] as const,
    pushPublicKey: (tenantSlug = getActiveTenantSlug()) =>
      ["notifications", tenantSlug, "push", "public-key"] as const,
    pushSubscriptions: (tenantSlug = getActiveTenantSlug()) =>
      ["notifications", tenantSlug, "push", "subscriptions"] as const,
  },
  letters: {
    list: (tenantSlug = getActiveTenantSlug()) => ["letters", tenantSlug, "list"] as const,
    detail: (tenantSlug = getActiveTenantSlug(), id: string) =>
      ["letters", tenantSlug, "detail", id] as const,
  },
  rooms: {
    all: (tenantSlug = getActiveTenantSlug()) => ["rooms", tenantSlug] as const,
    list: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["rooms", tenantSlug, "list", filters ?? {}] as const,
    detail: (tenantSlug = getActiveTenantSlug(), id: string) =>
      ["rooms", tenantSlug, "detail", id] as const,
    blocks: (roomId: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["rooms", tenantSlug, "blocks", roomId] as const,
  },
  practicums: {
    all: (tenantSlug = getActiveTenantSlug()) => ["practicums", tenantSlug] as const,
    list: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "list", filters ?? {}] as const,
    programs: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "programs", filters ?? {}] as const,
    subjects: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "subjects", filters ?? {}] as const,
    nextCode: (studyProgramId: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "nextCode", studyProgramId] as const,
    modules: (courseId: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "modules", courseId] as const,
    supervisorCandidates: (tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "supervisorCandidates"] as const,
    orgUnitCandidates: (tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "orgUnitCandidates"] as const,
    classOptions: (studyProgramId: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "classOptions", studyProgramId] as const,
    roomCandidates: (orgUnitId: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["practicums", tenantSlug, "roomCandidates", orgUnitId] as const,
  },
  lettering: {
    all: (tenantSlug = getActiveTenantSlug()) => ["lettering", tenantSlug] as const,
    sequences: (year?: number, tenantSlug = getActiveTenantSlug()) =>
      ["lettering", tenantSlug, "sequences", year ?? "all"] as const,
  },
  inventory: {
    all: (tenantSlug = getActiveTenantSlug()) => ["inventory", tenantSlug] as const,
    categories: (tenantSlug = getActiveTenantSlug()) =>
      ["inventory", tenantSlug, "categories"] as const,
    locations: (tenantSlug = getActiveTenantSlug()) =>
      ["inventory", tenantSlug, "locations"] as const,
    items: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["inventory", tenantSlug, "items", filters ?? {}] as const,
    units: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["inventory", tenantSlug, "units", filters ?? {}] as const,
    stocks: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["inventory", tenantSlug, "stocks", filters ?? {}] as const,
    stockLogs: (stockId: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["inventory", tenantSlug, "stockLogs", stockId] as const,
    summary: (tenantSlug = getActiveTenantSlug()) =>
      ["inventory", tenantSlug, "summary"] as const,
    borrowers: (itemId: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["inventory", tenantSlug, "borrowers", itemId] as const,
  },
  bookings: {
    all: (tenantSlug = getActiveTenantSlug()) => ["bookings", tenantSlug] as const,
    list: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["bookings", tenantSlug, "list", filters ?? {}] as const,
    detail: (id: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["bookings", tenantSlug, "detail", id] as const,
    summary: (tenantSlug = getActiveTenantSlug()) =>
      ["bookings", tenantSlug, "summary"] as const,
  },
  orgUnits: {
    tree: (tenantSlug = getActiveTenantSlug()) => ["orgUnits", tenantSlug, "tree"] as const,
  },
  iam: {
    roles: (tenantSlug = getActiveTenantSlug()) => ["iam", tenantSlug, "roles"] as const,
    members: (tenantSlug = getActiveTenantSlug()) => ["iam", tenantSlug, "members"] as const,
    requests: (tenantSlug = getActiveTenantSlug()) => ["iam", tenantSlug, "requests"] as const,
  },
  portal: {
    apps: (tenantSlug = getActiveTenantSlug()) => ["portal", tenantSlug, "apps"] as const,
  },
  serviceRequests: {
    all: (tenantSlug = getActiveTenantSlug()) => ["serviceRequests", tenantSlug] as const,
    list: (filters?: unknown, tenantSlug = getActiveTenantSlug()) =>
      ["serviceRequests", tenantSlug, "list", filters ?? {}] as const,
    detail: (id: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["serviceRequests", tenantSlug, "detail", id] as const,
    summary: (category?: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["serviceRequests", tenantSlug, "summary", category ?? "all"] as const,
    serviceTypes: (category?: string | null, tenantSlug = getActiveTenantSlug()) =>
      ["serviceRequests", tenantSlug, "serviceTypes", category ?? "all"] as const,
  },
  storage: {
    all: () => ["storage"] as const,
    folders: () => ["storage", getActiveTenantSlug(), "folders"] as const,
    objects: (filters?: unknown) =>
      ["storage", getActiveTenantSlug(), "objects", filters ?? {}] as const,
    assets: (filters?: unknown) =>
      ["storage", getActiveTenantSlug(), "assets", filters ?? {}] as const,
    shares: (objectId: string | null) => ["storage", "shares", objectId] as const,
    shareTargets: () => ["storage", getActiveTenantSlug(), "shareTargets"] as const,
    usage: () => ["storage", getActiveTenantSlug(), "usage"] as const,
    previewUrl: (objectId: string | null) =>
      ["storage", getActiveTenantSlug(), "previewUrl", objectId] as const,
    drive: () => ["storage", getActiveTenantSlug(), "drive"] as const,
  },
  settings: {
    general: (tenantSlug = getActiveTenantSlug()) => ["settings", tenantSlug, "general"] as const,
    sso: (tenantSlug = getActiveTenantSlug()) => ["settings", tenantSlug, "sso"] as const,
    subscription: (tenantSlug = getActiveTenantSlug()) =>
      ["settings", tenantSlug, "subscription"] as const,
    auditLogs: (tenantSlug = getActiveTenantSlug()) =>
      ["settings", tenantSlug, "auditLogs"] as const,
    appConfigCatalog: () => ["app-config", "catalog"] as const,
    appConfig: (scope: string, tenantId: string | null) =>
      ["app-config", scope, tenantId ?? "self"] as const,
  },
}
