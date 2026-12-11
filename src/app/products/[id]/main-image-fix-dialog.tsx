'use client';
/**
 * "Fix" for the "Clearly shows the product" requirement: a dialog to choose a new main image among the images that
 * show the product on its own, or, when there are none, to generate one.
 */

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, type ComponentProps } from "react";
import { GenerateImagesDialog } from "@/components/generate-form/generate-images-dialog";
import { Button } from "@/components/ui/button";
import type { ProductImage } from "@/lib/product";
import { chooseMainImage } from "./actions";

type MainImageFixDialogProps = {
  /** Images that can be the main image, from mainImageCandidates. */
  candidates: ProductImage[];
  /** How many extra images have no Image type the rules know. One of them may still show the product on its own. */
  untypedCount: number;
  /** The product's Generate dialog, shown when there are no candidates. Also gives the product id and title. */
  generateProps: ComponentProps<typeof GenerateImagesDialog>;
};

export function MainImageFixDialog({ candidates, untypedCount, generateProps }: MainImageFixDialogProps) {
  const { productId, productTitle, imageTypes } = generateProps;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The choice is only valid while the image is still a candidate, e.g. after the page reloaded its data.
  const selected = candidates.find((image) => image.id === selectedId) ?? candidates[0] ?? null;
  const canGenerateOnModel = imageTypes.includes("onModel");

  function open() {
    setError(null);
    setSelectedId(candidates[0]?.id ?? null);
    dialogRef.current?.showModal();
  }

  async function save() {
    if (!selected) return;
    setError(null);
    setIsPending(true);
    try {
      const result = await chooseMainImage(productId, selected.id);
      if (result.ok) {
        dialogRef.current?.close();
        router.refresh();
      } else {
        setError(result.error);
      }
    } catch {
      // The call itself failed (e.g. lost connection or the app was redeployed).
      setError("Could not reach the server. Try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <>
      <Button variant="tertiary" onClick={open} aria-haspopup="dialog">
        Fix
      </Button>

      <dialog
        ref={dialogRef}
        aria-labelledby="main-image-fix-title"
        aria-describedby="main-image-fix-description"
        className="m-auto w-[min(40rem,calc(100%-2rem))] flex-col gap-5 rounded-xl bg-surface p-6 text-primary shadow-xl backdrop:bg-overlay open:flex"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="main-image-fix-title" className="typography-heading-section">
            Choose a main image
          </h2>
          <Button variant="tertiary" leadingIcon="close" onClick={() => dialogRef.current?.close()}>
            Close
          </Button>
        </div>

        {candidates.length > 0 ? (
          <>
            <p id="main-image-fix-description" className="typography-body-sm text-secondary">
              Google requires the main image to clearly show the product. Choose an image that shows the product on its
              own.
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
                        <Image
                          src={image.url}
                          alt={image.altText ?? productTitle}
                          width={200}
                          height={200}
                          className="aspect-square w-full rounded-md bg-subtle object-contain"
                        />
                        <span className="mt-1 block typography-caption-sm text-secondary">
                          {image.width && image.height ? `${image.width} × ${image.height} px` : "Size unknown"}
                        </span>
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
              <Button variant="secondary" onClick={() => dialogRef.current?.close()}>
                Cancel
              </Button>
              <Button onClick={save} disabled={!selected || isPending}>
                {isPending ? "Setting…" : "Set as main image"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p id="main-image-fix-description" className="typography-body-sm text-secondary">
              {untypedCount > 0 ? (
                <>
                  None of this product&apos;s images is marked in Instant as clearly showing the product on its own,
                  which Google requires for the main image. {untypedCount}{" "}
                  {untypedCount === 1 ? "image has" : "images have"} no Image type. If one of them shows the product
                  alone, set its Image type to Packshot or On model studio in Instant and reload this page. Or generate
                  a packshot{canGenerateOnModel ? " or an on-model image" : ""}.
                </>
              ) : (
                <>
                  None of this product&apos;s images clearly shows the product on its own, which Google requires for
                  the main image. Generate a packshot{canGenerateOnModel ? " or an on-model image" : ""} to fix it.
                </>
              )}
            </p>
            <div className="flex justify-end">
              {/* Opens on top of this dialog. A generated image is added to the product when it is approved. */}
              <GenerateImagesDialog {...generateProps} />
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
