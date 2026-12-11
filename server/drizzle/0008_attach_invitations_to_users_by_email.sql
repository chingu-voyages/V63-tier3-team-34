-- Invitations made before an invitation was matched to the user with the same email: put
-- them in that user's account. Both emails are stored lower-cased. An invitation that a guest
-- already took into an account by answering it while signed in keeps that account.
UPDATE "invitations"
SET "user_id" = "users"."id"
FROM "users"
WHERE "users"."email" = "invitations"."email"
  AND "invitations"."user_id" IS NULL;
