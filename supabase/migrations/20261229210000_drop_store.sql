-- The app now reads products through Instant, so nothing in the code uses the Shopify connection any more.
-- Removes the store table and the encrypted Shopify keys in it.
-- Deleting the store rows also deletes the old generated_image rows that belong to them (ON DELETE CASCADE).
-- Images of Instant products have no store_id and are not touched. Files in Storage are not deleted.

DELETE FROM "public"."store";

ALTER TABLE "public"."generated_image"
  DROP CONSTRAINT "generated_image_store_id_fkey";

DROP TABLE "public"."store";
