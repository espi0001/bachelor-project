-- No ticket: the user can choose a woman or a man as the AI model for on-model images and lifestyle images of
-- apparel. The row records the choice, so "Generate again" shows the same person.
-- Adds a nullable column. No data is deleted. Existing rows get null, which "Generate again" reads as the default
-- (a woman).

ALTER TABLE "public"."generated_image"
  -- Null: not recorded (the image shows no model, or was made before this). Otherwise 'female' or 'male'.
  ADD COLUMN "model_gender" text,
  ADD CONSTRAINT "generated_image_model_gender_check" CHECK ("model_gender" IN ('female', 'male'));
