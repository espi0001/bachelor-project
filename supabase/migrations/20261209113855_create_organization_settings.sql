-- Instant migration: the lifestyle style and visual tone of voice were saved on the Shopify store row, which an
-- organization that uses Instant does not have. They are the app's own settings for Photoroom, not product data, so
-- they move to a table owned by the Clerk organization, like generated_image and product_image_check.
-- The columns on "store" are left as they are, so nothing is deleted; the code stops reading them.

CREATE TABLE "public"."organization_settings" (
  -- One row per organization, created the first time it saves its settings.
  "auth_org_id"          text                     NOT NULL,
  -- An id from src/lib/photoroom/lifestyle-styles.ts. No CHECK constraint, so the styles can change without a
  -- migration; the code ignores an id it does not know. NULL means no style is chosen.
  "lifestyle_style"      text,
  -- Sent as Photoroom's background.prompt for lifestyle images. NULL means none is written.
  "visual_tone_of_voice" text,
  "updated_at"           timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT "organization_settings_pkey" PRIMARY KEY ("auth_org_id")
);

ALTER TABLE "public"."organization_settings"
  ENABLE ROW LEVEL SECURITY;

-- Copy the settings of organizations that already have a Shopify store, so nobody loses what they wrote.
INSERT INTO "public"."organization_settings" ("auth_org_id", "lifestyle_style", "visual_tone_of_voice")
SELECT "auth_org_id", "lifestyle_style", "visual_tone_of_voice"
FROM "public"."store"
WHERE "auth_org_id" IS NOT NULL
  AND ("lifestyle_style" IS NOT NULL OR "visual_tone_of_voice" IS NOT NULL);
