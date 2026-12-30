import type { Messages } from '../es-ES/index.ts';

// Official CEFR level names in English
export const levels: Messages['levels'] = {
  A2: 'Waystage',
  B1: 'Threshold',
  B2: 'Vantage',
  C1: 'Advanced',
};

export const profile: Messages['profile'] = {
  title: 'Profile',
  avatarOf: "{{name}}'s avatar",
  weeklyXp: '{{count}} XP this week',
  stats: {
    streak: 'Current streak',
    bestStreak: 'Best streak',
    wordsLearned: 'Words learned',
    mastered: 'Mastered',
    reviews: 'Reviews',
    nodes: 'Steps completed',
    writings: 'Écrits',
    speaking: 'Speaking exercises',
    accuracy: 'Accuracy',
    studyTime: 'Study time (approx.)',
    hoursMinutes: '{{h}} h {{m}} min',
    minutesOnly: '{{m}} min',
  },
  badges: 'Badges ({{have}}/{{total}})',
  menu: {
    shop: 'Lives, gems and streak',
    league: 'Weekly league',
    privacy: 'Privacy and data',
    about: 'About OuiOui',
  },
  logout: 'Log out',
  logoutConfirm: 'Log out?',
  logoutFailed: "Couldn't log out",
  memberSince: 'Member since {{date}}',
  weekly: {
    title: 'This week',
    goal: '{{total}} / {{goal}} points',
    days: ['M', 'T', 'W', 'T', 'F', 'S', 'S'].join(','),
  },
};

export const privacy: Messages['privacy'] = {
  title: 'Privacy and data',
  lead: 'What data OuiOui stores and why.',
  items: {
    account: { title: 'Your account', text: 'Email, username, language and password (encrypted by Supabase Auth).' },
    learning: { title: 'Your learning', text: 'Progress, answers, mistakes, reviews, XP, lives, gems, streak and league.' },
    writing: { title: 'Écrire', text: 'Your texts and their corrections.' },
    speaking: { title: 'Your voice (Parler, Shadowing, DELF, Conversation)', text: 'Recordings are sent to be transcribed and are not stored: only the transcript and the feedback. Conversation messages are deleted after 12 months.' },
    ai: { title: 'Artificial intelligence', text: 'What you get corrected or discuss with the AI (including notebook sentences you ask to correct) is sent to Groq from the server, with a pseudonymous identifier, never your email.' },
    noTracking: { title: 'We never sell your data', text: 'We do not sell your data. Ads are optional and only for adults. Usage statistics are anonymous and you can turn them off below.' },
    league: { title: 'Weekly league', text: 'Other learners see your username, your initial and your weekly XP. Never your email.' },
  },
  legal: 'Privacy policy and terms (draft)',
  legalTitle: 'Privacy and terms',
  deleteAccount: 'Delete my account',
};

export const about: Messages['about'] = {
  title: 'About OuiOui',
  version: 'Version {{version}}',
  support: 'Support',
  supportText: 'Support contact: to be defined before the app is published.',
  contentTitle: 'Content and artificial intelligence',
  contentText: "The Path exercises, grammar, Conversation scenarios and the Écrire and Parler tasks are OuiOui's own content. Corrections, conversations, some decks and extra practice are generated with AI (Groq) and may contain mistakes: report them with \"⋯ → Report a problem\".",
  soundTitle: 'Sound',
  soundText: 'Background music: none. OuiOui only uses short sound effects tied to events and learning audio that you request or that the exercise requires. There are no songs, loops, ambient music, menu music or music during lessons. The effects are original, created for OuiOui.',
  licenses: 'Open-source licences',
};

export const deleteAccount: Messages['deleteAccount'] = {
  title: 'Delete my account',
  whatTitle: 'What gets deleted',
  what: {
    user: 'Your user (email, name and password).',
    progress: 'Your progress: Path, XP, lives, gems, streak, league and badges.',
    content: 'Your decks, reviews, Écrire texts, Parler attempts and conversations.',
    ai: 'AI usage logs are left unidentified.',
  },
  warning: 'This action is permanent. If you just want a break, you can log out.',
  password: 'Your password',
  typeWord: 'Type {{word}} to confirm',
  word: 'DELETE',
  button: 'Delete my account',
  confirmTitle: 'Delete your account forever?',
  confirmBody: 'Your progress, decks, texts and conversations will be deleted. This cannot be undone.',
  doneTitle: 'Account deleted',
  doneBody: 'Your data has been deleted. Thank you for learning with OuiOui!',
  wrongPassword: 'Incorrect password.',
  tooMany: 'Too many attempts. Try again in an hour.',
  failed: "Couldn't delete the account. Please try again.",
};
