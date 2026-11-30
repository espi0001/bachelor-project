-- BA-XXX: the lifestyle style the store picked in Settings (e.g. 'scandinavian'). The prompts for each style
-- live in the code (src/lib/photoroom/lifestyle-styles.ts), so their wording can change without a migration.
-- No CHECK constraint for the same reason: the code ignores an id it does not know.
-- NULL means no style is chosen, and only the visual tone of voice (or the default prompt) is used.

ALTER TABLE "public"."store"
  ADD COLUMN "lifestyle_style" text;
