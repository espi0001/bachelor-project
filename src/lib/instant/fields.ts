/** Reads the options of a select field in the organization's Instant catalog, e.g. the media's "Image type". */

import "server-only";
import { instantFetch } from "./client";

/** One option of a select field. The key is what a media's field value holds; the labels are per locale. */
export type FieldOption = { key: string; labels: Record<string, string> };

type InstantFieldOptionPage = {
  data: FieldOption[];
  meta: { last_page: number };
};

/** True when one of the option's labels, in any locale, is `name`. Instant compares labels without case. */
export function optionHasLabel(option: FieldOption, name: string): boolean {
  const wanted = name.trim().toLowerCase();
  return Object.values(option.labels).some((label) => label.trim().toLowerCase() === wanted);
}

/**
 * Every option of the field, from every page of GET /pim/fields/{field}/options. Option keys differ per catalog, so
 * code matches on the labels. Throws InstantApiError if Instant refuses the request.
 */
export async function getFieldOptions(fieldId: string): Promise<FieldOption[]> {
  const options: FieldOption[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const result = await instantFetch<InstantFieldOptionPage>(`/pim/fields/${fieldId}/options?page=${page}`);
    options.push(...result.data);
    lastPage = result.meta.last_page;
    page++;
  } while (page <= lastPage);
  return options;
}
