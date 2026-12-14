'use client';
/**
 * One image type in the generate dialog: a checkbox, and when it is checked, the source image it will be generated from.
 */

import { useId, type ReactNode, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { OptionCard } from "@/components/generate-form/option-card";
import { SourceThumbnail, type SourcePreview } from "@/components/generate-form/source-thumbnail";

export function ImageTypeOption({
  label,
  checked,
  onCheckedChange,
  source,
  onChangeSource,
  changeButtonRef,
  children,
}: {
  /** Shown next to the checkbox, e.g. "Packshot". */
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** The image this type is generated from. Null until one is chosen (a product without images). */
  source: SourcePreview | null;
  /** Called when the user clicks Change to pick another source. */
  onChangeSource: () => void;
  /** Lets the dialog move focus back to Change when the user leaves the source picker. */
  changeButtonRef?: Ref<HTMLButtonElement>;
  /** More cards shown under the source image while checked, e.g. the visual tone of voice. */
  children?: ReactNode;
}) {
  const labelId = useId();

  return (
    <div>
      <label className="flex cursor-pointer items-center gap-3 py-1 typography-body text-primary">
        <Checkbox checked={checked} onCheckedChange={onCheckedChange} />
        <span id={labelId}>{label}</span>
      </label>

      {checked && (
        <div className="mt-2 flex flex-col gap-2">
          <OptionCard
            visual={<SourceThumbnail source={source} className="size-10 sm:size-17.5" />}
            caption="Source image"
            value={source ? source.label : "None chosen yet"}
            action={
              // Described by the type's label, so a screen reader hears which type the button is for.
              <Button ref={changeButtonRef} variant="secondary" onClick={onChangeSource} aria-describedby={labelId}>
                {source ? "Change" : "Choose"}
              </Button>
            }
          />
          {children}
        </div>
      )}
    </div>
  );
}
