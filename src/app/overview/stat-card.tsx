/** One overview figure: a label, a number and a short explanation, with an optional status icon in the corner. */

import { Card } from "@/components/ui/card";
import { StatusIcon, type StatusIconVariant } from "@/components/ui/status-icon";

type StatCardProps = {
  label: string;
  value: string;
  detail: string;
  /** Shows the status icon in the top right corner, to draw attention to the card. */
  status?: StatusIconVariant;
};

export function StatCard({ label, value, detail, status }: StatCardProps) {
  return (
    <Card as="section" className="flex flex-col gap-1 p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="typography-body-sm text-secondary dark:text-zinc-400">{label}</h2>
        {/* Hidden from screen readers: the label already says what the icon shows. */}
        {status && (
          <span aria-hidden="true" className="flex">
            <StatusIcon variant={status} />
          </span>
        )}
      </div>
      <p className="typography-heading-page text-primary dark:text-zinc-100">{value}</p>
      <p className="typography-body-sm text-muted dark:text-zinc-500">{detail}</p>
    </Card>
  );
}
