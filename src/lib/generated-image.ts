/**
 * Generates or upscales one image with Photoroom, marks it as AI-generated and saves the file in the
 * "generated-images" bucket.
 * Shared by generating a new image and generating an existing one again.
 */

import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { GeneratedImageSize } from "@/lib/image-requirements";
import type { ImageType } from "@/lib/image-types";
import type { PhotoroomResult } from "@/lib/photoroom/client";
import { generateLifestyleImage, generateOnModel, generatePackshot, generateUpscale } from "@/lib/photoroom/generate";
import { isLifestyleStyle, type LifestyleSettings } from "@/lib/photoroom/lifestyle-styles";
import type { ModelGender } from "@/lib/photoroom/model-genders";
import { uploadGeneratedImage } from "@/lib/supabase/storage";
import { UPSCALE_SLOW_MAX_SIDE, UPSCALE_TARGET_SIDE, upscalePlan } from "@/lib/upscale";

type Generator = (
  image: Blob,
  lifestyle: LifestyleSettings,
  categoryId: string | null,
  modelGender: ModelGender,
) => Promise<PhotoroomResult>;

// Only lifestyle images use the lifestyle style, the visual tone of voice and the category (apparel goes on a model).
// Packshots and on-model images must look neutral, whatever the store's style. Only images on a model use the gender.
// Upscale is not here: it needs the source's size instead (see generateAndUploadImage).
const GENERATORS: Record<Exclude<ImageType, "upscale">, Generator> = {
  packshot: generatePackshot,
  onModel: (image, _lifestyle, _categoryId, modelGender) => generateOnModel(image, modelGender),
  lifestyleImage: generateLifestyleImage,
};

/** File extension per content type. Matches allowed_mime_types on the "generated-images" bucket. */
const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
};

/**
 * XMP that marks the file as made by generative AI: IPTC DigitalSourceType "trainedAlgorithmicMedia". Google requires
 * this tag on AI-generated product images, and the EU AI Act asks for machine-readable marking.
 * Docs: https://support.google.com/merchants/answer/6324350 · https://cv.iptc.org/newscodes/digitalsourcetype/
 */
const AI_GENERATED_XMP = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">
      <Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

/**
 * Returns the image with the AI-generated XMP written into it, in the same format. Writing metadata means sharp
 * encodes the file again: PNG is lossless, and lossy formats keep the quality Photoroom exports with (90, AVIF 75).
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/file-size-resolution-and-format
 */
async function withAiGeneratedMetadata(data: Buffer, contentType: string): Promise<Buffer> {
  const image = sharp(data).withXmp(AI_GENERATED_XMP);
  switch (contentType) {
    case "image/png":
      return image.png().toBuffer();
    case "image/jpeg":
      return image.jpeg({ quality: 90 }).toBuffer();
    case "image/webp":
      return image.webp({ quality: 90 }).toBuffer();
    case "image/avif":
      return image.avif({ quality: 75 }).toBuffer();
    default:
      throw new Error(`Cannot add AI metadata to content type: ${contentType}`);
  }
}

/**
 * Shrinks an upscale source so both sides fit inside UPSCALE_SLOW_MAX_SIDE, keeping its proportions, because
 * Photoroom's "ai.slow" accepts nothing larger (see shrinkTo in src/lib/upscale.ts). Saved as PNG, which loses nothing
 * more than the shrink itself.
 */
