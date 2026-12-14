/**
 * Shows which visual tone of voice a lifestyle image will use, with a Change button that opens the style picker.
 */

import { useId, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { OptionCard } from "@/components/generate-form/option-card";
import { LIFESTYLE_STYLES, type LifestyleStyle } from "@/lib/photoroom/lifestyle-styles";

export function ToneOfVoiceCard({
  style,
  hasOwnDetails,
  isOnlyThisRun,
  onChange,
  changeButtonRef,
}: {
  /** The style the images will use, or "" for none. */
  style: LifestyleStyle | "";
  /** Whether the organization wrote its own details in Settings. They are always used. */
  hasOwnDetails: boolean;
  /** True when the style differs from the one saved in Settings, so it only applies to these images. */
  isOnlyThisRun: boolean;
  onChange: () => void;
  /** Lets the dialog move focus back to Change when the user leaves the picker. */
  changeButtonRef?: Ref<HTMLButtonElement>;
}) {
  const captionId = useId();

  return (
    <OptionCard
      visual={
        <div
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-md bg-subtle text-secondary sm:size-12"
        >
          <Icon name="brands" />
        </div>
      }
      caption={isOnlyThisRun ? "Visual tone of voice · only these images" : "Visual tone of voice"}
      captionId={captionId}
      value={summary(style, hasOwnDetails)}
      action={
        // Described by the caption, so a screen reader hears what "Change" changes.
        <Button ref={changeButtonRef} variant="secondary" onClick={onChange} aria-describedby={captionId}>
          Change
        </Button>
      }
    />
  );
}

/** E.g. "Urban", "Urban + your own details" or "Not set". */
function summary(style: LifestyleStyle | "", hasOwnDetails: boolean): string {
  const label = style ? LIFESTYLE_STYLES[style].label : null;
  if (label) return hasOwnDetails ? `${label} + your own details` : label;
  return hasOwnDetails ? "Your own details" : "Not set";
}
