-- BA-XXX: in the generate dialog the user can pick a lifestyle style for one run only, instead of the organization's
-- saved style. The choice is saved on the image, so "Generate again" uses the same style.
-- Adds a nullable column. No data is changed or deleted; existing images keep using the organization's style.

ALTER TABLE "public"."generated_image"
  -- Null: use the organization's saved style. '': no style, picked on purpose. Otherwise a lifestyle style id, checked
  -- in the app (isLifestyleStyle), like the type column, so a style can be removed without breaking old rows.
  ADD COLUMN "lifestyle_style_override" text;
