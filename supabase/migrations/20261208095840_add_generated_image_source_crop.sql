-- BA-215: the user can crop the source image in the generate dialog, so only part of it is sent to Photoroom.
-- The crop is saved on the row, so "Generate again" uses the same part of the same source.
-- Shares (0-1) of the source's width and height: {"x", "y", "width", "height"}. NULL means the whole image.
-- Existing rows stay NULL, because they were generated from the whole image. No data is deleted.

ALTER TABLE "public"."generated_image"
  ADD COLUMN "source_crop" jsonb;
