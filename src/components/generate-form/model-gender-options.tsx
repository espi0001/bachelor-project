'use client';
/**
 * Lets the user choose a woman or a man as the AI model for one image type in the generate dialog, as a row of radio
 * buttons under the type's source image (Figma 722:1906).
 */

import { Radio } from "@/components/ui/radio";
import { MODEL_GENDER_LABELS, MODEL_GENDERS, type ModelGender } from "@/lib/photoroom/model-genders";

export function ModelGenderOptions({
  typeLabel,
  name,
  value,
  onChange,
}: {
  /** The image type the choice is for, e.g. "Lifestyle". Two types can show this at once, so it names the group. */
  typeLabel: string;
  /** The radio group's name. Unique per image type and dialog, so the groups do not share one choice. */
  name: string;
  value: ModelGender;
  onChange: (value: ModelGender) => void;
}) {
  return (
    // A fieldset, so a screen reader hears "Model for Lifestyle" with each option: "On model" and "Lifestyle" can both
    // show the choice, and the same name twice would not say which one it changes. Indented like OptionCard.
    <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:ml-8">
      <legend className="float-left typography-label text-primary">
        Model<span className="sr-only"> for {typeLabel}</span>:
      </legend>
      <div className="flex gap-6">
        {MODEL_GENDERS.map((gender) => (
          <label key={gender} className="flex cursor-pointer items-center gap-2.5 typography-body-sm text-primary">
            <Radio name={name} value={gender} checked={value === gender} onSelect={() => onChange(gender)} />
            {MODEL_GENDER_LABELS[gender]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
