// Previsión de consumo de IA (ESTIMACIÓN): baseline medido × hipótesis de uso. Lógica pura (se prueba con node --test).

/** Una previsión para `users` alumnos registrados con el perfil dado (low | normal | heavy). */
export function forecast(baseline, { users, profile = 'normal', dailyActive = null }) {
  const p = baseline.profiles[profile];
  if (!p) throw new Error(`Perfil desconocido: ${profile}`);
  const dau = Math.round(users * (dailyActive ?? p.daily_active));
  const price = baseline.pricing;
  const byFeature = {};
  let llmRequests = 0, sttRequests = 0, tokens = 0, audio = 0, cost = 0;
  for (const [feature, perUser] of Object.entries(p.uses)) {
    const b = baseline.features[feature];
    if (!b) continue;
    const req = dau * perUser * (b.retry_factor ?? 1);
    if (b.kind === 'stt') {
      const s = req * b.audio_seconds;
      const billed = req * Math.max(b.audio_seconds, price.stt_min_seconds);
      const c = (billed / 3600) * price.stt_per_hour;
      byFeature[feature] = { requests: req, tokens: 0, audio_seconds: s, cost: c };
      sttRequests += req; audio += s; cost += c;
    } else {
      const t = req * (b.input_tokens + b.output_tokens);
      const c = (req * b.input_tokens * price.llm_input_per_m + req * b.output_tokens * price.llm_output_per_m) / 1e6;
      byFeature[feature] = { requests: req, tokens: t, audio_seconds: 0, cost: c };
      llmRequests += req; tokens += t; cost += c;
    }
  }
  const lim = baseline.provider_limits;
  const peak = baseline.peak_hour_share ?? 0.15;
  return {
    users, profile, dau,
    requests_day: llmRequests + sttRequests,
    llm_requests_day: llmRequests,
    stt_requests_day: sttRequests,
    tokens_day: tokens,
    audio_minutes_day: audio / 60,
    cost_day: cost,
    cost_month: cost * 30,
    tokens_month: tokens * 30,
    audio_minutes_month: (audio / 60) * 30,
    // Picos (hora punta = peak_hour_share del día) frente a los límites por minuto del proveedor
    peak_tpm: (tokens * peak) / 60,
    peak_llm_rpm: (llmRequests * peak) / 60,
    // % de los límites diarios del plan gratuito
    free_tier: {
      llm_tpd_pct: (tokens / lim.llm_tpd) * 100,
      llm_rpd_pct: (llmRequests / lim.llm_rpd) * 100,
      stt_rpd_pct: (sttRequests / lim.stt_rpd) * 100,
      stt_audio_pct: (audio / lim.stt_audio_seconds_day) * 100,
      llm_tpm_peak_pct: (((tokens * peak) / 60) / lim.llm_tpm) * 100,
    },
    by_feature: byFeature,
  };
}

/** ¿Cabe en el plan gratuito? La dimensión más ajustada decide. */
export function fitsFreeTier(f) {
  const worst = Math.max(...Object.values(f.free_tier));
  return { fits: worst <= 100, worst_pct: worst };
}

const n = (x, d = 0) => x.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });

/** Tabla legible (todo marcado como ESTIMATE). */
export function formatForecast(f) {
  const fit = fitsFreeTier(f);
  return [
    `ESTIMATE · ${n(f.users)} usuarios · perfil ${f.profile.toUpperCase()} · DAU ≈ ${n(f.dau)}`,
    `  peticiones/día   ${n(f.requests_day)}  (LLM ${n(f.llm_requests_day)} · STT ${n(f.stt_requests_day)})`,
    `  tokens/día       ${n(f.tokens_day)}   · mes ≈ ${n(f.tokens_month)}`,
    `  audio/día        ${n(f.audio_minutes_day, 1)} min · mes ≈ ${n(f.audio_minutes_month)} min`,
    `  coste estimado   ${n(f.cost_day, 2)} $/día · ${n(f.cost_month, 2)} $/mes (tarifas de ai_pricing)`,
    `  pico             ${n(f.peak_tpm)} tokens/min · ${n(f.peak_llm_rpm, 1)} peticiones LLM/min`,
    `  plan gratuito    TPD ${n(f.free_tier.llm_tpd_pct)} % · RPD ${n(f.free_tier.llm_rpd_pct)} % · audio ${n(f.free_tier.stt_audio_pct)} % · TPM pico ${n(f.free_tier.llm_tpm_peak_pct)} % → ${fit.fits ? 'CABE' : 'NO CABE'}`,
  ].join('\n');
}
