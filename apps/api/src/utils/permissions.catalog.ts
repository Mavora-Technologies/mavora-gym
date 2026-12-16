export interface PermissionDefinition {
  code: string;
  module: string;
  description: string;
}

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  // Dashboard & Organization
  { code: "dashboard.view", module: "dashboard", description: "View gym dashboard analytics and operational alerts" },
  { code: "branches.view", module: "branches", description: "View authorized gym branches" },
  { code: "branches.manage", module: "branches", description: "Create, update, and archive branches" },
  { code: "settings.manage", module: "settings", description: "Modify gym and branch configurations" },
  { code: "audit_logs.view", module: "audit", description: "Inspect security and operational audit trails" },
  // Staff & RBAC
  { code: "employees.view", module: "staff", description: "View staff directory and branch assignments" },
  { code: "employees.manage", module: "staff", description: "Create staff accounts, assign roles and branches" },
  { code: "roles.manage", module: "rbac", description: "Create roles and modify granular permissions" },
  // Members & Memberships
  { code: "members.view", module: "members", description: "View member profiles and search directory" },
  { code: "members.create", module: "members", description: "Register new gym members" },
  { code: "members.update", module: "members", description: "Edit member profiles, notes, and documents" },
  { code: "members.archive", module: "members", description: "Archive, suspend, or reactivate member accounts" },
  { code: "members.view_sensitive", module: "members", description: "View restricted medical, safety, and internal notes" },
  { code: "memberships.create", module: "memberships", description: "Assign new membership subscriptions" },
  { code: "memberships.renew", module: "memberships", description: "Renew member subscriptions" },
  { code: "memberships.freeze", module: "memberships", description: "Freeze and unfreeze subscriptions" },
  { code: "memberships.cancel", module: "memberships", description: "Cancel active memberships" },
  // Attendance & Access Control
  { code: "attendance.view", module: "attendance", description: "View check-in/check-out attendance logs" },
  { code: "attendance.checkin", module: "attendance", description: "Process member QR check-ins and check-outs" },
  { code: "attendance.override", module: "attendance", description: "Authorize manual access control overrides" },
  { code: "access_control.manage", module: "attendance", description: "Configure access devices and policies" },
  // Trainers, Classes & Workouts
  { code: "trainers.manage", module: "fitness", description: "Manage trainer profiles, schedules, and commissions" },
  { code: "classes.manage", module: "fitness", description: "Create and schedule group fitness classes" },
  { code: "bookings.manage", module: "fitness", description: "Manage class bookings and waitlists" },
  { code: "workout_plans.manage", module: "fitness", description: "Create workout plans and manage exercise library" },
  { code: "fitness_assessments.manage", module: "fitness", description: "Record member fitness assessments" },
  // POS, Finance, Shifts & Procurement
  { code: "pos.sell", module: "pos", description: "Process membership, service, and retail sales" },
  { code: "sales.void", module: "pos", description: "Void eligible uncompleted or erroneous sales" },
  { code: "refunds.request", module: "finance", description: "Submit refund requests referencing completed sales" },
  { code: "payments.refund", module: "finance", description: "Approve and execute controlled refunds" },
  { code: "discounts.approve", module: "pos", description: "Approve sales and membership discounts" },
  { code: "shifts.open", module: "finance", description: "Open cashier register shifts" },
  { code: "shifts.close", module: "finance", description: "Close and reconcile cashier register shifts" },
  { code: "commissions.approve", module: "finance", description: "Approve calculated trainer commissions" },
  { code: "inventory.manage", module: "inventory", description: "Manage products, stock counts, and adjustments" },
  { code: "procurement.manage", module: "procurement", description: "Manage suppliers, POs, and GRNs" },
  { code: "expenses.manage", module: "finance", description: "Record and approve operational expenses" },
  // Equipment & Facilities
  { code: "equipment.manage", module: "equipment", description: "Register and manage gym equipment and facilities" },
  { code: "maintenance.manage", module: "equipment", description: "Schedule and verify equipment maintenance" },
  // Reports
  { code: "reports.view", module: "reports", description: "View operational and financial analytics" },
  { code: "reports.export", module: "reports", description: "Export reports to PDF, Excel, or CSV" },
];

export const ALL_PERMISSION_CODES = PERMISSION_CATALOG.map((p) => p.code);

export interface DefaultRoleDefinition {
  name: string;
  slug: string;
  description: string;
  permissions: string[];
}

