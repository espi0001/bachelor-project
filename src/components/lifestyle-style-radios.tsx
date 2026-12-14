'use client';
/** The list of lifestyle styles as radio cards, plus "No style". Used in Settings and in the generate dialog. */

import { LIFESTYLE_STYLE_IDS, LIFESTYLE_STYLES, type LifestyleStyle } from "@/lib/photoroom/lifestyle-styles";

// "" is the "No style" option, the same value the server actions read as no style.
const STYLE_OPTIONS: { value: LifestyleStyle | ""; label: string; description: string }[] = [
  ...LIFESTYLE_STYLE_IDS.map((id) => ({ value: id, ...LIFESTYLE_STYLES[id] })),
  { value: "", label: "No style", description: "Use only your own details." },
];

export function LifestyleStyleRadios({
  name,
  value,
  onChange,
  disabled = false,
}: {
  /** The radio group's name, and the field name when the list is in a form. */
  name: string;
  value: LifestyleStyle | "";
  onChange: (value: LifestyleStyle | "") => void;
  /** Locks every option, e.g. while the choice is being saved. */
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-2">
      <legend className="typography-label text-primary dark:text-zinc-100">Style</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {STYLE_OPTIONS.map((option) => (
          <label
            key={option.value || "none"}
            className="flex cursor-pointer gap-3 rounded-lg border border-default bg-surface p-3 hover:bg-subtle has-checked:border-instant-blue has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-instant-blue dark:border-white/15 dark:bg-zinc-950 dark:hover:bg-white/5 dark:has-checked:border-blue-400 dark:has-focus-visible:outline-blue-400 has-disabled:cursor-not-allowed has-disabled:opacity-60 has-disabled:hover:bg-surface dark:has-disabled:hover:bg-zinc-950"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="mt-1 accent-instant-blue"
            />
            <span className="flex flex-col">
              <span className="typography-label text-primary dark:text-zinc-100">{option.label}</span>
              <span className="typography-body-sm text-secondary dark:text-zinc-400">{option.description}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
