-- BA-208: flag packshots whose product colour drifted from the source image.
-- Ghost Mannequin redraws the product, so its colour can change. After generating, the app compares the product's
-- average colour in the source image and the packshot (CIEDE2000) and stores the result here.
-- NULL means not checked: other image types, rows from before this migration, or a check that failed. No data is deleted.

ALTER TABLE "public"."generated_image"
  ADD COLUMN "color_difference" real;
