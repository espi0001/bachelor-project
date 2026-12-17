'use client';
/**
 * "Generate image" button (or the "Improve images" menu) that opens a dialog in three steps: choose image types and
 * their source images, generate them, then approve or reject each one.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { generateImage, type GenerateImageResult } from "@/app/products/[id]/actions";
import { useActivity } from "@/components/activity/activity-provider";
import { ApprovalCard, type ApprovalChange } from "@/components/approval-card";
import {
  DIALOG_CLASS_NAME,
  estimateTimeLeft,
  isSaved,
  GenerateStatus,
  StepList,
  type DialogHandle,
  type DialogStatus,
} from "@/components/generate-form/dialog-parts";
import { DialogStep } from "@/components/generate-form/dialog-step";
import { ImageTypeOption } from "@/components/generate-form/image-type-option";
import { ModelGenderOptions } from "@/components/generate-form/model-gender-options";
import { SourceThumbnail, type SourcePreview } from "@/components/generate-form/source-thumbnail";
import { ToneOfVoiceCard } from "@/components/generate-form/tone-of-voice-card";
import { ToneOfVoicePicker } from "@/components/generate-form/tone-of-voice-picker";
import { withFocusNote } from "@/lib/source-image";
import { SourceImagePicker, type PickedSource } from "@/components/generate-form/source-image-picker";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { IMAGE_TYPES, IMAGE_TYPE_LABELS, type ImageType } from "@/lib/image-types";
import type { LifestyleStyle } from "@/lib/photoroom/lifestyle-styles";
import { DEFAULT_MODEL_GENDER, type ModelGender } from "@/lib/photoroom/model-genders";
import type { ProductImage } from "@/lib/product";
import { useCloseDialogWhenHidden } from "@/components/use-close-dialog-when-hidden";

type Result = GenerateImageResult & { type: ImageType };

/** The types whose model the user can choose. A lifestyle image only shows a model for apparel (see showsModel). */
type ModelType = "onModel" | "lifestyleImage";

const DEFAULT_MODEL_GENDERS: Record<ModelType, ModelGender> = {
  onModel: DEFAULT_MODEL_GENDER,
  lifestyleImage: DEFAULT_MODEL_GENDER,
};

