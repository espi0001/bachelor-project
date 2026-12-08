'use client';
/**
 * The "Choose source image" view in the generate dialog: picks which of the product's Shopify images, or which image
 * uploaded from the user's device, a type is generated from, and which part of it the AI uses (see CropEditor).
 */

import Image from "next/image";
import { useId, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { createSourceImageUpload } from "@/app/products/[id]/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { CroppedImage } from "@/components/cropped-image";
import { CropEditor } from "@/components/generate-form/crop-editor";
import { DialogStep } from "@/components/generate-form/dialog-step";
import type { ProductImage } from "@/lib/shopify/products";
import {
  areaStyle,
  containBox,
  type CropArea,
  isSourceImageContentType,
  SOURCE_IMAGE_EXTENSIONS,
  SOURCE_IMAGE_MAX_BYTES,
  withCropNote,
} from "@/lib/source-image";

/** What the file row shows about a file from the device. */
type FileInfo = {
  name: string;
  /** A blob: link to the file on the device. Null if the file could not be read as an image. */
  previewUrl: string | null;
  /** Pixels. Null if the file could not be read as an image. */
  width: number | null;
  height: number | null;
};

/**
 * A type's source as the dialog keeps it. An upload also keeps its local preview and file details, so it shows
 * without a round trip, and the file row looks the same when the picker is opened again.
 * `crop` is the part the AI uses; without it, the whole image.
 */
export type PickedSource =
  | { kind: "shopify"; imageId: string; crop?: CropArea }
  | { kind: "upload"; path: string; previewUrl: string; file: FileInfo; crop?: CropArea };

/** The state of the file in the "From device" tab. */
type Upload =
  | { status: "empty" }
  | { status: "uploading"; file: FileInfo }
  | { status: "done"; file: FileInfo & { previewUrl: string }; path: string }
  /** `reason` is the short text in the badge, `message` the full explanation under the row. */
  | { status: "error"; file: FileInfo; reason: string; message: string };

type FileCheck =
  | { ok: true; width: number; height: number }
  | { ok: false; reason: string; message: string; width: number | null; height: number | null };

const TABS = [
  { id: "shopify", label: "From the Shopify product" },
  { id: "upload", label: "From device" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** For the file dialog. Listing only these makes iOS convert HEIC camera photos to JPEG. */
const ACCEPT = Object.keys(SOURCE_IMAGE_EXTENSIONS).join(",");

export function SourceImagePicker({
  productUrlId,
  typeLabel,
  images,
  current,
  isAdjusting,
  onAdjustingChange,
  onUse,
  onBack,
}: {
  productUrlId: string;
  /** The image type the source is for, e.g. "Packshot". */
  typeLabel: string;
  images: ProductImage[];
  /** The type's source when the picker opens. Null if it has none yet (a product without Shopify images). */
  current: PickedSource | null;
  /** True while the chosen image is open in the crop view. The dialog keeps it, since it changes the dialog's title. */
  isAdjusting: boolean;
  /** Called when the user opens or leaves the crop view. */
  onAdjustingChange: (isAdjusting: boolean) => void;
  /** Called with the chosen source when the user clicks "Use this image". */
  onUse: (source: PickedSource) => void;
  /** Called when the user goes back without saving the choice. */
  onBack: () => void;
}) {
  // Only pending choices: they are saved when the user clicks "Use this image", and dropped on Back or Close.
  // An upload dropped this way stays in Storage without a row (known gap, BA-150).
  const [pendingId, setPendingId] = useState(
    current?.kind === "shopify" ? current.imageId : (images[0]?.id ?? ""),
  );
  const [upload, setUpload] = useState<Upload>(
    current?.kind === "upload"
      ? { status: "done", file: { ...current.file, previewUrl: current.previewUrl }, path: current.path }
      : { status: "empty" },
  );
  // Opens where the current source is. Without Shopify images, upload is the only way to get one.
  const [activeTab, setActiveTab] = useState<Tab>(
    current?.kind === "upload" || images.length === 0 ? "upload" : "shopify",
  );
  // The crop per image, so switching to another image and back keeps it. Keyed by sourceKey().
  const [crops, setCrops] = useState<Record<string, CropArea>>(() =>
    current?.crop ? { [sourceKey(current)]: current.crop } : {},
  );
  const [isDragging, setIsDragging] = useState(false);
  // The Adjust buttons, so focus can go back to the right one when the user leaves the crop view.
  const adjustShopifyRef = useRef<HTMLButtonElement>(null);
  const adjustUploadRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chooseFileRef = useRef<HTMLButtonElement>(null);
  // Counts files picked, so a slow upload that finishes after a newer file was picked is ignored.
  const uploadCount = useRef(0);
  const baseId = useId();
  const radioName = `${baseId}-source`;
  const footerNoteId = `${baseId}-footer-note`;
  const uploadErrorId = `${baseId}-upload-error`;
  const isUploadTab = activeTab === "upload";

  // The source "Use this image" would save, or null if there is none yet.
  const wholeImageChoice: PickedSource | null = isUploadTab
    ? upload.status === "done"
      ? { kind: "upload", path: upload.path, previewUrl: upload.file.previewUrl, file: upload.file }
      : null
    : pendingId
      ? { kind: "shopify", imageId: pendingId }
      : null;
  const choice: PickedSource | null =
    wholeImageChoice && crops[sourceKey(wholeImageChoice)]
      ? { ...wholeImageChoice, crop: crops[sourceKey(wholeImageChoice)] }
      : wholeImageChoice;
  const uploadCrop = upload.status === "done" ? crops[sourceKey({ kind: "upload", path: upload.path })] : undefined;
  // Left in the footer, as in the design. When the button is disabled, it also says why, so the button points to it.
  const footerNote = isUploadTab
    ? upload.status === "done"
      ? "1 image uploaded"
      : upload.status === "uploading"
        ? "Uploading …"
        : "Upload an image first."
    : choice
      ? withCropNote("1 image selected", choice.crop)
      : "This product has no images in Shopify.";

  /** Arrow keys, Home and End move between tabs, as in the WAI-ARIA tabs pattern. Only the active tab is a tab stop. */
  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TABS.length - 1;
    const next =
      e.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : e.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    setActiveTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  }

  /** Checks the file in the browser, then uploads it straight to Storage, so errors show now and not at Generate. */
  async function handleFile(file: File) {
    const attempt = ++uploadCount.current;
    const isCurrent = () => attempt === uploadCount.current;

    const check = await checkFile(file);
    if (!isCurrent()) return;
    // A blob: link to the file on the device, only when it is an image. Not revoked: the dialog may keep showing
    // it until the page closes.
    const previewUrl = check.width !== null ? URL.createObjectURL(file) : null;
    const info = { name: file.name, previewUrl, width: check.width, height: check.height };
    if (!check.ok) {
      setUpload({ status: "error", file: info, reason: check.reason, message: check.message });
      return;
    }
    const doneInfo = { ...info, previewUrl: previewUrl ?? URL.createObjectURL(file) };
    setUpload({ status: "uploading", file: doneInfo });

    const failed = (message: string) =>
      setUpload({ status: "error", file: doneInfo, reason: "Upload failed", message });
    try {
      const result = await createSourceImageUpload(productUrlId, file.type, file.size);
      if (!isCurrent()) return;
      if (!result.ok) {
        failed(result.error);
        return;
      }
      // Straight to Storage with the signed link, so the file does not pass through our server and its size limit.
      const res = await fetch(result.uploadUrl, {
        method: "PUT",
        headers: { "content-type": file.type, "x-upsert": "false" },
        body: file,
      });
      if (!isCurrent()) return;
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      setUpload({ status: "done", file: doneInfo, path: result.path });
    } catch {
      if (isCurrent()) failed("The image could not be uploaded. Try again.");
    }
  }

  /** Clears the file row. The file stays in Storage (known gap, BA-150). Focus goes to Choose file, since Remove is gone. */
  function removeUpload() {
    uploadCount.current++; // An upload still running is ignored when it finishes.
    setUpload({ status: "empty" });
    chooseFileRef.current?.focus();
  }

  /** Leaves the crop view. With `crop` (Use this area) it is saved for the image; undefined means Cancel. */
  function closeCropView(crop?: CropArea | null) {
    if (choice && crop !== undefined) {
      const key = sourceKey(choice);
      setCrops((current) => {
        const next = { ...current };
        delete next[key];
        if (crop) next[key] = crop;
        return next;
      });
    }
    onAdjustingChange(false);
    (isUploadTab ? adjustUploadRef : adjustShopifyRef).current?.focus();
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  }

  if (isAdjusting && choice) {
    const shopifyIndex = choice.kind === "shopify" ? images.findIndex((i) => i.id === choice.imageId) : -1;
    const shopifyImage = images[shopifyIndex];
    const image =
      choice.kind === "upload"
        ? { url: choice.previewUrl, isLocal: true, label: choice.file.name, ...choice.file }
        : shopifyImage && { ...shopifyImage, isLocal: false, label: `Image ${shopifyIndex + 1}` };
    if (image) {
      return (
        <CropEditor
          imageUrl={image.url}
          isLocal={image.isLocal}
          imageLabel={image.label}
          width={image.width}
          height={image.height}
          initialCrop={choice.crop ?? null}
          onUse={(crop) => closeCropView(crop)}
          onCancel={() => closeCropView()}
        />
      );
    }
  }

  return (
    <DialogStep
      top={
        <>
          <p className="typography-label text-primary">For: {typeLabel}</p>
          <p className="mb-4 typography-body-sm text-secondary">
            The generated image is made from the image you choose here.
          </p>

          <div
            role="tablist"
            aria-label="Where the source image comes from"
            className="grid grid-cols-2 gap-1 rounded-lg bg-subtle p-1"
          >
            {TABS.map((tab, i) => {
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  ref={(button) => {
                    tabRefs.current[tab.id] = button;
                  }}
                  type="button"
                  role="tab"
                  id={`${baseId}-tab-${tab.id}`}
                  aria-selected={isActive}
                  aria-controls={`${baseId}-panel-${tab.id}`}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, i)}
                  className={`rounded-md px-3 py-2 typography-label focus-ring ${
                    isActive ? "bg-surface text-primary shadow-sm" : "text-secondary hover:text-primary"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </>
      }
      bottom={
        // Only on the Shopify tab, as in the design.
        !isUploadTab && (
          <p className="rounded-lg bg-subtle p-4 typography-body-sm text-secondary">
            {choice?.crop
              ? "The AI only uses the area inside the frame. Click “Adjust” to change it. The original image in Shopify is not changed."
              : "Tip: click “Adjust” on the image to choose which part the AI should use as reference, e.g. only the product."}
          </p>
        )
      }
      footer={
        <div className="flex flex-wrap items-center justify-end gap-3">
          {footerNote && (
            <p id={footerNoteId} className="mr-auto typography-body-sm text-secondary">
              {footerNote}
            </p>
          )}
          <Button variant="secondary" onClick={onBack}>
            Back
          </Button>
          <Button
            onClick={() => choice && onUse(choice)}
            disabled={!choice}
            aria-describedby={choice ? undefined : footerNoteId}
          >
            Use this image
          </Button>
        </div>
      }
    >
      <div
        role="tabpanel"
        id={`${baseId}-panel-shopify`}
        aria-labelledby={`${baseId}-tab-shopify`}
        hidden={activeTab !== "shopify"}
      >
        {images.length === 0 ? (
          <p className="typography-body text-secondary">
            This product has no images in Shopify. Upload one from your device instead.
          </p>
        ) : (
          // Native radios, so arrow keys move between the images and screen readers say "1 of 4, selected".
          <fieldset>
            <legend className="sr-only">Source image</legend>
            {/* p-1 leaves room for the focus outline, which overflow-x-auto would otherwise cut off. */}
            {/* Scrolls sideways like a carousel. Snapping stops each swipe on a whole image. */}
            <ul className="flex snap-x snap-mandatory scroll-p-1 gap-4 overflow-x-auto p-1 pb-2">
              {images.map((image, i) => {
                const isSelected = image.id === pendingId;
                const name = image.altText || `Product image ${i + 1}`;
                const crop = isSelected ? crops[sourceKey({ kind: "shopify", imageId: image.id })] : undefined;
                const usedArea =
                  crop && image.width && image.height ? usedAreaStyle(crop, image.width / image.height) : null;
                return (
                  // 3 images fill the row, and 4 from md (768 px), so each stays large enough to see clearly.
                  // More scroll sideways. 2rem and 3rem are the gaps between them (gap-4).
                  <li
                    key={image.id}
                    className="w-[calc((100%-2rem)/3)] shrink-0 snap-start md:w-[calc((100%-3rem)/4)]"
                  >
                    {/* The square image, which the badge, the used area and Adjust are placed on. */}
                    {/* A container, so Adjust can drop its text when the tile is small (see below). */}
                    <div className="@container relative">
                      <label className="block cursor-pointer">
                        <input
                          type="radio"
                          name={radioName}
                          value={image.id}
                          checked={isSelected}
                          onChange={() => setPendingId(image.id)}
                          className="peer sr-only"
                        />
                        {/* The alt text is the radio's name. Shopify's alt text is often empty, so fall back to the position. */}
                        <Image
                          src={image.url}
                          alt={name}
                          width={224}
                          height={224}
                          className="aspect-square w-full rounded-lg border-2 border-transparent bg-subtle object-contain peer-checked:border-instant-blue peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-instant-blue dark:peer-checked:border-blue-400 dark:peer-focus-visible:outline-blue-400"
                        />
                      </label>
                      {/* Hidden from screen readers: the footer and the tip say the image is cropped. */}
                      {crop && (
                        <span aria-hidden="true" className="pointer-events-none absolute top-1.5 left-1.5">
                          <Badge variant="info">Cropped</Badge>
                        </span>
                      )}
                      {usedArea && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute rounded-sm border-[1.5px] border-dashed border-instant-blue dark:border-blue-400"
                          style={usedArea}
                        />
                      )}
                      {/* Outside the label, since a button inside it would also pick the radio. Only on the chosen image. */}
                      {isSelected && (
                        <Button
                          ref={adjustShopifyRef}
                          variant="secondary"
                          leadingIcon="crop"
                          onClick={() => onAdjustingChange(true)}
                          aria-label={`Adjust the area of ${name} the AI uses`}
                          // The secondary hover fill (bg-subtle) is see-through, so over a photo the button would turn
                          // transparent. zinc-100 is the same grey but solid. `!` because the variant's own hover class
                          // would otherwise compete, as in image-preview.tsx.
                          // On a tile under 12rem the text would cover most of the image, so it becomes a 40 px square
                          // with a larger icon, as in the design. The invisible ::after makes the touch target 48 × 48 px,
                          // the size Google recommends. aria-label names it. `!` on the padding because the variant's own
                          // padding class would otherwise win.
                          className={[
                            "absolute right-1.5 bottom-1.5 not-disabled:hover:bg-zinc-100!",
                            "size-10 px-0! [&_svg]:size-5.5 after:absolute after:-inset-1 after:content-['']",
                            "@[12rem]:size-auto @[12rem]:px-3.75! @[12rem]:[&_svg]:size-4.5 @[12rem]:after:hidden",
                          ].join(" ")}
                        >
                          <span className="hidden @[12rem]:inline">Adjust</span>
                        </Button>
                      )}
                    </div>
                    {/* Hidden from screen readers: the radio already says it is selected. */}
                    {isSelected && (
                      <p aria-hidden="true" className="mt-2 flex items-center gap-1 typography-label text-brand">
                        <Icon name="checkbox-check" size="xs" />
                        Selected
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel-upload`}
        aria-labelledby={`${baseId}-tab-upload`}
        hidden={!isUploadTab}
      >
        {/* Dropping is a shortcut for the mouse; Choose file does the same with the keyboard or on a phone. */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-8 text-center ${
            isDragging ? "border-instant-blue bg-surface dark:border-blue-400" : "border-default bg-subtle"
          }`}
        >
          <Icon name="upload" className="text-primary" />
          <p className="typography-body text-secondary">Drag an image here, or</p>
          <Button
            ref={chooseFileRef}
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={upload.status === "uploading"}
          >
            Choose file
          </Button>
          {/* Hidden: the button above opens it. On a phone, the file dialog also offers to take a photo. */}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              // Cleared, so choosing the same file again still fires onChange.
              e.currentTarget.value = "";
              if (file) void handleFile(file);
            }}
          />
          <p className="typography-body-sm text-secondary">
            JPG, PNG or WebP · max.{" "}
            {SOURCE_IMAGE_MAX_BYTES / 1024 / 1024} MB
          </p>
        </div>

        {upload.status !== "empty" && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-default p-3">
              {/* unoptimized: a blob: link only exists in this browser, so the image optimizer cannot fetch it.
                  A cropped upload shows only the cropped area, like a cropped Shopify image's tile. */}
              {upload.file.previewUrl ? (
                <CroppedImage
                  src={upload.file.previewUrl}
                  alt=""
                  crop={uploadCrop}
                  displaySize={56}
                  unoptimized
                  className="size-14 shrink-0 rounded-md bg-subtle"
                />
              ) : (
                <div aria-hidden="true" className="size-14 shrink-0 rounded-md bg-subtle" />
              )}
              {/* min-w-0 lets a long file name be cut off with "…" instead of pushing the row wider. */}
              <div className="min-w-0 flex-1 basis-32">
                <p className="truncate typography-label text-primary" title={upload.file.name}>
                  {upload.file.name}
                </p>
                {upload.file.width !== null && (
                  <p className="typography-body-sm text-secondary">
                    {upload.file.width} × {upload.file.height} px
                  </p>
                )}
              </div>
              {uploadCrop && <Badge variant="info">Cropped</Badge>}
              {/* Announced when the upload finishes or fails. */}
              <span aria-live="polite">
                {upload.status === "uploading" ? (
                  <Badge variant="warning">Uploading …</Badge>
                ) : upload.status === "done" ? (
                  <Badge variant="success">Meets requirements</Badge>
                ) : (
                  <Badge variant="error">{upload.reason}</Badge>
                )}
              </span>
              {upload.status === "done" && (
                <button
                  ref={adjustUploadRef}
                  type="button"
                  onClick={() => onAdjustingChange(true)}
                  aria-label={`Adjust the area of ${upload.file.name} the AI uses`}
                  className="flex items-center gap-1.5 rounded-sm typography-label text-brand focus-ring hover:underline dark:text-blue-400"
                >
                  <Icon name="crop" size="xs" />
                  Adjust
                </button>
              )}
              {/* A text button in the brand colour, like a link, as in the design. */}
              <button
                type="button"
                onClick={removeUpload}
                aria-describedby={upload.status === "error" ? uploadErrorId : undefined}
                className="rounded-sm typography-label text-brand focus-ring hover:underline dark:text-blue-400"
              >
                Remove<span className="sr-only"> {upload.file.name}</span>
              </button>
            </div>
            {upload.status === "error" && (
              <p id={uploadErrorId} role="alert" className="mt-2 typography-body-sm text-error">
                {upload.message}
              </p>
            )}
          </div>
        )}
      </div>
    </DialogStep>
  );
}

/**
 * Checks the file against the requirements in the upload panel, and reads its size in pixels when it is an image.
 * There is no minimum size: every image type is generated at a fixed size (outputSize in src/lib/photoroom/generate.ts).
 */
async function checkFile(file: File): Promise<FileCheck> {
  if (!isSourceImageContentType(file.type)) {
    return {
      ok: false,
      reason: "Wrong file type",
      message: "Choose a JPG, PNG or WebP image.",
      width: null,
      height: null,
    };
  }

  // Decoding also catches a file that is named like an image but is not one.
  let width: number;
  let height: number;
  try {
    const bitmap = await createImageBitmap(file);
    ({ width, height } = bitmap);
    bitmap.close();
  } catch {
    return {
      ok: false,
      reason: "Not an image",
      message: "This file could not be read as an image.",
      width: null,
      height: null,
    };
  }

  const maxMegabytes = SOURCE_IMAGE_MAX_BYTES / 1024 / 1024;
  if (file.size > SOURCE_IMAGE_MAX_BYTES) {
    return {
      ok: false,
      reason: "Too large",
      message: `The image must be ${maxMegabytes} MB or smaller.`,
      width,
      height,
    };
  }
  return { ok: true, width, height };
}

/** Identifies an image across both tabs, so each keeps its own crop. */
function sourceKey(source: { kind: "shopify"; imageId: string } | { kind: "upload"; path: string }): string {
  return source.kind === "shopify" ? `shopify:${source.imageId}` : `upload:${source.path}`;
}

/**
 * Places the dashed "used area" on a square tile. The image is fitted inside the square (object-contain), so the crop's
 * shares are of the image's box in the middle of the tile, not of the tile. `imageRatio` is width divided by height.
 */
function usedAreaStyle(crop: CropArea, imageRatio: number) {
  const box = containBox(imageRatio);
  return areaStyle({
    x: (1 - box.width) / 2 + crop.x * box.width,
    y: (1 - box.height) / 2 + crop.y * box.height,
    width: crop.width * box.width,
    height: crop.height * box.height,
  });
}