export const DEFAULT_TENANT_ROLES: DefaultRoleDefinition[] = [
  {
    name: "Gym Owner",
    slug: "gym_owner",
    description: "Full administrative control across all branches and financial records",
    permissions: ALL_PERMISSION_CODES,
  },
  {
    name: "Gym Administrator",
    slug: "gym_administrator",
    description: "System configuration, staff onboarding, branch operations, and audit oversight",
    permissions: ALL_PERMISSION_CODES,
  },
  {
    name: "General Manager",
    slug: "general_manager",
    description: "Oversees multi-branch operations, staff, memberships, equipment, and reports",
    permissions: ALL_PERMISSION_CODES.filter((p) => p !== "roles.manage"),
  },
  {
    name: "Branch Manager",
    slug: "branch_manager",
    description: "Manages daily operations, staff shifts, equipment, and reporting for assigned branches",
    permissions: [
      "dashboard.view", "branches.view", "employees.view", "members.view", "members.create",
      "members.update", "members.archive", "members.view_sensitive", "memberships.create",
      "memberships.renew", "memberships.freeze", "memberships.cancel", "attendance.view",
      "attendance.checkin", "attendance.override", "trainers.manage", "classes.manage",
      "bookings.manage", "pos.sell", "discounts.approve", "shifts.open", "shifts.close",
      "inventory.manage", "expenses.manage", "equipment.manage", "maintenance.manage",
      "reports.view", "audit_logs.view",
    ],
  },
  {
    name: "Front Desk Supervisor",
    slug: "front_desk_supervisor",
    description: "Supervises reception check-ins, manual overrides, renewals, and shift handovers",
    permissions: [
      "dashboard.view", "branches.view", "members.view", "members.create", "members.update",
      "memberships.create", "memberships.renew", "memberships.freeze", "attendance.view",
      "attendance.checkin", "attendance.override", "bookings.manage", "pos.sell",
      "shifts.open", "shifts.close", "refunds.request",
    ],
  },
  {
    name: "Receptionist",
    slug: "receptionist",
    description: "Front-desk member check-in, registrations, and class bookings",
    permissions: [
      "dashboard.view", "branches.view", "members.view", "members.create", "members.update",
      "memberships.create", "memberships.renew", "attendance.view", "attendance.checkin",
      "bookings.manage", "pos.sell",
    ],
  },
  {
    name: "Membership Sales Officer",
    slug: "membership_sales_officer",
    description: "Member acquisition, plan onboarding, and subscription renewals",
    permissions: [
      "dashboard.view", "branches.view", "members.view", "members.create", "members.update",
      "memberships.create", "memberships.renew",
    ],
  },
  {
    name: "Cashier",
    slug: "cashier",
    description: "POS checkout for memberships, services, and retail items",
    permissions: ["branches.view", "members.view", "pos.sell", "shifts.open", "shifts.close", "refunds.request"],
  },
  {
    name: "Head Trainer",
    slug: "head_trainer",
    description: "Supervises fitness trainers, class schedules, and workout programmes",
    permissions: [
      "dashboard.view", "branches.view", "members.view", "members.view_sensitive",
      "trainers.manage", "classes.manage", "bookings.manage", "attendance.view",
      "workout_plans.manage", "fitness_assessments.manage",
    ],
  },
  {
    name: "Fitness Instructor",
    slug: "fitness_instructor",
    description: "Leads group fitness classes and tracks class attendance",
    permissions: ["branches.view", "bookings.manage", "attendance.view"],
  },
  {
    name: "Personal Trainer",
    slug: "personal_trainer",
    description: "Delivers one-on-one coaching, workout plans, and progress tracking for assigned clients",
    permissions: ["branches.view", "bookings.manage", "workout_plans.manage", "fitness_assessments.manage"],
  },
  {
    name: "Accountant",
    slug: "accountant",
    description: "Financial oversight, reconciliation, expenses, refunds, commissions, and audit logs",
    permissions: [
      "dashboard.view", "branches.view", "payments.refund", "commissions.approve",
      "expenses.manage", "reports.view", "reports.export", "audit_logs.view",
    ],
  },
  {
    name: "Inventory Manager",
    slug: "inventory_manager",
    description: "Controls retail stock, suppliers, purchase orders, and goods receiving",
    permissions: ["branches.view", "inventory.manage", "procurement.manage", "reports.view"],
  },
  {
    name: "HR Manager",
    slug: "hr_manager",
    description: "Manages staff directory, onboarding, roles, and shifts",
    permissions: ["branches.view", "employees.view", "employees.manage", "audit_logs.view"],
  },
  {
    name: "Maintenance Officer",
    slug: "maintenance_officer",
    description: "Manages gym equipment inventory, preventive maintenance, and repair logs",
    permissions: ["branches.view", "equipment.manage", "maintenance.manage"],
  },
  {
    name: "Auditor",
    slug: "auditor",
    description: "Read-only compliance access to reports and immutable audit trails",
    permissions: ["dashboard.view", "branches.view", "reports.view", "reports.export", "audit_logs.view"],
  },
  {
    name: "Member",
    slug: "member",
    description: "Self-service gym member portal access only",
    permissions: [],
  },
];