// Comprobación de edad NEUTRAL para los anuncios opcionales. La app envía el año de nacimiento SOLO a esta llamada; el servidor guarda
// únicamente la banda (adulto / no adulto) y cuándo se comprobó: nunca el año ni la fecha. La edad no se deduce del consentimiento UMP.
import { parseBirthYear } from './ads-age-core';
import { refreshAiCredits } from './ai-credits';
import { supabase } from './supabase';

export type AgeResult = { ok: true; band: 'adult' | 'not_adult' } | { ok: false; reason: 'invalid' | 'error' };

export async function submitBirthYear(raw: string): Promise<AgeResult> {
  const year = parseBirthYear(raw);
  if (year === null) return { ok: false, reason: 'invalid' };
  try {
    const { data, error } = await supabase.rpc('set_my_age_band', { p_birth_year: year });
    const band = (data as { band?: string } | null)?.band;
    if (error || (band !== 'adult' && band !== 'not_adult')) return { ok: false, reason: 'error' };
    void refreshAiCredits();
    return { ok: true, band };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
