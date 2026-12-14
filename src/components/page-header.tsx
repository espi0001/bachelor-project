/**
 * The header at the top of a page: title and a short description (Figma "Header", 196:1631).
 * Each page passes its own text.
 */

import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  description?: ReactNode;
};

export function PageHeader({ title, description }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-1">
      <h1 className="typography-heading-page text-primary dark:text-zinc-100">{title}</h1>
      {description ? <p className="typography-body-sm text-secondary dark:text-zinc-400">{description}</p> : null}
    </header>
  );
}