async function shrinkForSlowUpscale(source: Blob): Promise<Blob> {
  const shrunk = await sharp(Buffer.from(await source.arrayBuffer()))
    .resize({ width: UPSCALE_SLOW_MAX_SIDE, height: UPSCALE_SLOW_MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  return new Blob([new Uint8Array(shrunk)], { type: "image/png" });
}

/**
 * Enlarges an upscaled image with an ordinary resize until its short side reaches UPSCALE_TARGET_SIDE, keeping its
 * proportions and format. Needed when a narrow image only fits one Photoroom pass (see needsResize in
 * src/lib/upscale.ts).
 * Reads the real size instead of trusting the plan, so an image that already reaches it is left as it is.
 */
async function resizeToUpscaleTarget(result: PhotoroomResult): Promise<PhotoroomResult> {
  const image = sharp(result.data);
  const { width, height } = await image.metadata();
  if (!width || !height) throw new Error("Could not read the size of the upscaled image");
  if (Math.min(width, height) >= UPSCALE_TARGET_SIDE) return result;
  // sharp's default kernel (Lanczos) keeps edges crisp when enlarging by a small factor.
  const resized =
    width <= height ? image.resize({ width: UPSCALE_TARGET_SIDE }) : image.resize({ height: UPSCALE_TARGET_SIDE });
  return { data: await resized.toBuffer(), contentType: result.contentType };
}

/**
 * Generates an image of `type` from `source` and uploads it to a new path in `folder`.
 * Returns the path and the stored file's size, which the image rules check. Saves no row: the caller does that, and
 * deletes the file again if it cannot.
 * Throws if Photoroom, writing the AI metadata or the upload fails, or Photoroom returns a file type the bucket does
 * not accept, or an upscale source cannot be upscaled (the caller checks upscalePlan first, to give the user a clear
 * message).
 */
export async function generateAndUploadImage({
  source,
  type,
  folder,
  categoryId,
  lifestyleStyle,
  visualToneOfVoice,
  modelGender,
  sourceSize,
}: {
  source: Blob;
  type: ImageType;
  /**
   * "{organization}/{product}": the organization and the Instant product id. The caller works it out on the server,
   * never from the browser.
   */
  folder: string;
  /** The product's category from Shopify's taxonomy (Instant uses the same ids), or null if it has none. */
  categoryId: string | null;
  /** As saved in the organization's settings. An id the code no longer knows counts as no style. */
  lifestyleStyle: string | null;
  visualToneOfVoice: string | null;
  /** The model the product is shown on, for types that show one (see showsModel). Ignored by the others. */
  modelGender: ModelGender;
  /** The source's size in pixels, from the shop. Only used by upscale, which picks its passes from it. */
  sourceSize?: { width: number | null; height: number | null };
}): Promise<{ path: string; size: GeneratedImageSize }> {
  let result: PhotoroomResult;
  if (type === "upscale") {
    const plan = upscalePlan(sourceSize?.width ?? null, sourceSize?.height ?? null);
    if (!plan.ok) throw new Error(`The source cannot be upscaled: ${plan.block}`);
    // upscalePlan only says ok when both sides are known.
    const input = plan.shrinkTo ?? { width: sourceSize!.width!, height: sourceSize!.height! };
    const upscaleSource = plan.shrinkTo ? await shrinkForSlowUpscale(source) : source;
    const upscaled = await generateUpscale(upscaleSource, Math.max(input.width, input.height), plan.passes);
    result = await resizeToUpscaleTarget(upscaled);
  } else {
    const style = isLifestyleStyle(lifestyleStyle) ? lifestyleStyle : null;
    result = await GENERATORS[type](source, { style, visualToneOfVoice }, categoryId, modelGender);
  }

  // A content type can carry extra parameters (e.g. "image/png; charset=binary"); only the first part counts.
  const contentType = result.contentType.split(";")[0].trim().toLowerCase();
  const extension = EXTENSIONS[contentType];
  if (!extension) throw new Error(`Photoroom returned an unsupported content type: ${result.contentType}`);

  // The path starts with the owner, and the random name means it cannot be guessed. A new name on every run also
  // means a browser or CDN can never show an older file that was cached under the same link.
  const path = `${folder}/${randomUUID()}.${extension}`;
  // The tag goes in before the upload, so the stored file is the one that carries it.
  const data = await withAiGeneratedMetadata(result.data, contentType);
  // Read from the file that is stored, so the size the rules check is the size that goes to the shop.
  const { width, height } = await sharp(data).metadata();
  if (!width || !height) throw new Error(`Could not read the size of the generated ${contentType} file`);
  await uploadGeneratedImage(path, data, contentType);
  return { path, size: { width, height, fileSize: data.length } };
}
