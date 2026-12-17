'use client';
/**
 * Lets the user choose a woman or a man as the AI model for one image type in the generate dialog. Looks like the
 * other cards under a checked image type (see OptionCard).
 */

import { Icon } from "@/components/ui/icon";
import { MODEL_GENDER_LABELS, MODEL_GENDERS, type ModelGender } from "@/lib/photoroom/model-genders";

export function ModelGenderCard({
  name,
  value,
  onChange,
}: {
  /** The radio group's name. Unique per image type and dialog, so the groups do not share one choice. */
  name: string;
  value: ModelGender;
  onChange: (value: ModelGender) => void;
}) {
  return (
    // A fieldset, so a screen reader hears "Model" with each option.
    <fieldset className="flex items-center gap-3 rounded-lg border border-default p-3 sm:ml-8 sm:gap-4">
      {/* First child, as HTML requires. Hidden, since the caption below shows the same word. */}
      <legend className="sr-only">Model</legend>
      <div
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-md bg-subtle text-secondary sm:size-17.5"
      >
        <Icon name="team" />
      </div>
      <div className="min-w-0 flex-1">
        {/* Hidden on mobile, like OptionCard's caption; the options say enough there. */}
        <p aria-hidden="true" className="typography-body-sm text-secondary max-sm:hidden">
          Model
        </p>
        <p className="typography-label text-primary max-sm:hidden">The same person on every image</p>
      </div>
      <div className="flex gap-2">
        {MODEL_GENDERS.map((gender) => (
          <label
            key={gender}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-default px-3 py-2 typography-label text-primary hover:bg-subtle has-checked:border-instant-blue has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-instant-blue dark:border-white/15 dark:hover:bg-white/5 dark:has-checked:border-blue-400 dark:has-focus-visible:outline-blue-400"
          >
            <input
              type="radio"
              name={name}
              value={gender}
              checked={value === gender}
              onChange={() => onChange(gender)}
              className="accent-instant-blue"
            />
            {MODEL_GENDER_LABELS[gender]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
