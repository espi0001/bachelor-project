'use client';
/**
 * Fix for the "Clearly shows the product" requirement, opened from the "Improve images" menu: a dialog to choose a new
 * main image among the images that show the product on its own, or, when there are none, the ways to get one.
 */

import { useId, useImperativeHandle, useRef, useState, type ComponentProps, type Ref } from "react";
import type { DialogHandle } from "@/components/generate-form/dialog-parts";
import { GenerateImagesDialog } from "@/components/generate-form/generate-images-dialog";
import { Button } from "@/components/ui/button";
import type { ProductImage } from "@/lib/product";
import { imageSizeLabel } from "./image-size-label";
import { ProductImageFrame } from "./product-image-frame";
import { useChooseMainImage } from "./use-choose-main-image";
import { useCloseDialogWhenHidden } from "@/components/use-close-dialog-when-hidden";

/** What the fix needs. The page passes it to the "Improve images" menu, which opens the dialog through `ref`. */
export type MainImageFix = Omit<MainImageFixDialogProps, "ref">;

export type MainImageFixDialogProps = {
  /** Images that can be the main image, from mainImageCandidates. */
  candidates: ProductImage[];
  /** How many extra images have no Image type the rules know. One of them may still show the product on its own. */
  untypedCount: number;
  /** The product's Generate dialog, shown when there are no candidates. Also gives the product id and title. */
  generateProps: ComponentProps<typeof GenerateImagesDialog>;
  /** How the "Improve images" menu opens the dialog. */
  ref: Ref<DialogHandle>;
};

export function MainImageFixDialog({
  candidates,
  untypedCount,
  generateProps,
  ref,
}: MainImageFixDialogProps) {
  const { productId, productTitle, imageTypes } = generateProps;
  // useId, not fixed ids, so two dialogs on one page could never clash.
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useCloseDialogWhenHidden(dialogRef);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { choose, isPending, error, clearError } = useChooseMainImage(productId);
  // The choice is only valid while the image is still a candidate, e.g. after the page reloaded its data.
  const selected = candidates.find((image) => image.id === selectedId) ?? candidates[0] ?? null;
  const canGenerateOnModel = imageTypes.includes("onModel");
  const hasCandidates = candidates.length > 0;

  function open() {
    clearError();
    setSelectedId(candidates[0]?.id ?? null);
    dialogRef.current?.showModal();
  }

  useImperativeHandle(ref, () => ({ open }));

  function close() {
    dialogRef.current?.close();
  }

  async function save() {
    if (!selected) return;
    if (await choose(selected.id)) close();
  }

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="m-auto w-[min(40rem,calc(100%-2rem))] flex-col gap-5 rounded-xl bg-surface light-surface p-6 text-primary shadow-xl backdrop:bg-overlay open:flex"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="typography-heading-section">
            {hasCandidates ? "Choose a new main image" : "Get a main image that shows only the product"}
          </h2>
          <Button variant="tertiary" leadingIcon="close" onClick={close}>
            Close
          </Button>
        </div>

        {hasCandidates ? (
          <>
            <p id={descriptionId} className="typography-body-sm text-secondary">
              Pick an image that shows only the product, e.g. on a plain background. The change goes to Instant&apos;s
              Review, and your shop updates when you release it there.
            </p>
            <fieldset>
              <legend className="sr-only">Images that clearly show the product</legend>
              <ul role="list" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {candidates.map((image) => {
                  const isSelected = image.id === selected?.id;
                  return (
                    <li key={image.id}>
                      {/* The whole image is the label, so it is a large target on a phone too. */}
                      <label
                        className={[
                          "block cursor-pointer rounded-lg border-2 p-1 has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
                          isSelected ? "border-brand" : "border-transparent hover:border-default",
                        ].join(" ")}
                      >
                        <input
                          type="radio"
                          name="main-image"
                          value={image.id}
                          checked={isSelected}
                          onChange={() => setSelectedId(image.id)}
                          className="sr-only"
                        />
                        <ProductImageFrame image={image} fallbackAlt={productTitle} size={200} />
                        <span className="mt-1 block typography-caption-sm text-secondary">{imageSizeLabel(image)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            {error && (
              <p role="alert" className="typography-caption text-error">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button onClick={save} disabled={!selected || isPending}>
                {isPending ? "Setting…" : "Set as main image"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p id={descriptionId} className="typography-body-sm text-secondary">
              None of the images can be the main image yet. Choose one of these ways:
            </p>
            {/* One card per way, so the user can scan the options instead of reading one long paragraph. */}
            <ul role="list" className="flex flex-col gap-3">
              {untypedCount > 0 && (
                <li className="flex flex-col gap-2 rounded-lg border border-default p-4">
                  <h3 className="typography-label">Mark an existing image in Instant</h3>
                  <p className="typography-body-sm text-secondary">
                    {untypedCount} {untypedCount === 1 ? "image has" : "images have"} no Image type. If one shows only
                    the product:
                  </p>
                  <ol className="list-decimal pl-5 typography-body-sm text-secondary">
                    <li>
                      In Instant, set its Image type to <strong className="text-primary">Packshot</strong> or{" "}
                      <strong className="text-primary">On model studio</strong>.
                    </li>
                    <li>Reload this page.</li>
                  </ol>
                </li>
              )}
              <li className="flex flex-col gap-3 rounded-lg border border-default p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1">
                  <h3 className="typography-label">Generate a new image</h3>
                  <p className="typography-body-sm text-secondary">
                    Make a packshot{canGenerateOnModel ? " or an on-model image" : ""} from one of your images.
                  </p>
                </div>
                {/* Opens on top of this dialog. A generated image is added to the product when it is approved. */}
                <GenerateImagesDialog {...generateProps} />
              </li>
            </ul>
          </>
        )}
      </dialog>
    </>
  );
}
