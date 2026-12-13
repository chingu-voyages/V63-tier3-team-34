ALTER TABLE "event_attendees" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "event_attendees" ADD COLUMN "invitation_id" uuid;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "event_attendees" ADD CONSTRAINT "event_attendees_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_attendees" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "event_attendees" ADD CONSTRAINT "event_attendees_invitation_id_unique" UNIQUE("invitation_id");--> statement-breakpoint
ALTER TABLE "event_attendees"
ADD CONSTRAINT "event_attendees_has_identity"
CHECK (
  ("user_id" IS NOT NULL AND "invitation_id" IS NULL)
  OR
  ("user_id" IS NULL AND "invitation_id" IS NOT NULL)
);