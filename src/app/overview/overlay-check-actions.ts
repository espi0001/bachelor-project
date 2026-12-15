'use server';
/**
 * Server actions for the overview's overlay check: find the main images the local AI model has not checked yet, and
 * check one product's main image. The browser calls the second one product by product, so no request runs long.
 */

import { auth } from "@clerk/nextjs/server";
import { getStoredImageChecks } from "@/lib/instant/image-check";
import { downloadProductImage } from "@/lib/instant/images";
import { InstantApiError } from "@/lib/instant/client";
import { getProductImages } from "@/lib/instant/products";
import { isInstantProductId } from "@/lib/instant/product-id";
import { checkImageOverlays, isOllamaConfigured, ollamaModel, OllamaUnavailableError } from "@/lib/ollama/client";
import { getStoredOverlayCheck, getStoredOverlayChecks, saveOverlayCheck } from "@/lib/ollama/stored-checks";

export type BeginOverlayCheckResult = { ok: true; productIds: string[] } | { ok: false; error: string };

/**
 * A step either went on, or must stop the whole run (`ok: false`), e.g. when Ollama is not running. `outcome` says
 * whether the image was checked, had nothing to check (no image, or already answered), or failed on its own.
 */
export type OverlayCheckStepResult =
  | { ok: true; outcome: "checked" | "nothing-to-check" | "failed" }
  | { ok: false; error: string };

const OLLAMA_UNAVAILABLE = "Ollama could not check the image. Start it with `ollama serve` and download the model with `ollama pull qwen2.5vl:7b`.";

/**
 * The products whose main image has no stored answer yet. Reads the main images from the last sync, so a product
 * that was never synced is left out: "Sync with Instant" first.
 */
export async function beginOverlayCheck(): Promise<BeginOverlayCheckResult> {
  if (!isOllamaConfigured()) return { ok: false, error: "The overlay check is not set up here." };
  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const [synced, answered] = await Promise.all([getStoredImageChecks(orgId), getStoredOverlayChecks(orgId)]);
    const productIds = [...synced]
      .filter(([, check]) => check.images.length > 0 && !answered.has(check.images[0].id))
      .map(([productId]) => productId);
    return { ok: true, productIds };
  } catch (e) {
    console.error("Starting the overlay check failed:", e);
    return { ok: false, error: "The overlay check could not start. Try again." };
  }
}

/**
 * Checks the main image of one product and saves the answer. The id comes from the browser, so it must be a UUID, and
 * Instant only returns images of products in the organization of the token. The main image is read from Instant now,
 * not from the last sync, so a changed main image is the one that gets checked.
 */
export async function checkProductOverlays(productIdFromBrowser: string): Promise<OverlayCheckStepResult> {
  const productId = String(productIdFromBrowser);
  if (!isInstantProductId(productId)) return { ok: false, error: "Invalid product." };

  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const [main] = await getProductImages(productId);
    if (!main?.url) return { ok: true, outcome: "nothing-to-check" };
    // Another tab, or the product page, may have checked it since the run started.
    if (await getStoredOverlayCheck(orgId, main.id)) return { ok: true, outcome: "nothing-to-check" };

    const result = await checkImageOverlays(await downloadProductImage(main.url));
    await saveOverlayCheck(orgId, main.id, result, ollamaModel());
    return { ok: true, outcome: "checked" };
  } catch (e) {
    if (e instanceof OllamaUnavailableError) {
      console.error("The overlay check stopped:", e);
      return { ok: false, error: OLLAMA_UNAVAILABLE };
    }
    if (e instanceof InstantApiError && e.status === 404) return { ok: true, outcome: "nothing-to-check" };
    console.error(`Checking the main image of ${productId} for overlays failed:`, e);
    // Instant down would fail every product the same way, so the run stops. One image the model could not answer
    // for, or that could not be downloaded, should not stop a run of hundreds.
    if (e instanceof InstantApiError) return { ok: false, error: "Instant did not answer. Try again in a moment." };
    return { ok: true, outcome: "failed" };
  }
}
