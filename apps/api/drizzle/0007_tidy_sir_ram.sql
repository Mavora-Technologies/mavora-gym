CREATE TYPE "public"."cash_movement_type" AS ENUM('cash_in', 'cash_out');--> statement-breakpoint
CREATE TYPE "public"."finance_expense_status" AS ENUM('pending_approval', 'approved', 'rejected', 'paid');--> statement-breakpoint
CREATE TYPE "public"."cash_shift_status" AS ENUM('open', 'closed', 'reconciled');--> statement-breakpoint
CREATE TABLE "cash_registers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"code" varchar(40) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_registers_id_tenant_unique" UNIQUE("id","tenant_id"),
	CONSTRAINT "cash_registers_tenant_code_unique" UNIQUE("tenant_id","code")
);
--> statement-breakpoint
CREATE TABLE "cash_shift_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"movement_type" "cash_movement_type" NOT NULL,
	"amount_cents" integer NOT NULL,
	"reason" text NOT NULL,
	"recorded_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cash_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"register_id" uuid NOT NULL,
	"cashier_id" uuid NOT NULL,
	"status" "cash_shift_status" DEFAULT 'open' NOT NULL,
	"opening_float_cents" integer DEFAULT 0 NOT NULL,
	"cash_sales_cents" integer DEFAULT 0 NOT NULL,
	"cash_inflows_cents" integer DEFAULT 0 NOT NULL,
	"cash_refunds_cents" integer DEFAULT 0 NOT NULL,
	"cash_outflows_cents" integer DEFAULT 0 NOT NULL,
	"expected_cash_cents" integer DEFAULT 0 NOT NULL,
	"actual_cash_cents" integer,
	"variance_cents" integer,
	"variance_reason" text,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"approved_by_user_id" uuid,
	CONSTRAINT "cash_shifts_id_tenant_unique" UNIQUE("id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "operational_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"category" varchar(80) NOT NULL,
	"description" text NOT NULL,
	"payee" varchar(160),
	"amount_cents" integer NOT NULL,
	"payment_method" varchar(32) DEFAULT 'mpesa' NOT NULL,
	"reference_number" varchar(80),
	"expense_date" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "finance_expense_status" DEFAULT 'pending_approval' NOT NULL,
	"submitted_by_user_id" uuid NOT NULL,
	"approved_by_user_id" uuid,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cash_registers" ADD CONSTRAINT "cash_registers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_registers" ADD CONSTRAINT "cr_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shift_movements" ADD CONSTRAINT "cash_shift_movements_recorded_by_user_id_users_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shift_movements" ADD CONSTRAINT "csm_shift_tenant_fk" FOREIGN KEY ("shift_id","tenant_id") REFERENCES "public"."cash_shifts"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_cashier_id_users_id_fk" FOREIGN KEY ("cashier_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cs_register_tenant_fk" FOREIGN KEY ("register_id","tenant_id") REFERENCES "public"."cash_registers"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cs_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operational_expenses" ADD CONSTRAINT "operational_expenses_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operational_expenses" ADD CONSTRAINT "operational_expenses_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operational_expenses" ADD CONSTRAINT "op_expenses_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "csm_shift_idx" ON "cash_shift_movements" USING btree ("tenant_id","shift_id");--> statement-breakpoint
CREATE INDEX "cash_shifts_tenant_branch_status_idx" ON "cash_shifts" USING btree ("tenant_id","branch_id","status");--> statement-breakpoint
CREATE INDEX "op_expenses_tenant_branch_idx" ON "operational_expenses" USING btree ("tenant_id","branch_id","expense_date");