/// <reference types="jest" />
// Tests de interfaz · usos gratuitos de IA: contador real del servidor, estado agotado con hora de renovación,
// anuncio recompensado preparado pero deshabilitado, y nada técnico a la vista.
import { act, render } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AiCreditsIndicator } from '@/components/AiCreditsIndicator';
import { I18nProvider } from '@/i18n';
import { t } from '@/i18n/core';
import { refreshAiCredits } from '@/lib/ai-credits';

type Rpc = (name: string, args?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
const g = global as unknown as { __rpc?: Rpc };
const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const server = (over: Record<string, unknown> = {}) => ({ enabled: true, daily_limit: 5, free_used: 2, free_remaining: 3, extra_remaining: 0,
  total_remaining: 3, resets_at: new Date(Date.now() + 3 * 3600_000).toISOString(), ads_enabled: false, ...over });
const load = async (data: unknown) => {
  g.__rpc = (name) => (name === 'get_my_ai_credits' ? Promise.resolve({ data, error: null }) : Promise.resolve({ data: null, error: null }));
  await act(async () => { await refreshAiCredits(); });
};
afterEach(() => { g.__rpc = undefined; });

test('muestra «Usos gratuitos de IA hoy: 3/5» con el saldo real del servidor', async () => {
  await load(server());
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.getByText('Usos gratuitos de IA hoy: 3/5')).toBeTruthy();
  expect(r.queryByText(/anuncio/i)).toBeNull();
});

test('se actualiza tras una evaluación (el servidor devuelve un uso menos)', async () => {
  await load(server());
  const r = render(<AiCreditsIndicator />, { wrapper });
  await load(server({ free_used: 3, free_remaining: 2, total_remaining: 2 }));
  expect(r.getByText('Usos gratuitos de IA hoy: 2/5')).toBeTruthy();
});

test('con 0: «Has utilizado tus 5 usos gratuitos de hoy.» y la hora de renovación; sin botón de anuncio mientras el servidor no lo ofrezca', async () => {
  await load(server({ free_used: 5, free_remaining: 0, total_remaining: 0 }));
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.getByText('Has utilizado tus 5 usos gratuitos de hoy.')).toBeTruthy();
  expect(r.getByText(/Se renuevan (hoy|mañana) a las \d\d:\d\d\./)).toBeTruthy();
  expect(r.queryByText(t('errors.ai.credits.watchAd'))).toBeNull();
});

test('distingue usos gratuitos y créditos extra', async () => {
  await load(server({ free_used: 5, free_remaining: 0, extra_remaining: 2, total_remaining: 2 }));
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(r.getByText('Usos gratuitos de IA hoy: 0/5 · +2 usos extra')).toBeTruthy();
});

test('cupo no activo o respuesta corrupta: no se muestra nada (nunca se inventa un contador)', async () => {
  await load(server({ enabled: false }));
  expect(render(<AiCreditsIndicator />, { wrapper }).toJSON()).toBeNull();
  await load({ basura: true });   // respuesta no válida: se conserva el último estado conocido (cupo no activo)
  expect(render(<AiCreditsIndicator />, { wrapper }).toJSON()).toBeNull();
});

test('nada técnico a la vista: ni tokens, ni costes, ni proveedor', async () => {
  await load(server({ free_used: 5, free_remaining: 0, total_remaining: 0 }));
  const r = render(<AiCreditsIndicator />, { wrapper });
  expect(JSON.stringify(r.toJSON())).not.toMatch(/token|coste|cost|groq|anthropic|claude|haiku|whisper/i);
});
