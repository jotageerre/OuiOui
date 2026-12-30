// Sistema de diseño de OuiOui: tokens de color, espaciado, radios y tipografía.
// Paleta sacada del logo (cielo, boina marina, bufanda roja), ajustada para
// cumplir WCAG AA (≥ 4,5:1) en texto normal sobre los fondos en que se usa.
import type { TextStyle } from 'react-native';
import type { Level } from '@/lib/types';

const palette = {
  primary: '#1D5BD8',     // azul del pájaro · CTA principal, enlaces (5,9:1 con blanco)
  primaryDark: '#122B6B', // boina · títulos sobre claro, fondos oscuros
  secondary: '#C8102E',   // bufanda · solo acentos puntuales y acciones destructivas (5,9:1)
  background: '#F4F7FC',
  surface: '#FFFFFF',
  text: '#13204A',        // 14,7:1 sobre background
  muted: '#56627F',       // 5,7:1 sobre background · textos secundarios
  border: '#D8E1EF',
  success: '#15803D',     // 5,0:1 con blanco
  successBg: '#E8F6EE',
  warning: '#8A5A00',     // texto de aviso (5,4:1 sobre warningBg)
  warningBg: '#FFF4D6',
  caution: '#B45309',     // naranja de "difícil"/"regular" (5,0:1 con blanco y sobre blanco)
  error: '#B91C1C',       // 5,7:1 sobre errorBg
  errorBg: '#FDECEC',
  successBorder: '#A7DCBB',
  errorBorder: '#F3B4B4',
  onPrimary: '#FFFFFF',   // texto sobre primary, secondary, success y niveles
  selected: '#E6EEFD',
  gold: '#F5C518',        // solo gamificación (XP, gemas, corona); el texto encima, primaryDark
  locked: '#DDE3EE',
  lockedText: '#4E5A75',
  overlay: 'rgba(19,32,74,0.45)',
};

export const colors = {
  ...palette,
  // Alias heredados (mismo valor que el token nuevo). En código nuevo, usa los tokens de arriba.
  bg: palette.background,
  card: palette.surface,
  accent: palette.secondary,
  cream: palette.onPrimary,
  selectedBg: palette.selected,
  sky: '#0A6AA8', // azul cielo oscurecido: 5,8:1 con blanco
};

export const levelColors: Record<Level, string> = {
  A2: colors.sky,
  B1: colors.primary,
  B2: colors.primaryDark,
  C1: '#5B2A86',   // morado: distingue el nivel más alto sin competir con el oro de la gamificación
};

/** Espaciado (múltiplos de 4). */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Radios de esquina. */
export const radii = { small: 8, medium: 12, large: 16, pill: 999 } as const;
/** @deprecated usa radii.large */
export const radius = radii.large;

/** Escala tipográfica (tamaños en dp; respetan el tamaño de letra del sistema). */
export const type = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: '900', color: palette.text },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '900', color: palette.text },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '800', color: palette.text },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400', color: palette.text },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: palette.muted },
} as const satisfies Record<string, TextStyle>;

/** Altura mínima de cualquier elemento táctil (accesibilidad). */
export const TOUCH_MIN = 48;

// Sombra suave común (iOS usa shadow*, Android elevation). Sin brillos ni cristal.
export const shadow = {
  shadowColor: palette.text,
  shadowOpacity: 0.1,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
} as const;

// Nombre largo de cada nivel MCER
export const levelNames: Record<Level, string> = {
  A2: 'Plataforma',
  B1: 'Umbral',
  B2: 'Avanzado',
  C1: 'Autonomía',
};

// Meta de puntos semanal que se muestra en la barra de progreso
export const WEEKLY_GOAL = 200;
