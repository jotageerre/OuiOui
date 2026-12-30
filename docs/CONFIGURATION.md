# Configuration

| Variable | Where | Required | Public | Purpose |
|---|---|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | `.env` / EAS env | Yes | Yes | Your Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | `.env` / EAS env | Yes | Yes (protected by RLS) | Anon/publishable key. Never the `service_role` key |
| `EXPO_PUBLIC_ENABLE_LIVE_STT` | `.env` | No | Yes | Experimental live transcription preview |
| `GROQ_API_KEY` | Supabase secret | No* | **No** | Text correction and Whisper transcription |
| `ANTHROPIC_API_KEY` | Supabase secret | No* | **No** | Alternative text provider |
| `XAI_API_KEY` | Supabase secret | No | **No** | TTS generation |
| `GROQ_REASONING_EFFORT`, `ANTHROPIC_EFFORT` | Supabase secret | No | No | Provider tuning |
| `ADMOB_ANDROID_APP_ID`, `ADMOB_IOS_APP_ID` | EAS env | Only for ad builds | Tied to your AdMob account | Rewarded ads |

\* Without a provider key, AI correction features report "not configured".

Rules: anything prefixed `EXPO_PUBLIC_` is readable by every user of the app. Server secrets are set with
`supabase secrets set`, never in `.env`. Use separate Supabase projects for development and production.
