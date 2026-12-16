CREATE TYPE "public"."access_decision" AS ENUM('ACCESS_GRANTED', 'MEMBERSHIP_EXPIRED', 'MEMBERSHIP_FROZEN', 'MEMBERSHIP_SUSPENDED', 'OUTSTANDING_PAYMENT_RESTRICTION', 'UNAUTHORIZED_BRANCH', 'OUTSIDE_PERMITTED_HOURS', 'MEMBERSHIP_NOT_YET_ACTIVE', 'INVALID_QR_CODE', 'DUPLICATE_ENTRY_ATTEMPT', 'MANUAL_REVIEW_REQUIRED');--> statement-breakpoint
CREATE TYPE "public"."access_device_status" AS ENUM('unconfigured', 'active', 'offline', 'maintenance');--> statement-breakpoint
CREATE TYPE "public"."access_device_type" AS ENUM('qr_scanner', 'turnstile', 'smart_door', 'rfid_reader', 'biometric_reader');--> statement-breakpoint
CREATE TABLE "access_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"device_code" varchar(48) NOT NULL,
	"device_type" "access_device_type" DEFAULT 'qr_scanner' NOT NULL,
	"protocol" varchar(48) DEFAULT 'hid_keyboard' NOT NULL,
	"endpoint_url" text,
	"status" "access_device_status" DEFAULT 'unconfigured' NOT NULL,
	"last_heartbeat_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_devices_id_tenant_unique" UNIQUE("id","tenant_id"),
	CONSTRAINT "access_devices_tenant_code_unique" UNIQUE("tenant_id","device_code")
);
--> statement-breakpoint
CREATE TABLE "access_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid,
	"membership_id" uuid,
	"device_id" uuid,
	"attendance_record_id" uuid,
	"presented_token_hash" varchar(128),
	"access_method" varchar(32) DEFAULT 'qr' NOT NULL,
	"decision" "access_decision" NOT NULL,
	"denial_reason" text,
	"processed_by_user_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_events_id_tenant_unique" UNIQUE("id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "access_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"access_event_id" uuid NOT NULL,
	"attendance_record_id" uuid NOT NULL,
	"authorized_by_user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"max_occupancy" integer DEFAULT 120 NOT NULL,
	"duplicate_check_in_window_minutes" integer DEFAULT 15 NOT NULL,
	"auto_reconcile_hours" integer DEFAULT 6 NOT NULL,
	"require_full_payment_for_entry" boolean DEFAULT true NOT NULL,
	"allow_offline_fallback" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_policies_tenant_branch_unique" UNIQUE("tenant_id","branch_id")
);
--> statement-breakpoint
ALTER TABLE "access_devices" ADD CONSTRAINT "access_devices_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_processed_by_user_id_users_id_fk" FOREIGN KEY ("processed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_overrides" ADD CONSTRAINT "access_overrides_authorized_by_user_id_users_id_fk" FOREIGN KEY ("authorized_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_overrides" ADD CONSTRAINT "access_overrides_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_overrides" ADD CONSTRAINT "access_overrides_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_overrides" ADD CONSTRAINT "access_overrides_event_tenant_fk" FOREIGN KEY ("access_event_id","tenant_id") REFERENCES "public"."access_events"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_policies" ADD CONSTRAINT "access_policies_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_devices_tenant_branch_idx" ON "access_devices" USING btree ("tenant_id","branch_id");--> statement-breakpoint
CREATE INDEX "access_events_tenant_branch_occurred_idx" ON "access_events" USING btree ("tenant_id","branch_id","occurred_at");--> statement-breakpoint
CREATE INDEX "access_events_tenant_decision_idx" ON "access_events" USING btree ("tenant_id","decision");--> statement-breakpoint
CREATE INDEX "access_overrides_tenant_branch_idx" ON "access_overrides" USING btree ("tenant_id","branch_id");