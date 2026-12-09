/** Reads the organization's own settings for generating images: the lifestyle style and the visual tone of voice. */

import "server-only";
import { sql } from "@/lib/db";

export type OrganizationSettings = {
  /** The lifestyle style id the organization picked. `null` when none. Check it with `isLifestyleStyle` before use. */
  lifestyleStyle: string | null;
  /** How the organization's lifestyle images should look. `null` until it writes one. */
  visualToneOfVoice: string | null;
};

/**
 * The organization's settings. An organization that never saved any has no row, which means no style and no text.
 * `orgId` must come from `auth()`: it is the only thing that keeps customers apart.
 */
export async function getOrganizationSettings(orgId: string): Promise<OrganizationSettings> {
  const [row] = await sql<{ lifestyle_style: string | null; visual_tone_of_voice: string | null }[]>`
    SELECT lifestyle_style, visual_tone_of_voice FROM organization_settings WHERE auth_org_id = ${orgId}
  `;
  return { lifestyleStyle: row?.lifestyle_style ?? null, visualToneOfVoice: row?.visual_tone_of_voice ?? null };
}
