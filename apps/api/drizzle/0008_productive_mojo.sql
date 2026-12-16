CREATE TYPE "public"."staff_compensation_status" AS ENUM('pending', 'approved', 'paid');--> statement-breakpoint
CREATE TYPE "public"."staff_compensation_type" AS ENUM('salary', 'trainer_commission', 'class_stipend', 'bonus', 'reimbursement');--> statement-breakpoint
CREATE TYPE "public"."gym_equipment_status" AS ENUM('operational', 'under_maintenance', 'damaged', 'out_of_service', 'retired');--> statement-breakpoint
CREATE TYPE "public"."equipment_maintenance_status" AS ENUM('scheduled', 'in_progress', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."equipment_maintenance_type" AS ENUM('preventive', 'repair', 'breakdown', 'inspection');--> statement-breakpoint
CREATE TABLE "equipment_maintenance_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"equipment_id" uuid NOT NULL,
	"maintenance_type" "equipment_maintenance_type" DEFAULT 'preventive' NOT NULL,
	"status" "equipment_maintenance_status" DEFAULT 'scheduled' NOT NULL,
	"summary" text NOT NULL,
	"technician_name" varchar(140),
	"cost_cents" integer DEFAULT 0 NOT NULL,
	"scheduled_for" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"reported_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gym_equipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"facility_id" uuid,
	"name" varchar(140) NOT NULL,
	"asset_tag" varchar(60) NOT NULL,
	"category" varchar(80) NOT NULL,
	"brand" varchar(100),
	"model" varchar(100),
	"serial_number" varchar(120),
	"purchase_cost_cents" integer DEFAULT 0 NOT NULL,
	"purchase_date" timestamp with time zone,
	"warranty_expires_at" timestamp with time zone,
	"last_maintained_at" timestamp with time zone,
	"next_maintenance_due_at" timestamp with time zone,
	"status" "gym_equipment_status" DEFAULT 'operational' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_equipment_id_tenant_unique" UNIQUE("id","tenant_id"),
	CONSTRAINT "gym_equipment_tenant_tag_unique" UNIQUE("tenant_id","asset_tag")
);
--> statement-breakpoint
CREATE TABLE "gym_facilities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"zone_type" varchar(60) DEFAULT 'gym_floor' NOT NULL,
	"capacity" integer DEFAULT 30 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_facilities_id_tenant_unique" UNIQUE("id","tenant_id"),
	CONSTRAINT "gym_facilities_branch_name_unique" UNIQUE("branch_id","name")
);
--> statement-breakpoint
CREATE TABLE "staff_compensation_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"staff_user_id" uuid NOT NULL,
	"compensation_type" "staff_compensation_type" NOT NULL,
	"period_label" varchar(60) NOT NULL,
	"amount_cents" integer NOT NULL,
	"notes" text,
	"status" "staff_compensation_status" DEFAULT 'pending' NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"approved_by_user_id" uuid,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "equipment_maintenance_logs" ADD CONSTRAINT "equipment_maintenance_logs_reported_by_user_id_users_id_fk" FOREIGN KEY ("reported_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment_maintenance_logs" ADD CONSTRAINT "eml_equipment_tenant_fk" FOREIGN KEY ("equipment_id","tenant_id") REFERENCES "public"."gym_equipment"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment_maintenance_logs" ADD CONSTRAINT "eml_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_equipment" ADD CONSTRAINT "ge_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_equipment" ADD CONSTRAINT "ge_facility_tenant_fk" FOREIGN KEY ("facility_id","tenant_id") REFERENCES "public"."gym_facilities"("id","tenant_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_facilities" ADD CONSTRAINT "gym_facilities_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_facilities" ADD CONSTRAINT "gf_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_compensation_records" ADD CONSTRAINT "staff_compensation_records_staff_user_id_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_compensation_records" ADD CONSTRAINT "staff_compensation_records_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_compensation_records" ADD CONSTRAINT "staff_compensation_records_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_compensation_records" ADD CONSTRAINT "scr_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eml_tenant_equipment_idx" ON "equipment_maintenance_logs" USING btree ("tenant_id","equipment_id","status");--> statement-breakpoint
CREATE INDEX "gym_equipment_tenant_branch_status_idx" ON "gym_equipment" USING btree ("tenant_id","branch_id","status");--> statement-breakpoint
CREATE INDEX "gym_facilities_tenant_branch_idx" ON "gym_facilities" USING btree ("tenant_id","branch_id");--> statement-breakpoint
CREATE INDEX "scr_tenant_branch_period_idx" ON "staff_compensation_records" USING btree ("tenant_id","branch_id","period_label");