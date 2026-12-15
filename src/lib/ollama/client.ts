/**
 * Asks a local Ollama vision model whether a product image has promotional text, a watermark or an added logo.
 * A proof of concept: it only runs where OLLAMA_URL is set, e.g. on a developer's own machine.
 */

import "server-only";
import sharp from "sharp";

export const OVERLAY_CHECKS = ["promotionalOverlay", "watermark", "addedLogo"] as const;
export type OverlayCheck = (typeof OVERLAY_CHECKS)[number];

export type OverlayFinding = { found: boolean; evidence: string };
export type OverlayResult = Record<OverlayCheck, OverlayFinding>;

/** Thrown when Ollama cannot be reached or cannot run the model, so the page can say how to fix it. */
export class OllamaUnavailableError extends Error {}

// Tested 14/12 on 18 images: it found every Photoroom watermark, an added logo and promotional text, and passed text
// printed on the product. About 6 GB, so it cannot run on Vercel.
const DEFAULT_MODEL = "qwen2.5vl:7b";

// The first call loads the model into memory, which can take much longer than the 5–12 s of a warm call.
const REQUEST_TIMEOUT_MS = 120_000;

// Big enough for faint watermarks, small enough to keep a call at a few seconds.
const MAX_SIDE = 1024;

const PROMPT = `You check product photos for Google Merchant Center. Look at the whole image, including faint, small, repeated or semi-transparent marks.

Answer three questions about things ADDED ON TOP of the photo afterwards:
- promotionalOverlay: added promotional text, badges, prices, discounts, "SALE", "NEW", "Free shipping", calls to action.
- watermark: a watermark, e.g. a faint or repeated name or logo across the image (such as "Photoroom" or a shop name).
- addedLogo: a brand, shop or manufacturer logo placed on top of the photo.

Do NOT count text or logos that are printed on the product itself or its packaging (for example a logo on a cap, a print on a T-shirt). Those are allowed.
For each answer, give "found" and short "evidence" saying what you see and where.`;

const FINDING_SCHEMA = {
  type: "object",
  properties: { found: { type: "boolean" }, evidence: { type: "string" } },
  required: ["found", "evidence"],
};
const ANSWER_SCHEMA = {
  type: "object",
  properties: Object.fromEntries(OVERLAY_CHECKS.map((check) => [check, FINDING_SCHEMA])),
  required: OVERLAY_CHECKS,
};

/** The Ollama address, or null when the check is turned off. Set OLLAMA_URL=http://localhost:11434 to turn it on. */
function getOllamaUrl(): string | null {
  return process.env.OLLAMA_URL?.trim() || null;
}

/** The model that answers. qwen2.5vl:7b unless OLLAMA_MODEL names another one. */
export function ollamaModel(): string {
  return process.env.OLLAMA_MODEL?.trim() || DEFAULT_MODEL;
}

/** True when OLLAMA_URL is set, so the overview and the product page show the overlay check. */
export function isOllamaConfigured(): boolean {
  return getOllamaUrl() !== null;
}

/**
 * Sends one image to Ollama and returns its answer for each overlay check. Throws OllamaUnavailableError when Ollama
 * is off, not running or lacks the model, and Error when the model answers with something else than the expected JSON.
 */
export async function checkImageOverlays(image: Blob): Promise<OverlayResult> {
  const baseUrl = getOllamaUrl();
  if (!baseUrl) throw new OllamaUnavailableError("OLLAMA_URL is not set.");

  // Flattened onto white, because a transparent PNG would otherwise reach the model on black.
  const jpeg = await sharp(Buffer.from(await image.arrayBuffer()))
    .flatten({ background: "#ffffff" })
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: ollamaModel(),
        stream: false,
        // Ollama limits the answer to this JSON schema, so it can be parsed.
        format: ANSWER_SCHEMA,
        // The same image should get the same answer.
        options: { temperature: 0 },
        messages: [{ role: "user", content: PROMPT, images: [jpeg.toString("base64")] }],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (e) {
    throw new OllamaUnavailableError(`Ollama did not answer at ${baseUrl}`, { cause: e });
  }
  // E.g. 404 when the model is not downloaded. Every image would fail the same way, so it counts as unavailable.
  if (!res.ok) throw new OllamaUnavailableError(`Ollama answered ${res.status}: ${await res.text()}`);

  const body: unknown = await res.json();
  const content = isRecord(body) && isRecord(body.message) ? body.message.content : undefined;
  if (typeof content !== "string") throw new Error("Ollama sent no message.");
  return parseAnswer(JSON.parse(content));
}

/** Checks every value: the format option makes valid JSON likely, not certain. */
function parseAnswer(answer: unknown): OverlayResult {
  if (!isRecord(answer)) throw new Error("The model's answer is not an object.");
  const entries = OVERLAY_CHECKS.map((check) => {
    const finding = answer[check];
    if (!isRecord(finding) || typeof finding.found !== "boolean") {
      throw new Error(`The model's answer has no valid "${check}".`);
    }
    const evidence = typeof finding.evidence === "string" ? finding.evidence.trim() : "";
    return [check, { found: finding.found, evidence }] as const;
  });
  return Object.fromEntries(entries) as OverlayResult;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