export function GenerateImagesDialog({
  productId,
  productTitle,
  imageTypes,
  sourceImages,
  savedStyle,
  hasOwnDetails,
  disabledReason,
  hasButton = true,
  ref,
}: {
  productId: string;
  productTitle: string;
  /** The types that fit the product's category. The server checks the choice again. */
  imageTypes: readonly ImageType[];
  /** The product's images, which the user can choose a source from. May be empty: then only upload works. */
  sourceImages: ProductImage[];
  /** The lifestyle style saved in Settings, or null for none. Lifestyle images use it unless the user picks another. */
  savedStyle: LifestyleStyle | null;
  /** Whether the organization wrote its own details in Settings. Shown with the style; always used. */
  hasOwnDetails: boolean;
  /** When set, the button is disabled and this text explains why. */
  disabledReason?: string;
  /** False when something else opens the dialog through `ref`, e.g. the "Improve images" menu. */
  hasButton?: boolean;
  ref?: Ref<DialogHandle>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useCloseDialogWhenHidden(dialogRef);
  // The product page shows this dialog twice (header and the main image Fix dialog), so fixed ids would clash and
  // aria-describedby could read the other instance's text.
  const idPrefix = useId();
  const ids = {
    disabledReason: `${idPrefix}-disabled-reason`,
    title: `${idPrefix}-title`,
    imageTypesHeading: `${idPrefix}-image-types-heading`,
    noneSelected: `${idPrefix}-none-selected`,
  };
  const router = useRouter();
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Each type's Change button, so focus can go back to it when the user leaves the source picker.
  const changeButtonRefs = useRef<Partial<Record<ImageType, HTMLButtonElement | null>>>({});
  const [selectedTypes, setSelectedTypes] = useState<ImageType[]>(["packshot"]);
  // The model per type that shows one. Starts as a woman, so not choosing gives the default.
  const [modelGenders, setModelGenders] = useState(DEFAULT_MODEL_GENDERS);
  // Only apparel is offered "On model" (see imageTypesForCategory), and only apparel lifestyle images show a model.
  // The dialog has no category, so it reads apparel from the types; the server decides from the category itself.
  const isApparel = imageTypes.includes("onModel");
  // State survives a refresh of the product data, so a chosen type may no longer fit the product's category.
  const selected = selectedTypes.filter((type) => imageTypes.includes(type));
  // The source per type, chosen separately for each. Starts as the product's first image, or none if it has
  // no images. Unchecking a type keeps its choice.
  const [sources, setSources] = useState<Record<ImageType, PickedSource | null>>(() => {
    const first: PickedSource | null = sourceImages[0] ? { kind: "product-image", imageId: sourceImages[0].id } : null;
    return Object.fromEntries(IMAGE_TYPES.map((type) => [type, first])) as Record<ImageType, PickedSource | null>;
  });
  const [status, setStatus] = useState<DialogStatus>("choosing");
  // The type whose source is being chosen, and whether its image is open in the crop view (which has its own title).
  // While set, the source picker replaces the list of image types. One state, so leaving the picker always also
  // leaves the crop view.
  const [picker, setPicker] = useState<{ type: ImageType; isAdjusting: boolean } | null>(null);
  // `organization`: the saved style as this dialog knows it, from the page or from a save in the picker (the page's
  // data only catches up after router.refresh()). `run`: the style Lifestyle images use now; it differs when picked
  // for these images only. One state, so updates can read both without a stale closure.
  const [tone, setTone] = useState<{ organization: LifestyleStyle | ""; run: LifestyleStyle | "" }>({
    organization: savedStyle ?? "",
    run: savedStyle ?? "",
  });
  const style = tone.run;
  const organizationStyle = tone.organization;
  // When the page's saved style changes (after a refresh), take it over. Done while rendering, as React recommends
  // for adjusting state to a prop.
  const [lastSavedStyle, setLastSavedStyle] = useState(savedStyle);
  if (savedStyle !== lastSavedStyle) {
    setLastSavedStyle(savedStyle);
    setTone((current) => followOrganization(current, savedStyle ?? ""));
  }
  // While true, the style picker replaces the list of image types.
  const [isChoosingStyle, setIsChoosingStyle] = useState(false);
  const toneOfVoiceButtonRef = useRef<HTMLButtonElement>(null);
  // The types being generated, fixed when Generate is clicked. Results arrive in the same order.
  const [queue, setQueue] = useState<ImageType[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  // E.g. "approx. 2 min. left". Null until the first image is done, since there is nothing to estimate from.
  const [timeLeft, setTimeLeft] = useState<string | null>(null);
  // What happened to each generated image in the approve step, by image ID.
  const [changes, setChanges] = useState<Record<string, ApprovalChange>>({});
  const { start } = useActivity();

  const generating = status === "generating";
  const total = selected.length;
  const imagesLabel = `${total} image${total === 1 ? "" : "s"}`;
  const generatedCount = results.filter((r) => r.ok).length;
  const isMissingSource = selected.some((type) => !sources[type]);

  /** The model the type's image shows, or undefined for a type without one. */
  function modelGenderOf(type: ImageType): ModelGender | undefined {
    if (type === "onModel" || (type === "lifestyleImage" && isApparel)) return modelGenders[type];
    return undefined;
  }

  /** What a type's source looks like in the dialog. Null if it has none, or its product image is gone. */
  function previewOf(source: PickedSource | null): SourcePreview | null {
    if (!source) return null;
    if (source.kind === "upload") {
      return { url: source.previewUrl, label: withFocusNote("From device", source.crop), isLocal: true, crop: source.crop };
    }
    const image = sourceImages.find((i) => i.id === source.imageId);
    if (!image) return null;
    return { url: image.url, label: withFocusNote("From the product", source.crop), isLocal: false, crop: source.crop };
  }

  function open() {
    setPicker(null);
    setIsChoosingStyle(false);
    // Closing the dialog does not stop generating, so reopening it during a run shows that run's progress.
    // Otherwise start fresh. Images from earlier runs are saved and wait on /approval.
    if (!generating) {
      setStatus("choosing");
      setResults([]);
      setChanges({});
      // A style picked for one run only does not carry over to the next. The organization's style is the dialog's
      // own, not the prop, which can still be stale right after a save.
      setTone((current) => ({ ...current, run: current.organization }));
      setModelGenders(DEFAULT_MODEL_GENDERS);
    }
    dialogRef.current?.showModal();
  }

  useImperativeHandle(ref, () => ({ open }));

  function close() {
    // Allowed while generating: the loop in generate() keeps running as long as the page stays open.
    dialogRef.current?.close();
  }

  function openPicker(type: ImageType) {
    // flushSync renders the picker first, so focus can move to its title. Otherwise focus stays on a Change button that is gone.
    flushSync(() => setPicker({ type, isAdjusting: false }));
    titleRef.current?.focus();
  }

  /** Leaves the picker. With a source, it becomes the type's source; without one (Back), nothing is saved. */
  function closePicker(type: ImageType, source?: PickedSource) {
    flushSync(() => {
      if (source) setSources((current) => ({ ...current, [type]: source }));
      setPicker(null);
    });
    changeButtonRefs.current[type]?.focus();
  }

  /**
   * Opens or leaves the crop view. flushSync renders the new view first, so focus can move: to the title when the crop
   * view opens, and to the "Set focus" button (moved there by the picker) when it closes.
   */
  function changeAdjusting(type: ImageType, isAdjusting: boolean) {
    flushSync(() => setPicker({ type, isAdjusting }));
    if (isAdjusting) titleRef.current?.focus();
  }

  function openStylePicker() {
    // flushSync renders the picker first, so focus can move to its title (see openPicker).
    flushSync(() => setIsChoosingStyle(true));
    titleRef.current?.focus();
  }

  /** Leaves the style picker. With a style, Lifestyle images use it; without one (Back), nothing changes. */
  function closeStylePicker(chosen?: LifestyleStyle | "") {
    flushSync(() => {
      if (chosen !== undefined) setTone((current) => ({ ...current, run: chosen }));
      setIsChoosingStyle(false);
    });
    toneOfVoiceButtonRef.current?.focus();
  }

  /**
   * The picker saved a style for the organization. Runs even if the picker was closed while saving, because the save
   * happened. The page behind the dialog shows the saved style too, so its data is reloaded.
   */
  function organizationStyleSaved(saved: LifestyleStyle | "") {
    setTone((current) => followOrganization(current, saved));
    router.refresh();
  }

  function toggle(type: ImageType, checked: boolean) {
    setSelectedTypes((current) => (checked ? [...current, type] : current.filter((t) => t !== type)));
  }

  async function generate() {
    const types = [...selected];
    setQueue(types);
    setStatus("generating");
    setResults([]);
    setChanges({});
    setTimeLeft(null);
    const startedAt = Date.now();
    // Every type gets its row in the corner message now, so the user sees the run on any page after closing the dialog.
    const finishers = types.map((type) => start({ kind: "generated", typeLabel: IMAGE_TYPE_LABELS[type], productTitle }));
    // Whether this run saved an image, which then waits on /approval and counts in the product page's approval banner.
    let hasNewImage = false;
    try {
      // One call per image type, so the progress bar can count real progress.
      for (const [i, type] of types.entries()) {
        let result: GenerateImageResult;
        // Only what the server needs: the preview link is a blob: link that only works in this browser.
        const source = sources[type];
        try {
          if (!source) throw new Error(`No source for ${type}`);
          result = await generateImage(
            productId,
            type,
            source.kind === "upload"
              ? { kind: "upload", path: source.path, crop: source.crop }
              : { kind: "product-image", imageId: source.imageId, crop: source.crop },
            // Only a style picked for this run is sent. Otherwise the server reads Settings, so a change made there
            // since the page loaded still applies.
            type === "lifestyleImage" && style !== organizationStyle ? style : undefined,
            modelGenderOf(type),
          );
        } catch {
          // The call itself failed (e.g. lost connection or the app was redeployed). Record it and carry on.
          result = { ok: false, error: "Could not reach the server. Try again." };
        }
        setResults((current) => [...current, { ...result, type }]);
        finishers[i](result.ok);
        if (isSaved(result)) hasNewImage = true;
        setTimeLeft(estimateTimeLeft(Date.now() - startedAt, i + 1, types.length));
      }
    } finally {
      // Always move on, so Close and Escape work again. Otherwise the user is stuck in the dialog.
      setStatus("approving");
      // Closed during the run: onClose refreshed too early to see the last images, so refresh now.
      if (hasNewImage && !dialogRef.current?.open) router.refresh();
    }
  }

  return (
    <>
      {hasButton && (
        <div className="flex items-center gap-3">
          {disabledReason && (
            <p id={ids.disabledReason} className="typography-body-sm text-secondary">
              {disabledReason}
            </p>
          )}
          <Button
            onClick={open}
            disabled={Boolean(disabledReason)}
            aria-describedby={disabledReason ? ids.disabledReason : undefined}
          >
            Generate image
          </Button>
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={ids.title}
        // Close and Escape drop a pending source choice, so reopening starts on the list of image types.
        // After a run, the product page behind the dialog reloads its data: an uploaded image shows in its gallery, and
        // the approval banner counts drafts and rejections.
        onClose={() => {
          setPicker(null);
          setIsChoosingStyle(false);
          if (results.some(isSaved) || Object.keys(changes).length > 0) router.refresh();
        }}
        className={DIALOG_CLASS_NAME}
      >
        <div className="mb-3 flex shrink-0 items-start justify-between gap-4 sm:mb-4">
          {/* tabIndex -1 lets openPicker() move focus here; it is not a tab stop. */}
          <h2
            ref={titleRef}
            id={ids.title}
            tabIndex={-1}
            // Smaller on mobile, so a long product name does not take three lines.
            className="typography-heading-section focus:outline-none sm:typography-heading-page"
          >
            {picker
              ? picker.isAdjusting
                ? "Choose what the AI focuses on"
                : "Choose source image"
              : isChoosingStyle
                ? "Choose visual tone of voice"
                : `Generate images for ${productTitle}`}
          </h2>
          <Button variant="tertiary" leadingIcon="close" onClick={close}>
            Close
          </Button>
        </div>

        <StepList current={status} kind="generate" />

        {status === "choosing" && picker && (
          <SourceImagePicker
            productId={productId}
            typeLabel={IMAGE_TYPE_LABELS[picker.type]}
            images={sourceImages}
            current={sources[picker.type]}
            isAdjusting={picker.isAdjusting}
            onAdjustingChange={(isAdjusting) => changeAdjusting(picker.type, isAdjusting)}
            onUse={(source) => closePicker(picker.type, source)}
            onBack={() => closePicker(picker.type)}
          />
        )}

        {status === "choosing" && isChoosingStyle && (
          <ToneOfVoicePicker
            current={style}
            hasOwnDetails={hasOwnDetails}
            onSaved={organizationStyleSaved}
            onUse={closeStylePicker}
            onBack={() => closeStylePicker()}
          />
        )}

        {status === "choosing" && !picker && !isChoosingStyle && (
          <DialogStep
            top={
              <>
                <h3 id={ids.imageTypesHeading} className="typography-label">
                  Image types
                </h3>
                <p className="mt-2 flex items-start gap-2 typography-body-sm text-secondary">
                  <Icon name="info" size="sm" className="mt-0.5" />
                  For the best result, use a source image that shows only the product.
                </p>
              </>
            }
            bottom={
              <p className="flex items-start gap-3 rounded-lg bg-subtle p-4 typography-body-sm text-secondary">
                <Icon name="info" size="sm" className="mt-0.5" />
                AI can make mistakes. Check each image before you approve it.
              </p>
            }
            footer={
              <div className="flex flex-wrap items-center justify-end gap-3">
                {/* The count, or why Generate is disabled. The button points to this text when it is disabled.
                    The count is hidden on mobile, because the Generate button already says it. */}
                <p
                  id={ids.noneSelected}
                  className={`mr-auto typography-body-sm text-secondary ${
                    total === 0 || isMissingSource ? "" : "max-sm:hidden"
                  }`}
                >
                  {total === 0
                    ? "Choose at least one image type"
                    : isMissingSource
                      ? "Choose a source image for each image type"
                      : imagesLabel}
                </p>
                {/* Hidden on mobile: Close in the header does the same, and the footer then fits on one line. */}
                <Button variant="secondary" onClick={close} className="max-sm:hidden">
                  Cancel
                </Button>
                <Button
                  className="max-sm:w-full"
                  onClick={generate}
                  disabled={total === 0 || isMissingSource}
                  aria-describedby={total === 0 || isMissingSource ? ids.noneSelected : undefined}
                >
                  Generate {imagesLabel}
                </Button>
              </div>
            }
          >
            {/* A group instead of a fieldset, because its heading sits in the fixed part above the scroll area. */}
            <div role="group" aria-labelledby={ids.imageTypesHeading} className="flex flex-col gap-3">
              {imageTypes.map((type) => (
                <ImageTypeOption
                  key={type}
                  label={IMAGE_TYPE_LABELS[type]}
                  checked={selected.includes(type)}
                  onCheckedChange={(checked) => toggle(type, checked)}
                  source={previewOf(sources[type])}
                  onChangeSource={() => openPicker(type)}
                  changeButtonRef={(button) => {
                    changeButtonRefs.current[type] = button;
                  }}
                >
                  {(type === "onModel" || type === "lifestyleImage") && modelGenderOf(type) && (
                    <ModelGenderOptions
                      name={`${idPrefix}-model-${type}`}
                      value={modelGenders[type]}
                      onChange={(gender) => setModelGenders((current) => ({ ...current, [type]: gender }))}
                    />
                  )}
                  {type === "lifestyleImage" && (
                    <ToneOfVoiceCard
                      style={style}
                      hasOwnDetails={hasOwnDetails}
                      isOnlyThisRun={style !== organizationStyle}
                      onChange={openStylePicker}
                      changeButtonRef={toneOfVoiceButtonRef}
                    />
                  )}
                </ImageTypeOption>
              ))}
            </div>
          </DialogStep>
        )}

        {generating && (
          <DialogStep
            top={
              <>
                <p className="mb-3 typography-label">
                  Generating {queue.length} image{queue.length === 1 ? "" : "s"} …
                </p>
                <div
                  role="progressbar"
                  aria-label="Generating images"
                  aria-valuemin={0}
                  aria-valuemax={queue.length}
                  aria-valuenow={results.length}
                  className="h-2 w-full overflow-hidden rounded-full bg-subtle"
                >
                  <div
                    className="h-full rounded-full bg-brand transition-[width]"
                    style={{ width: `${(results.length / queue.length) * 100}%` }}
                  />
                </div>
              </>
            }
            footer={
              <div className="flex flex-wrap items-center justify-end gap-4">
                {/* Announced as each image finishes; the per-row badges would be too chatty. */}
                <p aria-live="polite" className="mr-auto typography-body-sm text-secondary">
                  {results.length} of {queue.length} done{timeLeft && ` · ${timeLeft}`}
                </p>
                <Button variant="secondary" onClick={close}>
                  Close
                </Button>
              </div>
            }
            // The rows have nothing to focus, so the list itself must be focusable to scroll it with the keyboard.
            scrollLabel="Images being generated"
          >
            <ul className="flex flex-col gap-2">
              {queue.map((type, i) => {
                // Sources can only change while choosing, so this is the image the run uses.
                const source = previewOf(sources[type]);
                return (
                  <li key={type} className="flex items-center gap-4 rounded-lg border border-default p-3">
                    <SourceThumbnail source={source} className="size-14 sm:size-17.5" />
                    <div className="min-w-0 flex-1">
                      <p className="typography-label text-primary">{IMAGE_TYPE_LABELS[type]}</p>
                      <p className="typography-body-sm text-secondary">Source: {source?.label ?? "Unknown"}</p>
                    </div>
                    <GenerateStatus result={results[i]} isCurrent={i === results.length} kind="generate" />
                  </li>
                );
              })}
            </ul>
          </DialogStep>
        )}

        {status === "approving" && (
          <DialogStep
            top={
              <>
                <h3 className="typography-label">
                  Review {generatedCount} image{generatedCount === 1 ? "" : "s"}
                </h3>
                <p className="typography-body-sm text-secondary">
                  Nothing is sent to the shop or feeds until you approve.
                </p>
              </>
            }
            footer={
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="typography-body-sm text-secondary">
                  Images you don&apos;t approve or reject now wait on the{" "}
                  <Link href="/approval" className="underline hover:text-primary">
                    Approval page
                  </Link>
                  .
                </p>
                <Button onClick={close}>Done</Button>
              </div>
            }
            // Make the results keyboard-scrollable when no card has an enabled button left. A rejected card still
            // has Undo, so only an uploaded card counts as done.
            scrollLabel={
              results.some((result) => result.ok && changes[result.imageId] !== "uploaded") ? undefined : "Results"
            }
          >
            <ul className="flex flex-col gap-4">
              {results.map((result) => {
                return (
                  <li key={result.ok ? result.imageId : result.type}>
                    {result.ok ? (
                      <ApprovalCard
                        imageId={result.imageId}
                        // A new image is always a draft. The card tracks a failed upload itself from here on.
                        uploadFailed={false}
                        onChange={(next) => {
                          setChanges((current) => ({ ...current, [result.imageId]: next }));
                          // Finished after the dialog was closed (e.g. an upload): onClose refreshed too early for it.
                          if (!dialogRef.current?.open) router.refresh();
                        }}
                        typeLabel={IMAGE_TYPE_LABELS[result.type]}
                        headingLevel="h3"
                        productTitle={productTitle}
                        originalUrl={result.sourceImageUrl}
                        originalCrop={result.sourceCrop}
                        generatedUrl={result.imageUrl}
                        storagePath={result.storagePath}
                        size={result.size}
                        toneOfVoice={result.toneOfVoice}
                      />
                    ) : (
                      <div className="rounded-lg border border-default p-6">
                        <h3 className="mb-1 typography-heading-section">{IMAGE_TYPE_LABELS[result.type]}</h3>
                        <p role="alert" className="typography-body-sm text-error">
                          {result.error}
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </DialogStep>
        )}
      </dialog>
    </>
  );
}

/** A new organization style. The run follows it, unless the user picked a style for this run only. */
function followOrganization(
  tone: { organization: LifestyleStyle | ""; run: LifestyleStyle | "" },
  organization: LifestyleStyle | "",
): { organization: LifestyleStyle | ""; run: LifestyleStyle | "" } {
  return { organization, run: tone.run === tone.organization ? organization : tone.run };
}
