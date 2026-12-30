import type { Messages } from '../es-ES/index.ts';

export const onboarding: Messages['onboarding'] = {
  welcome: 'Welcome to OuiOui',
  choose: 'Choose your language',
  later: 'You can change this later in Settings.',
  a11yChoose: 'Use {{name}} as the app language',
};

export const settings: Messages['settings'] = {
  title: 'Settings',
  language: 'Language',
  languageHint: 'The language of the app and the explanations. You always learn French.',
  languageChanged: 'Language changed',
  currentLevel: 'Current level',
  newPerDay: 'New words per day',
  reviewLimit: 'Maximum reviews per day',
  reviewLimitHint: 'If more reviews are due, the most overdue come first and the rest wait until the next day. Your intervals do not change.',
  noLimit: 'No limit',
  showIpa: 'Show phonetics (IPA)',
  soundTitle: 'Sound and vibration',
  soundEffects: 'Sound effects',
  vibration: 'Vibration',
  soundHint: 'Pronunciation and learning audio are controlled separately.',
};
