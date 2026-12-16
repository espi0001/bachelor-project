/** Integration test: saving settings changes only the signed-in organization's own row. */

import { afterAll, beforeEach, expect, it } from "vitest";

import { saveLifestyleStyle, saveVisualToneOfVoice } from "@/app/settings/actions";
import { sql } from "@/lib/db";
import { getOrganizationSettings } from "@/lib/organization-settings";
import { actAsOrganization, deleteTestRows, testOrgId } from "@/test/integration-helpers";

const orgA = testOrgId();
const orgB = testOrgId();

beforeEach(async () => {
  await deleteTestRows([orgA, orgB]);
  await sql`
    INSERT INTO organization_settings (auth_org_id, lifestyle_style, visual_tone_of_voice)
    VALUES (${orgB}, 'cozy', 'Organization B text')
  `;
});

afterAll(async () => {
  await deleteTestRows([orgA, orgB]);
  await sql.end();
});

it("saving the visual tone of voice leaves another organization's row unchanged", async () => {
  // Arrange
  actAsOrganization(orgA);
  const form = new FormData();
  form.set("lifestyleStyle", "urban");
  form.set("visualToneOfVoice", "Organization A text");

  // Act
  const result = await saveVisualToneOfVoice({}, form);

  // Assert
  expect(result.error).toBeUndefined();
  expect(await getOrganizationSettings(orgA)).toEqual({ lifestyleStyle: "urban", visualToneOfVoice: "Organization A text" });
  expect(await getOrganizationSettings(orgB)).toEqual({ lifestyleStyle: "cozy", visualToneOfVoice: "Organization B text" });
});

it("saving the lifestyle style leaves another organization's row unchanged", async () => {
  // Arrange
  actAsOrganization(orgA);

  // Act
  const result = await saveLifestyleStyle("outdoors");

  // Assert
  expect(result.error).toBeUndefined();
  expect((await getOrganizationSettings(orgA)).lifestyleStyle).toBe("outdoors");
  expect(await getOrganizationSettings(orgB)).toEqual({ lifestyleStyle: "cozy", visualToneOfVoice: "Organization B text" });
});
