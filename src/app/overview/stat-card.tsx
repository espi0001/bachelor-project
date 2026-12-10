/** One overview figure: a label, a number and a short explanation. */

import { Card } from "@/components/ui/card";

type StatCardProps = {
  label: string;
  value: string;
  detail: string;
};

export function StatCard({ label, value, detail }: StatCardProps) {
  return (
    <Card as="section" className="flex flex-col gap-1 p-4">
      <h2 className="typography-body-sm text-secondary dark:text-zinc-400">{label}</h2>
      <p className="typography-heading-page text-primary dark:text-zinc-100">{value}</p>
      <p className="typography-body-sm text-muted dark:text-zinc-500">{detail}</p>
    </Card>
  );
}
