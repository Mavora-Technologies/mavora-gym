CREATE TYPE "public"."subscription_payment_status" AS ENUM('unpaid', 'partial', 'paid');--> statement-breakpoint
CREATE TYPE "public"."freeze_status" AS ENUM('pending', 'approved', 'rejected', 'completed', 'cancelled');--> statement-breakpoint
CREATE TABLE "membership_cancellations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"outstanding_balance_cents" integer DEFAULT 0 NOT NULL,
	"refund_eligible_cents" integer DEFAULT 0 NOT NULL,
	"approved_by_user_id" uuid,
	"cancelled_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membership_freezes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"freeze_start_date" timestamp with time zone NOT NULL,
	"freeze_end_date" timestamp with time zone NOT NULL,
	"freeze_days" integer NOT NULL,
	"previous_end_date" timestamp with time zone NOT NULL,
	"revised_end_date" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"status" "freeze_status" DEFAULT 'approved' NOT NULL,
	"requested_by_user_id" uuid,
	"approved_by_user_id" uuid,
	"resumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membership_plan_branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_branches_unique" UNIQUE("tenant_id","plan_id","branch_id")
);
--> statement-breakpoint
CREATE TABLE "membership_renewals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"previous_membership_id" uuid NOT NULL,
	"new_membership_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"sale_id" uuid,
	"renewal_amount_cents" integer NOT NULL,
	"renewed_by_user_id" uuid,
	"renewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "membership_plans" ADD COLUMN "plan_code" varchar(40);--> statement-breakpoint
ALTER TABLE "membership_plans" ADD COLUMN "max_freeze_count" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_plans" ADD COLUMN "allow_all_branches" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_plans" ADD COLUMN "access_start_time" varchar(10) DEFAULT '05:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_plans" ADD COLUMN "access_end_time" varchar(10) DEFAULT '22:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_plans" ADD COLUMN "access_days" varchar(64) DEFAULT 'mon,tue,wed,thu,fri,sat,sun' NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_plans" ADD COLUMN "guest_passes_included" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_plans" ADD COLUMN "cancellation_policy" text;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "previous_membership_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "sale_id" uuid;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "activated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "total_due_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "payment_status" "subscription_payment_status" DEFAULT 'unpaid' NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "created_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "membership_cancellations" ADD CONSTRAINT "membership_cancellations_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_cancellations" ADD CONSTRAINT "cancellations_membership_tenant_fk" FOREIGN KEY ("membership_id","tenant_id") REFERENCES "public"."memberships"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_cancellations" ADD CONSTRAINT "cancellations_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_freezes" ADD CONSTRAINT "membership_freezes_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_freezes" ADD CONSTRAINT "membership_freezes_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_freezes" ADD CONSTRAINT "freezes_membership_tenant_fk" FOREIGN KEY ("membership_id","tenant_id") REFERENCES "public"."memberships"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_freezes" ADD CONSTRAINT "freezes_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_plan_branches" ADD CONSTRAINT "plan_branches_plan_tenant_fk" FOREIGN KEY ("plan_id","tenant_id") REFERENCES "public"."membership_plans"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_plan_branches" ADD CONSTRAINT "plan_branches_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_renewals" ADD CONSTRAINT "membership_renewals_renewed_by_user_id_users_id_fk" FOREIGN KEY ("renewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_renewals" ADD CONSTRAINT "renewals_prev_membership_fk" FOREIGN KEY ("previous_membership_id","tenant_id") REFERENCES "public"."memberships"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_renewals" ADD CONSTRAINT "renewals_new_membership_fk" FOREIGN KEY ("new_membership_id","tenant_id") REFERENCES "public"."memberships"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_renewals" ADD CONSTRAINT "renewals_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "membership_cancellations_tenant_membership_idx" ON "membership_cancellations" USING btree ("tenant_id","membership_id");--> statement-breakpoint
CREATE INDEX "membership_freezes_tenant_membership_idx" ON "membership_freezes" USING btree ("tenant_id","membership_id");--> statement-breakpoint
CREATE INDEX "membership_renewals_tenant_member_idx" ON "membership_renewals" USING btree ("tenant_id","member_id");--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;