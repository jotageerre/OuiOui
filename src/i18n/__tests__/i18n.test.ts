// i18n: plurales, números, fechas, cambio de idioma y paridad de catálogos es-ES / en
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatDate, formatNumber, getInterfaceLanguage, isInterfaceLanguage, LEARNING_LANGUAGE, localizedKey, onInterfaceLanguageChange,
  setInterfaceLanguageCore, supportCode, translate,
} from '../core.ts';
import { en } from '../locales/en/index.ts';
import { esES } from '../locales/es-ES/index.ts';

test('el idioma que se aprende es siempre francés', () => {
  assert.equal(LEARNING_LANGUAGE, 'fr');
  assert.equal(supportCode('en'), 'en');
  assert.equal(supportCode('es-ES'), 'es');
  assert.ok(isInterfaceLanguage('en') && isInterfaceLanguage('es-ES') && !isInterfaceLanguage('fr') && !isInterfaceLanguage('es'));
});

test('plurales sin concatenar a mano', () => {
  assert.equal(translate('common.words', { count: 1 }, 'es-ES'), '1 palabra');
  assert.equal(translate('common.words', { count: 2 }, 'es-ES'), '2 palabras');
  assert.equal(translate('common.words', { count: 0 }, 'es-ES'), '0 palabras');
  assert.equal(translate('common.words', { count: 1 }, 'en'), '1 word');
  assert.equal(translate('common.words', { count: 2 }, 'en'), '2 words');
});

test('números y fechas', () => {
  assert.equal(formatNumber(1250, 'es-ES'), '1.250');
  assert.equal(formatNumber(1250, 'en'), '1,250');
  assert.equal(formatNumber(1234567, 'es-ES'), '1.234.567');
  assert.equal(formatNumber(999, 'en'), '999');
  assert.equal(formatNumber(3.5, 'es-ES', 1), '3,5');
  assert.equal(translate('common.xp', { count: 1250 }, 'es-ES'), '1.250 XP');
  assert.equal(translate('common.xp', { count: 1250 }, 'en'), '1,250 XP');
  assert.equal(formatDate('2026-10-03', 'dayMonth', 'es-ES'), '3 de octubre');
  assert.equal(formatDate('2026-10-03', 'dayMonth', 'en'), 'October 3');
  assert.equal(formatDate('2026-10-03', 'monthYear', 'es-ES'), 'octubre de 2026');
  assert.equal(formatDate('2026-10-03', 'dayMonthYear', 'en'), 'October 3, 2026');
});

test('cambio de idioma inmediato y claves de caché por idioma', () => {
  const seen: string[] = [];
  const off = onInterfaceLanguageChange((l) => seen.push(l));
  setInterfaceLanguageCore('en');
  assert.equal(getInterfaceLanguage(), 'en');
  assert.equal(translate('common.cancel'), 'Cancel');
  assert.equal(localizedKey('vocabulary-home'), 'vocabulary-home:en');
  setInterfaceLanguageCore('es-ES');
  assert.equal(translate('common.cancel'), 'Cancelar');
  assert.equal(localizedKey('vocabulary-home'), 'vocabulary-home:es-ES');
  off();
  assert.deepEqual(seen, ['en', 'es-ES']);
});

test('paridad de catálogos: mismas claves, placeholders y plurales', () => {
  const walk = (a: unknown, b: unknown, path: string) => {
    if (typeof a === 'string') {
      assert.equal(typeof b, 'string', `${path} debe ser texto en en`);
      const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');
      assert.equal(ph(b as string), ph(a), `${path}: mismos placeholders`);
      assert.ok((b as string).trim().length > 0, `${path}: no vacío`);
      return;
    }
    assert.equal(typeof b, 'object', `${path} falta en en`);
    const ka = Object.keys(a as object).sort();
    const kb = Object.keys(b as object).sort();
    assert.deepEqual(kb, ka, `${path}: mismas claves`);
    for (const k of ka) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
  };
  walk(esES, en, 'root');
});

test('el selector inicial está en inglés en los dos catálogos', () => {
  assert.equal(translate('onboarding.welcome', undefined, 'es-ES'), 'Welcome to OuiOui');
  assert.equal(translate('onboarding.choose', undefined, 'en'), 'Choose your language');
});
