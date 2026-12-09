-- Instant migration, step 4: Approve uploads the image to the organization's media library in Instant and attaches it
-- to the product. Instant's id for the uploaded media is saved, like shopify_media_id was for Shopify: an approved
-- image without it was not uploaded, so the approval page offers Retry.
-- Adds a nullable column and replaces two checks so they cover both shops. No data is changed or deleted.

ALTER TABLE "public"."generated_image"
  -- Instant's media id for the uploaded image. Null until the upload succeeds.
  ADD COLUMN "instant_media_id" uuid,

  -- An image is uploaded to one shop at most.
  ADD CONSTRAINT "generated_image_one_media_id_check"
    CHECK ("shopify_media_id" IS NULL OR "instant_media_id" IS NULL),

  -- uploaded_at is set together with a media id, from either shop. Replaces the check that only knew Shopify.
  DROP CONSTRAINT "generated_image_upload_columns_together_check",
  ADD CONSTRAINT "generated_image_upload_columns_together_check"
    CHECK (("uploaded_at" IS NULL) = ("shopify_media_id" IS NULL AND "instant_media_id" IS NULL)),

  -- Only approved images may be in the shop. Replaces the check that only knew Shopify.
  DROP CONSTRAINT "generated_image_uploaded_only_if_approved_check",
  ADD CONSTRAINT "generated_image_uploaded_only_if_approved_check"
    CHECK (("shopify_media_id" IS NULL AND "instant_media_id" IS NULL) OR "status" = 'approved');
