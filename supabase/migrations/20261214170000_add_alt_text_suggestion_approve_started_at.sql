-- Alt text on the approval page: Approve claims the draft before it saves the text in Instant, so a Reject or Generate
-- again from another tab cannot act on it meanwhile. The claim expires, so a request that was cut off can be approved
-- again (the same pattern as generated_image.upload_started_at).
-- Adds a nullable column. No data is changed or deleted.

ALTER TABLE "public"."alt_text_suggestion"
  -- When Approve started saving the draft in Instant. Null when no approval is running. A draft whose claim is older
  -- than the timeout in the app (ALT_TEXT_APPROVE_TIMEOUT) counts as free again: that request died.
  ADD COLUMN "approve_started_at" timestamp with time zone;
