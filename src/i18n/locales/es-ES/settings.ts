// La pantalla de primer arranque se muestra SIEMPRE en inglés (todavía no hay idioma elegido):
// por eso `onboarding` tiene el mismo texto en los dos catálogos.
export const onboarding = {
  welcome: 'Welcome to OuiOui',
  choose: 'Choose your language',
  later: 'You can change this later in Settings.',
  a11yChoose: 'Use {{name}} as the app language',
};

export const settings = {
  title: 'Ajustes',
  language: 'Idioma',
  languageHint: 'El idioma de la app y de las explicaciones. Siempre aprendes francés.',
  languageChanged: 'Idioma cambiado',
  currentLevel: 'Nivel actual',
  newPerDay: 'Palabras nuevas por día',
  reviewLimit: 'Repasos máximos por día',
  reviewLimitHint: 'Si hay más repasos pendientes, los más atrasados van primero y el resto espera al día siguiente. No cambia tus intervalos.',
  noLimit: 'Sin límite',
  showIpa: 'Mostrar fonética (IPA)',
  soundTitle: 'Sonido y vibración',
  soundEffects: 'Efectos de sonido',
  vibration: 'Vibración',
  soundHint: 'Los audios de pronunciación y ejercicios se controlan por separado.',
};
