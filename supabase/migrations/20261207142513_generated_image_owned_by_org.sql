-- Instant migration: a generated image of an Instant product belongs to the Clerk organization, not to a store row.
-- The store table holds a Shopify connection, and an organization that reads its products from Instant has none.
-- Existing rows all have a store and a Shopify product, so they pass both new checks. No data is changed or deleted.

ALTER TABLE "public"."generated_image"
  -- Null for an Instant row. Shopify rows keep it.
  ALTER COLUMN "store_id"           DROP NOT NULL,
  ALTER COLUMN "shopify_product_id" DROP NOT NULL,
  -- The owner of an Instant row. Every query on it filters by this, like the other customer tables.
  ADD COLUMN "auth_org_id"        text,
  -- Instant's product id. Its own column, so shopify_product_id never holds something that is not a Shopify id.
  ADD COLUMN "instant_product_id" uuid,

  -- Exactly one kind of owner: a store with a Shopify product, or an organization with an Instant product.
  ADD CONSTRAINT "generated_image_one_owner_check" CHECK (
    ("store_id" IS NOT NULL AND "shopify_product_id" IS NOT NULL
      AND "auth_org_id" IS NULL AND "instant_product_id" IS NULL)
    OR ("store_id" IS NULL AND "shopify_product_id" IS NULL
      AND "auth_org_id" IS NOT NULL AND "instant_product_id" IS NOT NULL)
  ),

  -- An Instant image's URL is signed and expires after 30 minutes, so only its media id is saved.
  -- The new third case is that: an id without a URL and without an uploaded file.
  DROP CONSTRAINT "generated_image_one_source_check",
  ADD CONSTRAINT "generated_image_one_source_check" CHECK (
    ("source_image_id" IS NOT NULL AND "source_image_url" IS NOT NULL AND "source_storage_path" IS NULL)
    OR ("source_image_id" IS NULL AND "source_image_url" IS NULL AND "source_storage_path" IS NOT NULL)
    OR ("source_image_id" IS NOT NULL AND "source_image_url" IS NULL AND "source_storage_path" IS NULL)
  );

CREATE INDEX "generated_image_auth_org_id_instant_product_id_idx"
  ON "public"."generated_image" ("auth_org_id", "instant_product_id");
