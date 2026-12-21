'use client';
/**
 * The step in the generate dialog where the user picks the lifestyle style for these images, and can also save it
 * for the whole organization.
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { saveLifestyleStyle } from "@/app/settings/actions";
import { DialogStep } from "@/components/generate-form/dialog-step";
import { LifestyleStyleRadios } from "@/components/lifestyle-style-radios";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorMessage } from "@/components/ui/error-message";
import type { LifestyleStyle } from "@/lib/photoroom/lifestyle-styles";

export function ToneOfVoicePicker({
  current,
  hasOwnDetails,
  onSaved,
  onUse,
  onBack,
}: {
  /** The style chosen so far in the dialog, or "" for none. */
  current: LifestyleStyle | "";
  hasOwnDetails: boolean;
  /** Called when the style was saved for the organization, even if the picker was closed while saving. */
  onSaved: (style: LifestyleStyle | "") => void;
  /** Called with the chosen style, only while the picker is still open. */
  onUse: (style: LifestyleStyle | "") => void;
  onBack: () => void;
}) {
  // Radios outside a form are grouped by name across the whole page, and the product page has this dialog twice.
  const radioName = useId();
  const [style, setStyle] = useState(current);
  const [saveForOrganization, setSaveForOrganization] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Closing the dialog during a save removes this picker. The save's answer must then not pick a style or close a
  // picker opened later, so it checks this first.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  async function use() {
    if (!saveForOrganization) {
      onUse(style);
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const result = await saveLifestyleStyle(style);
      if (result.error) {
        if (isOpen.current) setError(result.error);
        return;
      }
      onSaved(style);
      if (isOpen.current) onUse(style);
    } catch {
      if (isOpen.current) setError("Could not reach the server. Try again.");
    } finally {
      if (isOpen.current) setIsSaving(false);
    }
  }

  return (
    <DialogStep
      top={
        <>
          <p className="typography-label text-primary">For: Lifestyle</p>
          <p className="typography-body-sm text-secondary">
            {hasOwnDetails
              ? "Your own details from Settings are added to the style you choose."
              : "The lifestyle image is made in the style you choose."}{" "}
            <Link href="/settings" className="rounded-sm focus-ring underline hover:text-primary">
              Edit your own details in Settings
            </Link>
          </p>
        </>
      }
      bottom={
        <div className="flex flex-col gap-3">
          <label className="flex cursor-pointer items-center gap-3 typography-body-sm text-primary">
            <Checkbox checked={saveForOrganization} onCheckedChange={setSaveForOrganization} disabled={isSaving} />
            Also save for my organization, so every member and every later image uses it
          </label>
          {error && <ErrorMessage>{error}</ErrorMessage>}
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button variant="secondary" onClick={onBack} disabled={isSaving}>
            Back
          </Button>
          <Button onClick={use} disabled={isSaving}>
            {isSaving ? "Saving…" : "Use this style"}
          </Button>
        </div>
      }
    >
      {/* Locked while saving: use() already sent the style, so a change now would be dropped when the picker closes. */}
      <LifestyleStyleRadios name={radioName} value={style} onChange={setStyle} disabled={isSaving} />
    </DialogStep>
  );
}
