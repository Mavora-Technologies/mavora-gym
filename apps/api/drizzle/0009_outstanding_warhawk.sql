CREATE TYPE "public"."crm_ticket_status" AS ENUM('open', 'in_progress', 'resolved', 'closed');--> statement-breakpoint
CREATE TYPE "public"."crm_ticket_type" AS ENUM('feedback', 'complaint', 'enquiry', 'follow_up');--> statement-breakpoint
CREATE TYPE "public"."gym_notification_channel" AS ENUM('in_app', 'sms', 'email', 'whatsapp');--> statement-breakpoint
CREATE TYPE "public"."gym_notification_status" AS ENUM('queued', 'sent', 'failed', 'read');--> statement-breakpoint
CREATE TABLE "gym_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid,
	"recipient_name" varchar(140) NOT NULL,
	"recipient_destination" varchar(160) NOT NULL,
	"channel" "gym_notification_channel" DEFAULT 'in_app' NOT NULL,
	"event_key" varchar(80) NOT NULL,
	"title" varchar(160) NOT NULL,
	"message" text NOT NULL,
	"status" "gym_notification_status" DEFAULT 'sent' NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_crm_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid,
	"member_name" varchar(140) NOT NULL,
	"member_contact" varchar(140),
	"ticket_type" "crm_ticket_type" DEFAULT 'feedback' NOT NULL,
	"subject" varchar(160) NOT NULL,
	"details" text NOT NULL,
	"rating" integer,
	"status" "crm_ticket_status" DEFAULT 'open' NOT NULL,
	"assigned_to_user_id" uuid,
	"created_by_user_id" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"referrer_member_name" varchar(140) NOT NULL,
	"referred_name" varchar(140) NOT NULL,
	"referred_phone" varchar(60),
	"status" varchar(40) DEFAULT 'pending' NOT NULL,
	"reward_note" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_retention_followups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_ref" varchar(140) NOT NULL,
	"risk_reason" varchar(120) NOT NULL,
	"action_plan" text NOT NULL,
	"status" varchar(40) DEFAULT 'pending' NOT NULL,
	"assigned_to_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mrf_tenant_branch_member_reason_unique" UNIQUE("tenant_id","branch_id","member_ref","risk_reason")
);
--> statement-breakpoint
ALTER TABLE "gym_notifications" ADD CONSTRAINT "gym_notifications_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_crm_tickets" ADD CONSTRAINT "member_crm_tickets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_crm_tickets" ADD CONSTRAINT "member_crm_tickets_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_crm_tickets" ADD CONSTRAINT "member_crm_tickets_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_crm_tickets" ADD CONSTRAINT "mct_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_referrals" ADD CONSTRAINT "mr_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_retention_followups" ADD CONSTRAINT "member_retention_followups_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_retention_followups" ADD CONSTRAINT "mrf_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gn_tenant_branch_created_idx" ON "gym_notifications" USING btree ("tenant_id","branch_id","created_at");--> statement-breakpoint
CREATE INDEX "mct_tenant_branch_status_idx" ON "member_crm_tickets" USING btree ("tenant_id","branch_id","status");--> statement-breakpoint
CREATE INDEX "mr_tenant_branch_idx" ON "member_referrals" USING btree ("tenant_id","branch_id");