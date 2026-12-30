import type { Messages } from '../es-ES/index.ts';

export const notFound: Messages['notFound'] = {
  title: 'This screen does not exist',
  body: 'The link may be old or incomplete.',
  home: 'Back to home',
};

export const fallback: Messages['fallback'] = {
  title: 'Something went wrong',
  body: 'This screen failed. Your progress is saved on the server.',
  retry: 'Try again',
  home: 'Back to home',
};

export const help: Messages['help'] = {
  title: 'Help and contact',
  supportTitle: 'Support',
  email: 'Support email',
  emailPending: 'PENDING: the controller has not defined the support email yet.',
  feedback: 'Send feedback',
  feedbackHint: "Tell us what you'd improve or what didn't work. Your email app opens with the OuiOui version already filled in.",
  feedbackSubject: 'OuiOui · feedback ({{version}})',
  feedbackBody: 'Tell us what happened:\n- What were you doing?\n- What did you expect?\n- What happened?\n\n(OuiOui {{version}} · build {{build}} · {{platform}})',
  write: 'Write to support',
  addressTitle: 'Controller',
  addressPending: 'PENDING CONTROLLER DETAILS',
  report: 'If an exercise or a correction has a problem, use "⋯ → Report a problem" in the exercise itself.',
  legalTitle: 'Documents',
  privacy: 'Privacy policy',
  terms: 'Terms of use',
  about: 'About OuiOui',
  versionTitle: 'Version',
  version: 'OuiOui {{version}}',
  build: 'Build {{build}}',
  buildExpoGo: 'Expo Go (development)',
};

export const voice: Messages['voice'] = {
  noticeTitle: 'Your voice',
  noticeBody: 'To correct you, the recording is sent to the OuiOui server and its AI provider (Groq) to be transcribed. The audio is not stored: only the transcript and the feedback.',
  record: 'Record',
  notNow: 'Not now',
};

export const mic: Messages['mic'] = {
  deniedTitle: 'No microphone access',
  denied: 'OuiOui needs the microphone for speaking exercises. You can turn it on in your phone settings.',
  openSettings: 'Open settings',
  alternativeConversation: 'Meanwhile, you can type your answers.',
  alternativeSpeaking: 'Meanwhile, you can practise with Écrire or dictation.',
};

export const dataExport: Messages['dataExport'] = {
  button: 'Export my data',
  hint: 'A JSON file with your profile, progress, evidence, favourites, notebook, personal vocabulary, texts and transcripts.',
  working: 'Preparing your data…',
  done: 'File ready: choose where to save or share it.',
  shareUnavailable: 'Files cannot be shared on this device.',
};

export const analyticsPref: Messages['analyticsPref'] = {
  title: 'Anonymous usage statistics',
  text: 'Events without your account, your email or your content (screens, lessons started and finished, errors). They help improve OuiOui.',
};

export const forms: Messages['forms'] = {
  studyTimeRange: 'Enter a number between 30 and 2100 minutes per week.',
  carnetSaved: 'Sentence saved in your notebook.',
  carnetRequired: 'Write the sentence in French to save it.',
  carnetTooLong: 'The sentence is too long (500 characters max).',
};

export const a11y: Messages['a11y'] = {
  seeAllMistakes: 'See all my mistakes',
};
