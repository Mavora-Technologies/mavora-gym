CREATE TYPE "public"."assignment_status" AS ENUM('active', 'completed', 'transferred', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."commission_status" AS ENUM('pending', 'approved', 'paid', 'voided');--> statement-breakpoint
CREATE TYPE "public"."pt_package_status" AS ENUM('pending', 'active', 'completed', 'expired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."pt_session_status" AS ENUM('scheduled', 'completed', 'cancelled', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."workout_plan_status" AS ENUM('active', 'completed', 'paused', 'archived');--> statement-breakpoint
CREATE TABLE "exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" varchar(140) NOT NULL,
	"category" varchar(64) NOT NULL,
	"muscle_group" varchar(80) NOT NULL,
	"equipment_required" varchar(120),
	"difficulty" varchar(32) DEFAULT 'intermediate' NOT NULL,
	"instructions" text NOT NULL,
	"media_url" text,
	"safety_notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exercises_id_tenant_unique" UNIQUE("id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "fitness_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"trainer_id" uuid,
	"assessed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"weight_kg" numeric(6, 2),
	"height_cm" numeric(5, 2),
	"bmi" numeric(5, 2),
	"body_fat_percent" numeric(5, 2),
	"chest_cm" numeric(5, 2),
	"waist_cm" numeric(5, 2),
	"hips_cm" numeric(5, 2),
	"strength_notes" text,
	"endurance_notes" text,
	"flexibility_notes" text,
	"fitness_goals" text,
	"progress_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trainer_availability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"trainer_id" uuid NOT NULL,
	"day_of_week" varchar(12) NOT NULL,
	"start_time" varchar(10) NOT NULL,
	"end_time" varchar(10) NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trainer_avail_tenant_trainer_day_unique" UNIQUE("tenant_id","trainer_id","day_of_week")
);
--> statement-breakpoint
CREATE TABLE "trainer_commissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"trainer_id" uuid NOT NULL,
	"session_id" uuid,
	"package_id" uuid,
	"source_type" varchar(40) DEFAULT 'pt_session' NOT NULL,
	"basis_amount_cents" integer NOT NULL,
	"commission_rate_percent" integer NOT NULL,
	"commission_amount_cents" integer NOT NULL,
	"status" "commission_status" DEFAULT 'pending' NOT NULL,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trainer_member_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"trainer_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"assigned_by_user_id" uuid,
	"goal_summary" text,
	"status" "assignment_status" DEFAULT 'active' NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "training_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"trainer_id" uuid NOT NULL,
	"sale_id" uuid,
	"package_name" varchar(140) NOT NULL,
	"total_sessions" integer NOT NULL,
	"completed_sessions" integer DEFAULT 0 NOT NULL,
	"price_cents" integer NOT NULL,
	"payment_status" varchar(24) DEFAULT 'unpaid' NOT NULL,
	"status" "pt_package_status" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_packages_id_tenant_unique" UNIQUE("id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "training_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"trainer_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"package_id" uuid,
	"session_type" varchar(40) DEFAULT 'one_on_one' NOT NULL,
	"scheduled_start" timestamp with time zone NOT NULL,
	"scheduled_end" timestamp with time zone NOT NULL,
	"fee_cents" integer DEFAULT 0 NOT NULL,
	"status" "pt_session_status" DEFAULT 'scheduled' NOT NULL,
	"notes" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_sessions_id_tenant_unique" UNIQUE("id","tenant_id")
);
--> statement-breakpoint
CREATE TABLE "workout_plan_exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"workout_plan_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"day_label" varchar(64) DEFAULT 'Day 1' NOT NULL,
	"sort_order" integer DEFAULT 1 NOT NULL,
	"sets" integer DEFAULT 3 NOT NULL,
	"reps" varchar(40) DEFAULT '10-12' NOT NULL,
	"weight_kg" varchar(32),
	"duration_minutes" integer,
	"rest_seconds" integer DEFAULT 60 NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "workout_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"trainer_id" uuid,
	"title" varchar(160) NOT NULL,
	"category" varchar(64) DEFAULT 'strength' NOT NULL,
	"goal" text,
	"weekly_schedule" varchar(120) DEFAULT 'Mon, Wed, Fri',
	"start_date" timestamp with time zone DEFAULT now() NOT NULL,
	"end_date" timestamp with time zone,
	"status" "workout_plan_status" DEFAULT 'active' NOT NULL,
	"trainer_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workout_plans_id_tenant_unique" UNIQUE("id","tenant_id")
);
--> statement-breakpoint
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitness_assessments" ADD CONSTRAINT "fitness_assessments_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fitness_assessments" ADD CONSTRAINT "fitness_assessments_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_availability" ADD CONSTRAINT "trainer_avail_trainer_tenant_fk" FOREIGN KEY ("trainer_id","tenant_id") REFERENCES "public"."trainers"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_availability" ADD CONSTRAINT "trainer_avail_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_commissions" ADD CONSTRAINT "trainer_commissions_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_commissions" ADD CONSTRAINT "trainer_commissions_trainer_tenant_fk" FOREIGN KEY ("trainer_id","tenant_id") REFERENCES "public"."trainers"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_commissions" ADD CONSTRAINT "trainer_commissions_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_member_assignments" ADD CONSTRAINT "trainer_member_assignments_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_member_assignments" ADD CONSTRAINT "trainer_assignments_trainer_tenant_fk" FOREIGN KEY ("trainer_id","tenant_id") REFERENCES "public"."trainers"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_member_assignments" ADD CONSTRAINT "trainer_assignments_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainer_member_assignments" ADD CONSTRAINT "trainer_assignments_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_packages" ADD CONSTRAINT "training_packages_trainer_tenant_fk" FOREIGN KEY ("trainer_id","tenant_id") REFERENCES "public"."trainers"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_packages" ADD CONSTRAINT "training_packages_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_packages" ADD CONSTRAINT "training_packages_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_trainer_tenant_fk" FOREIGN KEY ("trainer_id","tenant_id") REFERENCES "public"."trainers"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_plan_exercises" ADD CONSTRAINT "wpe_plan_tenant_fk" FOREIGN KEY ("workout_plan_id","tenant_id") REFERENCES "public"."workout_plans"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_plan_exercises" ADD CONSTRAINT "wpe_exercise_tenant_fk" FOREIGN KEY ("exercise_id","tenant_id") REFERENCES "public"."exercises"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_plans" ADD CONSTRAINT "workout_plans_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workout_plans" ADD CONSTRAINT "workout_plans_branch_tenant_fk" FOREIGN KEY ("branch_id","tenant_id") REFERENCES "public"."branches"("id","tenant_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercises_tenant_category_idx" ON "exercises" USING btree ("tenant_id","category");--> statement-breakpoint
CREATE INDEX "fitness_assessments_tenant_member_idx" ON "fitness_assessments" USING btree ("tenant_id","member_id","assessed_at");--> statement-breakpoint
CREATE INDEX "trainer_commissions_tenant_trainer_status_idx" ON "trainer_commissions" USING btree ("tenant_id","trainer_id","status");--> statement-breakpoint
CREATE INDEX "trainer_assignments_tenant_trainer_idx" ON "trainer_member_assignments" USING btree ("tenant_id","trainer_id","status");--> statement-breakpoint
CREATE INDEX "trainer_assignments_tenant_member_idx" ON "trainer_member_assignments" USING btree ("tenant_id","member_id","status");--> statement-breakpoint
CREATE INDEX "training_packages_tenant_member_idx" ON "training_packages" USING btree ("tenant_id","member_id");--> statement-breakpoint
CREATE INDEX "training_packages_tenant_trainer_idx" ON "training_packages" USING btree ("tenant_id","trainer_id");--> statement-breakpoint
CREATE INDEX "training_sessions_tenant_trainer_start_idx" ON "training_sessions" USING btree ("tenant_id","trainer_id","scheduled_start");--> statement-breakpoint
CREATE INDEX "training_sessions_tenant_member_start_idx" ON "training_sessions" USING btree ("tenant_id","member_id","scheduled_start");--> statement-breakpoint
CREATE INDEX "workout_plan_exercises_plan_idx" ON "workout_plan_exercises" USING btree ("tenant_id","workout_plan_id");--> statement-breakpoint
CREATE INDEX "workout_plans_tenant_member_idx" ON "workout_plans" USING btree ("tenant_id","member_id","status");