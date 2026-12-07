-- BA-213: check generated images against the image rules on the approval page.
-- The rules need the image's width, height and file size. They are saved when the file is generated, and again on
-- "Generate again", which puts a new file on the same row.
-- Existing rows stay NULL, because their size is not known; the approval page shows them as "Not checked".
-- No data is deleted.

ALTER TABLE "public"."generated_image"
  ADD COLUMN "width" integer,
  ADD COLUMN "height" integer,
  ADD COLUMN "file_size" integer;
