// English catalog. Must match the shape of es-ES (`Messages`): a missing key is a compile error.
import type { Messages } from '../es-ES/index.ts';
import { auth } from './auth.ts';
import { common } from './common.ts';
import { conversation } from './conversation.ts';
import { errors } from './errors.ts';
import { explore } from './explore.ts';
import { game } from './game.ts';
import { nav, learning } from './learning.ts';
import { misc, legacy } from './legacy.ts';
import { loop } from './loop.ts';
import { path } from './path.ts';
import { personal } from './personal.ts';
import { practice } from './practice.ts';
import { preBeta } from './prebeta.ts';
import { levels, profile, privacy, about, deleteAccount } from './profile.ts';
import { progress } from './progress.ts';
import { notFound, fallback, help, voice, mic, dataExport, analyticsPref, forms, a11y } from './readiness.ts';
import { session } from './session.ts';
import { onboarding, settings } from './settings.ts';
import { speaking, audio } from './speaking.ts';
import { usage } from './usage.ts';
import { vocab } from './vocab.ts';
import { writing } from './writing.ts';

export const en: Messages = {
  auth,
  common,
  conversation,
  errors,
  explore,
  game,
  nav,
  learning,
  misc,
  legacy,
  loop,
  path,
  personal,
  practice,
  preBeta,
  levels,
  profile,
  privacy,
  about,
  deleteAccount,
  progress,
  notFound,
  fallback,
  help,
  voice,
  mic,
  dataExport,
  analyticsPref,
  forms,
  a11y,
  session,
  onboarding,
  settings,
  speaking,
  audio,
  usage,
  vocab,
  writing,
};
