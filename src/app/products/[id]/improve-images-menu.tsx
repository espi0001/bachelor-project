'use client';
/**
 * "Improve images" button in the product page header. It folds out the ways to improve the product's images (main
 * image, generate, upscale, alt text), each saying what it would fix, and opens that option's dialog.
 */

import { useEffect, useId, useRef, useState, type ComponentProps, type RefObject } from "react";
import type { DialogHandle } from "@/components/generate-form/dialog-parts";
import { GenerateImagesDialog } from "@/components/generate-form/generate-images-dialog";
import { UpscaleImagesDialog } from "@/components/generate-form/upscale-images-dialog";
import { Button } from "@/components/ui/button";
import type { ProductImage } from "@/lib/product";
import { upscalePlan } from "@/lib/upscale";
import { AltTextDialog } from "./alt-text-dialog";
import { MainImageFixDialog, type MainImageFix } from "./main-image-fix-dialog";

/** One option in the menu. `disabledReason` replaces the description when the option has nothing to do. */
type MenuOption = {
  key: string;
  label: string;
  description: string;
  disabledReason?: string;
  dialog: RefObject<DialogHandle | null>;
};

function countText(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function ImproveImagesMenu({
  productId,
  productTitle,
  images,
  generateProps,
  mainImageFix,
}: {
  productId: string;
  productTitle: string;
  /** The product's images, main image first. */
  images: ProductImage[];
  /** Everything the generate dialog needs. The page builds it, as the main image Fix dialog uses the same. */
  generateProps: ComponentProps<typeof GenerateImagesDialog>;
  /** What the main image fix needs, or null when the main image already shows only the product. */
  mainImageFix: MainImageFix | null;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const mainImageRef = useRef<DialogHandle>(null);
  const generateRef = useRef<DialogHandle>(null);
  const upscaleRef = useRef<DialogHandle>(null);
  const altTextRef = useRef<DialogHandle>(null);

  // The same counts as the requirements panel, so the menu and the checklist agree.
  const upscalePlans = images.map((image) => upscalePlan(image.width, image.height));
  const upscalableCount = upscalePlans.filter((plan) => plan.ok).length;
  // "Large enough" only when every image meets the size requirement. An image can also be blocked for being too small
  // or narrow to upscale, or for an unknown size, and then it still fails the requirement.
  const isEveryImageLargeEnough = upscalePlans.every((plan) => !plan.ok && plan.block === "meets-requirements");
  const missingAltCount = images.filter((image) => !image.altText?.trim()).length;
  const noImages = "The product has no images yet";

  const candidateCount = mainImageFix?.candidates.length ?? 0;

  const options: MenuOption[] = [
    {
      key: "main-image",
      label: "Choose another main image",
      // With no image that works, the dialog shows how to get one: mark an image in Instant, or generate one.
      description:
        candidateCount > 0
          ? candidateCount === 1
            ? "1 extra image works"
            : `${candidateCount} extra images work`
          : "No image works yet: mark or generate one",
      disabledReason: mainImageFix ? undefined : "The main image already shows only the product",
      dialog: mainImageRef,
    },
    {
      key: "generate",
      label: "Generate image",
      description: "New packshot, model or lifestyle image",
      disabledReason: generateProps.disabledReason,
      dialog: generateRef,
    },
    {
      key: "upscale",
      label: "Upscale image",
      description: `${countText(upscalableCount, "image", "images")} too small`,
      disabledReason:
        images.length === 0
          ? noImages
          : isEveryImageLargeEnough
            ? "Every image is large enough"
            : upscalableCount === 0
              ? "No image can be upscaled"
              : undefined,
      dialog: upscaleRef,
    },
    {
      key: "alt-text",
      label: "Generate alt text",
      description: `${countText(missingAltCount, "image", "images")} missing alt text`,
      disabledReason: images.length === 0 ? noImages : missingAltCount === 0 ? "Every image has alt text" : undefined,
      dialog: altTextRef,
    },
  ];

  // A click outside closes the menu. Only listened for while it is open.
  useEffect(() => {
    if (!isOpen) return;
    function closeOnOutsideClick(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [isOpen]);

  function choose(option: MenuOption) {
    // Focus goes to the menu button before the dialog opens: the dialog gives focus back to what had it, and the
    // option itself disappears with the menu.
    buttonRef.current?.focus();
    setIsOpen(false);
    option.dialog.current?.open();
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === "Escape" && isOpen) {
          setIsOpen(false);
          buttonRef.current?.focus();
        }
      }}
      // Tabbing out of the menu closes it, like a click outside.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
    >
      <Button
        ref={buttonRef}
        trailingIcon="chevron-down"
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={() => setIsOpen((current) => !current)}
      >
        Improve images
      </Button>

      {/* A disclosure, not role="menu": a short list of buttons that Tab moves through needs no arrow-key handling. */}
      <ul
        id={menuId}
        hidden={!isOpen}
        className="absolute right-0 z-20 mt-2 flex w-72 flex-col gap-1 rounded-lg border border-default bg-surface p-1.5 shadow-lg dark:border-white/15 dark:bg-zinc-950 max-sm:left-0 max-sm:right-auto"
      >
        {options.map((option) => {
          const detailId = `${menuId}-${option.key}`;
          return (
            <li key={option.key}>
              <button
                type="button"
                onClick={() => choose(option)}
                disabled={Boolean(option.disabledReason)}
                aria-describedby={detailId}
                className="flex w-full flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left hover:bg-subtle focus-ring dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                <span
                  className={`typography-label ${option.disabledReason ? "text-muted dark:text-zinc-500" : "text-primary dark:text-zinc-100"}`}
                >
                  {option.label}
                </span>
                <span id={detailId} className="typography-body-sm text-secondary dark:text-zinc-400">
                  {option.disabledReason ?? option.description}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {mainImageFix && <MainImageFixDialog {...mainImageFix} ref={mainImageRef} />}
      <GenerateImagesDialog {...generateProps} hasButton={false} ref={generateRef} />
      <UpscaleImagesDialog
        productId={productId}
        productTitle={productTitle}
        images={images}
        hasButton={false}
        ref={upscaleRef}
      />
      <AltTextDialog productId={productId} productTitle={productTitle} images={images} ref={altTextRef} />
    </div>
  );
}
