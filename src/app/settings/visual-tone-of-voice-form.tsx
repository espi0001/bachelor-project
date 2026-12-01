'use client';
/** Form on the Settings page where the store picks a lifestyle style and writes its visual tone of voice. */

import { startTransition, useActionState, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { ErrorMessage } from "@/components/ui/error-message";
import { LIFESTYLE_STYLE_IDS, LIFESTYLE_STYLES, type LifestyleStyle } from "@/lib/photoroom/lifestyle-styles";
import { saveVisualToneOfVoice, type SaveVisualToneOfVoiceState } from "./actions";
import { VISUAL_TONE_OF_VOICE_MAX_LENGTH, VISUAL_TONE_OF_VOICE_TEMPLATE } from "./visual-tone-of-voice";

type VisualToneOfVoiceFormProps = {
  /** The store the form is shown for, so a save never lands on a store connected since. */
  storeId: string;
  /** The saved style, or `null` when the store has none (or one the code no longer knows). */
  initialStyle: LifestyleStyle | null;
  /** The saved text, or `null` when the store has none yet. */
  initialText: string | null;
};

// "" is the "No style" option, the same value the server action reads as no style.
const STYLE_OPTIONS: { value: LifestyleStyle | ""; label: string; description: string }[] = [
  ...LIFESTYLE_STYLE_IDS.map((id) => ({ value: id, ...LIFESTYLE_STYLES[id] })),
  { value: "", label: "No style", description: "Use only your own text below." },
];

export function VisualToneOfVoiceForm({ storeId, initialStyle, initialText }: VisualToneOfVoiceFormProps) {
  const [state, formAction, isPending] = useActionState<SaveVisualToneOfVoiceState, FormData>(
    async (prev, formData) => {
      const result = await saveVisualToneOfVoice(prev, formData);
      // A failed save keeps what was saved before it, so "unsaved changes" still compares with the right values.
      return result.error ? { ...result, savedText: prev.savedText, savedStyle: prev.savedStyle } : result;
    },
    {},
  );
  // Controlled, so it can drive the character count and the "Saved." message. \r\n becomes \n, the same as the
  // save action does, so text saved before that fix still shows "Saved." after an unchanged save.
  const [text, setText] = useState((initialText ?? "").replace(/\r\n/g, "\n"));
  // Controlled, so it can be compared with the saved style.
  const [style, setStyle] = useState<LifestyleStyle | "">(initialStyle ?? "");
  // Only while the fields still hold what was saved. Editing after a save, or during one, hides it again.
  const isSaved =
    !isPending && state.savedText !== undefined && state.savedText === text.trim() && state.savedStyle === style;
  // Compared with the last save on this page, or with what the page loaded if there is none yet.
  const savedText = state.savedText ?? (initialText ?? "").replace(/\r\n/g, "\n").trim();
  const savedStyle = state.savedStyle ?? initialStyle ?? "";
  const hasUnsavedChanges = !isPending && (text.trim() !== savedText || style !== savedStyle);

  // React resets a form after its action runs. That puts the radio buttons back to the style from page load,
  // even though they are controlled. Running the action ourselves skips the reset.
  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    // `action` is kept for submits made before the page has hydrated.
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="storeId" value={storeId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="typography-label text-primary dark:text-zinc-100">Style</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {STYLE_OPTIONS.map((option) => (
            <label
              key={option.value || "none"}
              className="flex cursor-pointer gap-3 rounded-lg border border-default bg-surface p-3 hover:bg-subtle has-checked:border-instant-blue has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-instant-blue dark:border-white/15 dark:bg-zinc-950 dark:hover:bg-white/5 dark:has-checked:border-blue-400 dark:has-focus-visible:outline-blue-400"
            >
              <input
                type="radio"
                name="lifestyleStyle"
                value={option.value}
                checked={style === option.value}
                onChange={() => setStyle(option.value)}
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

      <div className="flex flex-col gap-1">
        <label htmlFor="visual-tone-of-voice" className="typography-label text-primary dark:text-zinc-100">
          Your own details (optional)
        </label>
        <p id="visual-tone-of-voice-hint" className="typography-body-sm text-secondary dark:text-zinc-400">
          Add to the style above, for example colours. If you chose No style, describe the whole look: mood, light,
          background and colours.
        </p>
        <textarea
          id="visual-tone-of-voice"
          name="visualToneOfVoice"
          rows={6}
          maxLength={VISUAL_TONE_OF_VOICE_MAX_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={VISUAL_TONE_OF_VOICE_TEMPLATE}
          aria-describedby="visual-tone-of-voice-hint visual-tone-of-voice-count"
          className="w-full resize-y rounded-lg border border-default bg-surface px-3 py-2 typography-body-sm text-primary placeholder:text-muted focus-ring dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />
        <p id="visual-tone-of-voice-count" className="self-end typography-caption text-muted dark:text-zinc-500">
          {text.length} / {VISUAL_TONE_OF_VOICE_MAX_LENGTH}
        </p>
      </div>

      {/* Always in the DOM, so screen readers announce the message when it changes. */}
      <div aria-live="polite">
        {state.error ? (
          <ErrorMessage>{state.error}</ErrorMessage>
        ) : isSaved ? (
          <p className="typography-body-sm text-success dark:text-green-400">Saved.</p>
        ) : hasUnsavedChanges ? (
          <p className="typography-body-sm text-warning dark:text-amber-300">
            You have unsaved changes. Click Save to keep them.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </Button>
        <p className="typography-body-sm text-secondary dark:text-zinc-400">
          Saved with your store. Disconnecting the store deletes it.
        </p>
      </div>
    </form>
  );
}
