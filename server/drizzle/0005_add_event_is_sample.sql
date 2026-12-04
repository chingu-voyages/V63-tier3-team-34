ALTER TABLE "events" ADD COLUMN "is_sample" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Written by hand: mark the sample events that the seed created before this column existed.
-- They are recognised by the title and picture of the sample set (src/db/sample-events.ts).
UPDATE "events" SET "is_sample" = true
WHERE ("title", "image_url") IN (
  ('Team Offsite', 'https://images.unsplash.com/photo-1517457373958-b7bdd4587205?w=600'),
  ('Annual Holiday Gala', 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=600'),
  ('Product Launch', 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600'),
  ('Community Meetup', 'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?w=600'),
  ('Marketing Workshop', 'https://images.unsplash.com/photo-1552664730-d307ca884978?w=600'),
  ('Summer Networking Event', 'https://images.unsplash.com/photo-1511578314322-379afb476865?w=600'),
  ('Design Team Meeting', 'https://images.unsplash.com/photo-1521737711867-e3b97375f902?w=600'),
  ('Spring Gala', 'https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?w=600'),
  ('Tech Innovation Summit', 'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?w=600'),
  ('Company Game Night', 'https://images.unsplash.com/photo-1511882150382-421056c89033?w=600'),
  ('Leadership Conference', 'https://images.unsplash.com/photo-1505373877841-8d25f7d46678?w=600'),
  ('Holiday Volunteer Day', 'https://images.unsplash.com/photo-1531206715517-5c0ba140b2b8?w=600'),
  ('Photography Workshop', 'https://images.unsplash.com/photo-1452587925148-ce544e77e70d?w=600'),
  ('Customer Appreciation Dinner', 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600'),
  ('Startup Pitch Competition', 'https://images.unsplash.com/photo-1559223607-a43c990c692c?w=600'),
  ('Winter Team Retreat', 'https://images.unsplash.com/photo-1510798831971-661eb04b3739?w=600'),
  ('UX Design Showcase', 'https://images.unsplash.com/photo-1531058020387-3be344556be6?w=600'),
  ('Charity Fundraiser', 'https://images.unsplash.com/photo-1507504031003-b417219a0fde?w=600'),
  ('Developer Networking Night', 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=600'),
  ('New Year''s Celebration', 'https://images.unsplash.com/photo-1467810563316-b5476525c0f9?w=600')
);
