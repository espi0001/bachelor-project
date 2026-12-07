/**
 * Generates one image with Photoroom, marks it as AI-generated and saves the file in the "generated-images" bucket.
 * Shared by generating a new image and generating an existing one again.
 */

import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { GeneratedImageSize } from "@/lib/image-requirements";
import type { ImageType } from "@/lib/image-types";
import type { PhotoroomResult } from "@/lib/photoroom/client";
import { generateLifestyleImage, generateOnModel, generatePackshot } from "@/lib/photoroom/generate";
import { isLifestyleStyle, type LifestyleSettings } from "@/lib/photoroom/lifestyle-styles";
import { productUrlId } from "@/lib/shopify/products";
import { uploadGeneratedImage } from "@/lib/supabase/storage";

type Generator = (
  image: Blob,
  lifestyle: LifestyleSettings,
  categoryId: string | null,
) => Promise<PhotoroomResult>;

// Only lifestyle images use the lifestyle style, the visual tone of voice and the category (apparel goes on a model).
// Packshots and on-model images must look neutral, whatever the store's style.
const GENERATORS: Record<ImageType, Generator> = {
  packshot: generatePackshot,
  onModel: generateOnModel,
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
 * Generates an image of `type` from `source` and uploads it to a new path under the store and product.
 * Returns the path and the stored file's size, which the image rules check. Saves no row: the caller does that, and
 * deletes the file again if it cannot.
 * Throws if Photoroom, writing the AI metadata or the upload fails, or Photoroom returns a file type the bucket does
 * not accept.
 */
export async function generateAndUploadImage({
  source,
  type,
  storeId,
  productId,
  categoryId,
  lifestyleStyle,
  visualToneOfVoice,
}: {
  source: Blob;
  type: ImageType;
  storeId: string;
  /** Full Shopify ID, e.g. "gid://shopify/Product/8123456789". */
  productId: string;
  /** The product's Shopify category, or null if it has none. */
  categoryId: string | null;
  /** As saved on the store. An id the code no longer knows counts as no style. */
  lifestyleStyle: string | null;
  visualToneOfVoice: string | null;
}): Promise<{ path: string; size: GeneratedImageSize }> {
  const style = isLifestyleStyle(lifestyleStyle) ? lifestyleStyle : null;
  const result = await GENERATORS[type](source, { style, visualToneOfVoice }, categoryId);

  // A content type can carry extra parameters (e.g. "image/png; charset=binary"); only the first part counts.
  const contentType = result.contentType.split(";")[0].trim().toLowerCase();
  const extension = EXTENSIONS[contentType];
  if (!extension) throw new Error(`Photoroom returned an unsupported content type: ${result.contentType}`);

  // The path starts with the store, and the random name means it cannot be guessed. A new name on every run also
  // means a browser or CDN can never show an older file that was cached under the same link.
  const path = `${storeId}/${productUrlId(productId)}/${randomUUID()}.${extension}`;
  // The tag goes in before the upload, so the stored file is the one that carries it.
  const data = await withAiGeneratedMetadata(result.data, contentType);
  // Read from the file that is stored, so the size the rules check is the size that goes to Shopify.
  const { width, height } = await sharp(data).metadata();
  if (!width || !height) throw new Error(`Could not read the size of the generated ${contentType} file`);
  await uploadGeneratedImage(path, data, contentType);
  return { path, size: { width, height, fileSize: data.length } };
}
