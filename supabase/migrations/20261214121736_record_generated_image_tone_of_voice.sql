-- BA-XXX: the approval card shows which visual tone of voice a lifestyle image was made with, and "Generate again"
-- uses the same style. So the column added for a one-off style now records the style that was used, every time.
-- Renames a column and adds a nullable one. No data is deleted. Rows that followed the organization's style have null,
-- which now means "not recorded": their card shows no tone of voice, and "Generate again" uses the saved style.

-- Null: not recorded (not a lifestyle image, or made before this). '': made with no style. Otherwise the lifestyle
-- style id it was made with, checked in the app (isLifestyleStyle) like the type column.
ALTER TABLE "public"."generated_image"
  RENAME COLUMN "lifestyle_style_override" TO "lifestyle_style";

ALTER TABLE "public"."generated_image"
  -- Whether the organization's own details were added to the prompt. Null when lifestyle_style is null.
  ADD COLUMN "used_own_details" boolean;
