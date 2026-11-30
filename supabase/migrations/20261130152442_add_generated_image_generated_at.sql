-- BA-XXX: show on the approval page when each image was generated.
-- "Generate again" puts a new file on the same row, so created_at (when the row was made, and what the page sorts by)
-- no longer says when the file shown was generated. generated_at is set again on every regenerate.
-- Existing rows get their created_at, since none can be told apart from the first generation. No data is deleted.

ALTER TABLE "public"."generated_image"
  ADD COLUMN "generated_at" timestamp with time zone NOT NULL DEFAULT now();

UPDATE "public"."generated_image"
SET "generated_at" = "created_at";
