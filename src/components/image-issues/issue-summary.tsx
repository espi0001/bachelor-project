"use client";
/** A list of image issues (product list, overview, product page): the main issue with a severity mark, and "+N more" that opens the rest (Figma 522:2389). */

import { useId, useState } from "react";
import type { RuleSeverity } from "@/lib/image-rules/catalog";

/** One line in the list. `not_checked` is for a rule that could not be checked, e.g. an image without a size. */
export type IssueLine = { severity: RuleSeverity; text: string };

// Figma has a red or amber dot. Red and amber look alike to colour-blind users (WCAG 1.4.1), so each severity
// gets its own shape too: the same glyphs as the status badge.
const SEVERITY_MARK: Record<IssueLine["severity"], { glyph: string; classes: string }> = {
  error: { glyph: "✕", classes: "text-error dark:text-red-400" },
  attention: { glyph: "!", classes: "text-warning dark:text-amber-300" },
  not_checked: { glyph: "?", classes: "text-secondary dark:text-zinc-400" },
};

const SEVERITY_LABEL: Record<IssueLine["severity"], string> = {
  error: "Error:",
  attention: "Warning:",
  not_checked: "Not checked:",
};

type IssueSummaryProps = {
  /** Most serious first. Must not be empty. */
  issues: IssueLine[];
};

export function IssueSummary({ issues }: IssueSummaryProps) {
  const [isOpen, setIsOpen] = useState(false);
  const restId = useId();
  const [main, ...rest] = issues;

  return (
    // Figma's issue text is 14/24; caption-sm is 14/20, so the line height is set here.
    <div className="flex flex-col gap-1 typography-caption-sm leading-6 text-primary dark:text-zinc-100">
      <IssueText issue={main} />
      {isOpen && (
        <ul id={restId} role="list" className="flex flex-col gap-1">
          {rest.map((issue) => (
            <li key={issue.text}>
              <IssueText issue={issue} />
            </li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        // Not <details>, because its toggle always comes first and this one goes under the list.
        // pl-5 lines the text up with the issue text: the 12px mark plus the 8px gap.
        // relative z-10: in a product card it sits above the card's link, so a click opens the list instead of the product page.
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={restId}
          onClick={() => setIsOpen(!isOpen)}
          className="relative z-10 w-fit cursor-pointer rounded-sm pl-5 text-left text-secondary underline hover:text-primary focus-ring dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          {isOpen ? "Show less" : `+${rest.length} more`}
        </button>
      )}
    </div>
  );
}

function IssueText({ issue }: { issue: IssueLine }) {
  return (
    <p className="flex items-start gap-2">
      {/* Fixed width, so the text lines up whichever glyph is shown. */}
      <span aria-hidden="true" className={`w-3 shrink-0 text-center font-semibold ${SEVERITY_MARK[issue.severity].classes}`}>
        {SEVERITY_MARK[issue.severity].glyph}
      </span>
      {/* Screen readers do not get the glyph, so they get the severity as text. */}
      <span className="sr-only">{SEVERITY_LABEL[issue.severity]}</span>
      <span className="min-w-0 wrap-anywhere">{issue.text}</span>
    </p>
  );
}
