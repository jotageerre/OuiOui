<p align="center">
  <img src="docs/banner.png" alt="OuiOui: learn French from A2 to B2" width="100%">
</p>

# OuiOui

**A mobile app for learning French (CEFR A2 → B2, with C1 in progress) for Spanish and English speakers.**

[English](README.md) · [Español](README.es.md) · [Français](README.fr.md)

Expo SDK 57 · React Native · TypeScript · Supabase (Postgres, RLS, Edge Functions) · FSRS spaced repetition

> **Source-available, all rights reserved.** You are welcome to read this code as part of my portfolio. It is not open
> source: see [License](#license).

## About

Self-taught learners rarely get the feedback loop a teacher provides. OuiOui is a structured course for the phone that
ties every mistake to a grammar or vocabulary concept, tracks it over time and feeds it back into practice and review.
It combines a guided lesson path, spaced repetition, free writing and speaking with AI feedback, and DELF preparation.

**Pedagogical goals:** progress through CEFR levels with explicit objectives; practise all four skills; make errors
visible and actionable; schedule review from evidence instead of from a fixed calendar.

## About this public edition

The full curriculum is private. This repository contains the application, the learning engines, the database schema and
security model, the Edge Functions and the tests, plus a **demonstration curriculum** (30 lesson nodes, 141 exercises).
The complete product curriculum has more than 3,500 exercises across A2–B2. Screens that depend on private content
(for example DELF exams and missions) show empty states, and the SQL suites that need that content do not run here.

## Features

| Status | Meaning |
|---|---|
| ✅ Verified | Implemented and covered by automated tests run for this edition |
| 🟡 Pending validation | Implemented; not yet validated on real devices or against real external services |
| 🧪 Experimental | Behind a flag or incomplete |
| ⏳ Planned | Not implemented |

| Area | What it does | Status |
|---|---|---|
| Lesson path and exercises | Level path, many exercise types behind one `ExerciseView`, deterministic grading and accent-aware answer equivalence | ✅ |
| Spaced repetition | FSRS (`ts-fsrs`) with a SQL implementation checked against the reference over 600 reviews | ✅ |
| Error notebook | Mistakes linked to concepts with decaying "active error" load | ✅ (with private content) |
| Writing, Speaking, Conversation | AI correction and role-play through server-side functions | 🟡 logic tested with simulated providers |
| AI usage limits and credits | Server-side quotas, budgets and concurrency limits | ✅ |
| Gamification | XP, lives, gems, streaks, leagues | ✅ |
| Missions, scenarios, DELF preparation | Real-life tasks and exam practice | 🟡 content not included here |
| Speech | Recording and Whisper transcription; device text-to-speech for listening | 🟡 |
| Rewarded ads | Optional AdMob ads granting AI credits, with server-side verification of the callback | 🧪 |
| Live speech preview | Provisional on-device transcription (`EXPO_PUBLIC_ENABLE_LIVE_STT`) | 🧪 |
| Own French audio | Recorded or synthesised audio with a verified licence | ⏳ |

## Screenshots

| | | |
|:---:|:---:|:---:|
| **Home** | **Learning path** | **Levels** |
| <img src="docs/screenshots/inicio.png" width="250" alt="Home"> | <img src="docs/screenshots/ruta.png" width="250" alt="Learning path"> | <img src="docs/screenshots/niveles.png" width="250" alt="Levels"> |
| **Fill in the blank** | **Listening** | **Dictation** |
| <img src="docs/screenshots/ejercicio-completar.png" width="250" alt="Fill in the blank"> | <img src="docs/screenshots/ejercicio-escucha.png" width="250" alt="Listening"> | <img src="docs/screenshots/ejercicio-dictado.png" width="250" alt="Dictation"> |
| **Vocabulary** | **Grammar** | **Review** |
| <img src="docs/screenshots/vocabulario.png" width="250" alt="Vocabulary"> | <img src="docs/screenshots/gramatica.png" width="250" alt="Grammar"> | <img src="docs/screenshots/repaso.png" width="250" alt="Review"> |
| **Practice** | **My progress** | **Profile** |
| <img src="docs/screenshots/practicar.png" width="250" alt="Practice"> | <img src="docs/screenshots/progreso.png" width="250" alt="My progress"> | <img src="docs/screenshots/perfil.png" width="250" alt="Profile"> |

<sub>Screenshots of the web build of the app running against a local demonstration database with fictitious data (user “Alex”). Conversation and Speaking are not shown because they need AI services and a microphone.</sub>

## Architecture

```mermaid
flowchart LR
  A["Mobile app<br/>Expo Router · React Native"] -->|"supabase-js (RLS)"| B[("Postgres<br/>RLS + SECURITY DEFINER RPC")]
  A -->|"HTTPS + user JWT"| C["Edge Functions (Deno)"]
  C -->|"service role, server only"| B
  C -->|"server-held API keys"| D["AI providers<br/>text · speech-to-text · TTS"]
```

- **App:** Expo Router screens, React context for session and game state, typed Spanish/English catalogs.
- **Backend:** almost every write goes through `SECURITY DEFINER` RPCs with a pinned `search_path`; personal tables are
  readable only by their owner under Row Level Security.
- **AI gateway:** every model call reserves quota atomically in the database before reaching a provider and records usage
  afterwards. The model, output limit and timeouts are chosen by the server, never by the client. Providers: Groq (text,
  Whisper), Anthropic (alternative text adapter), xAI (speech synthesis).
- **AI is used only where needed.** Exercise grading, scoring, planning and review scheduling are deterministic.

More: [architecture](docs/architecture.md) · [database](docs/database.md) · [authentication](docs/auth.md) ·
[AI](docs/ai.md) · [learning engine](docs/learning-engine.md) (some documents are in Spanish).

## Security

- No private key ships in the app. Everything prefixed `EXPO_PUBLIC_` is public by design.
- Authorization is enforced in the database and the Edge Functions, not in the client.
- AI endpoints require a signed-in user and enforce per-user and global limits.
- If you deploy your own copy, also enable email confirmation, CAPTCHA and sign-up rate limits in Supabase Auth, and set
  spending limits in your AI provider accounts: per-user quotas do not by themselves stop mass account creation.
- Report vulnerabilities privately: [SECURITY.md](SECURITY.md).

## Internationalisation and accessibility

Interface in Spanish and English; `npm run audit:i18n` fails on untranslated visible strings and `npm run check:a11y` on
unlabelled icon buttons, fields and images.

## Getting started

**Requirements:** Node.js 22, npm, your own [Supabase](https://supabase.com) project, the Supabase CLI, and Expo Go or a
development build.

```bash
git clone <repository-url> ouioui && cd ouioui
npm ci
cp .env.example .env      # your Supabase URL and anon/publishable key
npx expo start
```

1. `supabase link --project-ref <your-ref>` (use a throwaway project).
2. Apply schema, migrations and seed: [docs/deployment.md](docs/deployment.md).
3. Optional AI features: `supabase secrets set GROQ_API_KEY=...` and deploy `supabase/functions/`.

Every variable is described in [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Testing

| Command | What it runs |
|---|---|
| `npm test` | Logic tests (`node --test`) and UI tests (Jest, Testing Library) |
| `npx tsc --noEmit` · `npm run lint` · `npm run typecheck:functions` | Static checks |
| `bash scripts/db-local/reset.sh && bash scripts/db-local/run-sql-tests.sh` | SQL suites on a local throwaway database ([guide](docs/testing-local.md)) |

## Known limitations

- Demonstration content only (see above).
- AI provider integrations are tested with simulated providers in this repository; live behaviour depends on your keys.
- Not validated on physical devices for audio, speech, notifications and ads.
- A dependency advisory in `expo-router` → `query-string` → `decode-uri-component` requires Expo SDK 58; the app
  discards oversized deep links as a mitigation.

## Third-party credits

Photographs come from Wikimedia Commons and other sources under Creative Commons or public-domain terms; each is credited
in the app and in [the image manifest](src/content/expression-images.manifest.json). See
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

Copyright © 2026 Joaquín González Rodríguez. All rights reserved for the original code and content: viewing and GitHub's
standard forking are allowed; reuse, modification, redistribution and commercial use are not. Third-party components keep
their own licences. Full text: [LICENSE](LICENSE).
