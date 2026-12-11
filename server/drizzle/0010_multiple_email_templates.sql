-- A host can now have several templates: the primary key moves from the host to an id of the
-- template's own. Written by hand, so that the template a host already has is kept: it gets an
-- id and the name "My template".
ALTER TABLE "email_templates" DROP CONSTRAINT "email_templates_pkey";--> statement-breakpoint
ALTER TABLE "email_templates" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "email_templates" ADD COLUMN "name" text DEFAULT 'My template' NOT NULL;--> statement-breakpoint
ALTER TABLE "email_templates" ALTER COLUMN "name" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_template_id_email_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."email_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_templates_user_id_idx" ON "email_templates" USING btree ("user_id");
