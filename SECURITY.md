# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Use GitHub's private reporting: **Security → Report a vulnerability** on this repository
(private vulnerability reporting). Include what you found, how to reproduce it, and the impact.
You will get an acknowledgement and a status update; please allow reasonable time to fix before disclosing.

## Scope

In scope: the app code, the Supabase schema/RLS/RPC definitions and the Edge Functions in this repository.
Out of scope: third-party services (Supabase, AI providers, Google AdMob), and instances you or others deploy.

## Design notes for researchers

- The app is open code: assume anyone can read the bundle. Only `EXPO_PUBLIC_*` values (Supabase URL and anon/publishable key) ship in it.
- Authorization is enforced in Postgres (Row Level Security and `SECURITY DEFINER` RPCs), not in the client.
- AI endpoints require an authenticated user and apply per-user limits; provider keys exist only as server secrets.

## If you find a real credential in this repository

Report it privately as above. Do not use or validate it.
