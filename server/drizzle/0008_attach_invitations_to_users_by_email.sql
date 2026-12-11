-- Invitations made before an invitation was matched to the user with the same email: put
-- them in that user's account. Both emails are stored lower-cased.
UPDATE "invitations"
SET "user_id" = "users"."id"
FROM "users"
WHERE "users"."email" = "invitations"."email"
  AND "invitations"."user_id" IS NULL;
