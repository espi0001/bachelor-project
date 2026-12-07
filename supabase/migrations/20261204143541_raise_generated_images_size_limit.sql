-- Upscale: an upscaled image can be up to 16 times wider and taller than its source. As a PNG it can pass the bucket's 10 MB limit,
-- and the upload would fail. 20 MB is Shopify's own limit per product image, so a larger file could not be approved anyway.
-- Changes only the limit; no data is touched.

UPDATE "storage"."buckets"
SET "file_size_limit" = 20971520 -- 20 MB in bytes.
WHERE "id" = 'generated-images';
