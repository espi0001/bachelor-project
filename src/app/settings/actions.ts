'use server';
/** Server actions for the Settings page and the generate dialog: saving the lifestyle style and visual tone of voice. */

import { auth } from '@clerk/nextjs/server';
import { sql } from '@/lib/db';
import { isLifestyleStyle, type LifestyleStyle } from '@/lib/photoroom/lifestyle-styles';
import { VISUAL_TONE_OF_VOICE_MAX_LENGTH } from './visual-tone-of-voice';

export type SaveVisualToneOfVoiceState = {
  error?: string;
  /** The text as saved (trimmed, '' when cleared), so the form can tell whether the draft is still saved. */
  savedText?: string;
  /** The style as saved ('' when none), for the same reason. */
  savedStyle?: LifestyleStyle | '';
};

/**
 * Saves the organization's lifestyle style and visual tone of voice. An empty value clears either; with neither,
 * generation uses the default prompt. Every member may save it.
 */
export async function saveVisualToneOfVoice(
  _prev: SaveVisualToneOfVoiceState,
  formData: FormData,
): Promise<SaveVisualToneOfVoiceState> {
  const { orgId } = await auth();
  if (!orgId) return { error: 'Select an organization first.' };

  // Browsers submit textarea line breaks as \r\n. Store \n, as the field holds it, so the saved text
  // matches the draft (the form compares them to show "Saved.").
  const text = String(formData.get('visualToneOfVoice') ?? '').replace(/\r\n/g, '\n').trim();
  if (text.length > VISUAL_TONE_OF_VOICE_MAX_LENGTH) {
    return { error: `Keep the text under ${VISUAL_TONE_OF_VOICE_MAX_LENGTH} characters.` };
  }

  // '' is the "No style" option. Anything else must be one of our ids, because the browser can send any value.
  const styleFromForm = String(formData.get('lifestyleStyle') ?? '');
  if (styleFromForm !== '' && !isLifestyleStyle(styleFromForm)) {
    return { error: 'Choose one of the styles.' };
  }
  const style = styleFromForm === '' ? null : styleFromForm;

  try {
    // The row is created on the first save. orgId comes from auth(), so an organization only writes its own row.
    await sql`
      INSERT INTO organization_settings (auth_org_id, lifestyle_style, visual_tone_of_voice, updated_at)
      VALUES (${orgId}, ${style}, ${text || null}, now())
      ON CONFLICT (auth_org_id) DO UPDATE
      SET lifestyle_style = EXCLUDED.lifestyle_style,
          visual_tone_of_voice = EXCLUDED.visual_tone_of_voice,
          updated_at = EXCLUDED.updated_at
    `;
  } catch (e) {
    console.error('Failed to save visual tone of voice', e);
    return { error: 'The visual tone of voice could not be saved. Try again.' };
  }

  return { savedText: text, savedStyle: style ?? '' };
}

/**
 * Saves only the organization's lifestyle style ('' for no style) and keeps its own details. Used from the generate
 * dialog, which changes the style without showing the text.
 */
export async function saveLifestyleStyle(styleFromBrowser: string): Promise<{ error?: string }> {
  const { orgId } = await auth();
  if (!orgId) return { error: 'Select an organization first.' };

  // '' is "No style". Anything else must be one of our ids, because the browser can send any value.
  if (styleFromBrowser !== '' && !isLifestyleStyle(styleFromBrowser)) {
    return { error: 'Choose one of the styles.' };
  }
  const style = styleFromBrowser === '' ? null : styleFromBrowser;

  try {
    // The row is created on the first save. orgId comes from auth(), so an organization only writes its own row.
    await sql`
      INSERT INTO organization_settings (auth_org_id, lifestyle_style, updated_at)
      VALUES (${orgId}, ${style}, now())
      ON CONFLICT (auth_org_id) DO UPDATE
      SET lifestyle_style = EXCLUDED.lifestyle_style,
          updated_at = EXCLUDED.updated_at
    `;
  } catch (e) {
    console.error('Failed to save lifestyle style', e);
    return { error: 'The style could not be saved for your organization. Try again.' };
  }

  return {};
}
