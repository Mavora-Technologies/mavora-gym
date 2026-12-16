CREATE TABLE "member_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"document_type" varchar(64) NOT NULL,
	"title" varchar(160) NOT NULL,
	"file_url" text NOT NULL,
	"uploaded_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_emergency_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"full_name" varchar(140) NOT NULL,
	"relationship" varchar(64) NOT NULL,
	"phone" varchar(40) NOT NULL,
	"email" varchar(180),
	"is_primary" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"author_user_id" uuid,
	"category" varchar(48) DEFAULT 'general' NOT NULL,
	"content" text NOT NULL,
	"is_restricted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "member_documents" ADD CONSTRAINT "member_documents_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_documents" ADD CONSTRAINT "member_documents_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_emergency_contacts" ADD CONSTRAINT "member_emergency_contacts_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_member_tenant_fk" FOREIGN KEY ("member_id","tenant_id") REFERENCES "public"."members"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_documents_tenant_member_idx" ON "member_documents" USING btree ("tenant_id","member_id");--> statement-breakpoint
CREATE INDEX "member_emergency_contacts_tenant_member_idx" ON "member_emergency_contacts" USING btree ("tenant_id","member_id");--> statement-breakpoint
CREATE INDEX "member_notes_tenant_member_idx" ON "member_notes" USING btree ("tenant_id","member_id");