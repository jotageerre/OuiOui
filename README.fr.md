<p align="center">
  <img src="docs/banner.png" alt="OuiOui : apprendre le français de A2 à B2" width="100%">
</p>

# OuiOui

**Application mobile pour apprendre le français (CECRL A2 → B2, C1 en préparation), pour hispanophones et anglophones.**

[English](README.md) · [Español](README.es.md) · [Français](README.fr.md)

Expo SDK 57 · React Native · TypeScript · Supabase (Postgres, RLS, Edge Functions) · Répétition espacée FSRS

> **Code consultable, tous droits réservés.** Vous pouvez le lire en tant qu'élément de mon portfolio. Ce n'est pas un
> logiciel libre : voir [Licence](#licence).

## Présentation

En apprenant seul, on bénéficie rarement du retour qu'apporte un professeur. OuiOui est un cours structuré sur téléphone
qui relie chaque erreur à un concept de grammaire ou de vocabulaire, la suit dans le temps et la réinjecte dans la
pratique et la révision. Il associe un parcours de leçons guidé, la répétition espacée, l'expression écrite et orale
libre avec correction par IA et la préparation au DELF.

**Objectifs pédagogiques :** progresser selon les niveaux du CECRL avec des objectifs explicites ; travailler les quatre
compétences ; rendre les erreurs visibles et exploitables ; planifier les révisions à partir des résultats plutôt que
d'un calendrier fixe.

## À propos de cette édition publique

Le programme complet est privé. Ce dépôt contient l'application, les moteurs d'apprentissage, le schéma de base de
données et son modèle de sécurité, les Edge Functions et les tests, ainsi qu'un **programme de démonstration** (30 nœuds
de leçon, 141 exercices). Le programme complet du produit compte plus de 3 500 exercices de A2 à B2. Les écrans qui
dépendent du contenu privé (examens DELF et missions, par exemple) affichent des états vides, et les suites SQL qui ont
besoin de ce contenu ne s'exécutent pas ici.

## Fonctionnalités

| Statut | Signification |
|---|---|
| ✅ Vérifiée | Implémentée et couverte par des tests automatiques exécutés pour cette édition |
| 🟡 À valider | Implémentée ; pas encore validée sur appareils réels ni avec les services externes réels |
| 🧪 Expérimentale | Désactivée par défaut ou incomplète |
| ⏳ Prévue | Non implémentée |

| Domaine | Description | Statut |
|---|---|---|
| Parcours et exercices | Parcours par niveaux, nombreux types d'exercices dans une vue unique, correction déterministe tenant compte des accents | ✅ |
| Répétition espacée | FSRS (`ts-fsrs`) avec une implémentation SQL comparée à la référence sur 600 révisions | ✅ |
| Carnet d'erreurs | Erreurs liées à des concepts, avec une charge d'erreur active décroissante | ✅ (avec le contenu privé) |
| Écrire, Parler, Conversation | Correction et jeu de rôle par IA dans des fonctions serveur | 🟡 logique testée avec des fournisseurs simulés |
| Limites et crédits IA | Quotas, budgets et concurrence côté serveur | ✅ |
| Gamification | XP, vies, gemmes, séries, ligues | ✅ |
| Missions, scénarios, DELF | Tâches réelles et entraînement à l'examen | 🟡 contenu non inclus ici |
| Voix | Enregistrement et transcription Whisper ; synthèse vocale de l'appareil pour l'écoute | 🟡 |
| Publicités récompensées | Publicités AdMob optionnelles donnant des crédits IA, vérifiées côté serveur | 🧪 |
| Transcription en direct | Texte provisoire sur l'appareil (`EXPO_PUBLIC_ENABLE_LIVE_STT`) | 🧪 |
| Audio français propre | Audio enregistré ou synthétisé sous licence vérifiée | ⏳ |

## Captures d’écran

| | | |
|:---:|:---:|:---:|
| **Accueil** | **Parcours** | **Niveaux** |
| <img src="docs/screenshots/inicio.png" width="250" alt="Accueil"> | <img src="docs/screenshots/ruta.png" width="250" alt="Parcours"> | <img src="docs/screenshots/niveles.png" width="250" alt="Niveaux"> |
| **Phrase à compléter** | **Compréhension orale** | **Dictée** |
| <img src="docs/screenshots/ejercicio-completar.png" width="250" alt="Phrase à compléter"> | <img src="docs/screenshots/ejercicio-escucha.png" width="250" alt="Compréhension orale"> | <img src="docs/screenshots/ejercicio-dictado.png" width="250" alt="Dictée"> |
| **Vocabulaire** | **Grammaire** | **Révision** |
| <img src="docs/screenshots/vocabulario.png" width="250" alt="Vocabulaire"> | <img src="docs/screenshots/gramatica.png" width="250" alt="Grammaire"> | <img src="docs/screenshots/repaso.png" width="250" alt="Révision"> |
| **S’entraîner** | **Ma progression** | **Profil** |
| <img src="docs/screenshots/practicar.png" width="250" alt="S’entraîner"> | <img src="docs/screenshots/progreso.png" width="250" alt="Ma progression"> | <img src="docs/screenshots/perfil.png" width="250" alt="Profil"> |

<sub>Captures de la version web de l’application sur une base de démonstration locale, avec des données fictives (utilisateur « Alex »). Conversation et Parler ne sont pas montrés : ils nécessitent des services d’IA et un micro.</sub>

## Architecture

```mermaid
flowchart LR
  A["Application mobile<br/>Expo Router · React Native"] -->|"supabase-js (RLS)"| B[("Postgres<br/>RLS + RPC SECURITY DEFINER")]
  A -->|"HTTPS + JWT utilisateur"| C["Edge Functions (Deno)"]
  C -->|"service role, serveur uniquement"| B
  C -->|"clés conservées côté serveur"| D["Fournisseurs d'IA<br/>texte · transcription · TTS"]
```

- **Application :** écrans Expo Router, contexte React pour la session et le jeu, catalogues typés en espagnol et anglais.
- **Backend :** presque toutes les écritures passent par des RPC `SECURITY DEFINER` au `search_path` fixé ; grâce à la
  Row Level Security, les tables personnelles ne sont lisibles que par leur propriétaire.
- **Passerelle IA :** chaque appel réserve un quota de façon atomique dans la base avant d'atteindre le fournisseur, puis
  enregistre la consommation. Le modèle, la limite de sortie et les délais sont fixés par le serveur, jamais par le
  client. Fournisseurs : Groq (texte, Whisper), Anthropic (adaptateur texte alternatif), xAI (synthèse vocale).
- **L'IA n'est utilisée que si nécessaire.** Correction des exercices, scores, plan et révisions sont déterministes.

Voir aussi : [architecture](docs/architecture.md) · [base de données](docs/database.md) ·
[authentification](docs/auth.md) · [IA](docs/ai.md) · [moteur d'apprentissage](docs/learning-engine.md) (en espagnol).

## Sécurité

- Aucune clé privée dans l'application. Tout ce qui commence par `EXPO_PUBLIC_` est public par conception.
- L'autorisation est appliquée dans la base et les Edge Functions, pas dans le client.
- Les points d'accès IA exigent une session et appliquent des limites par utilisateur et globales.
- Si vous déployez votre copie, activez aussi la confirmation par e-mail, un CAPTCHA et des limites d'inscription dans
  Supabase Auth, et fixez des plafonds de dépenses chez vos fournisseurs d'IA : les quotas par utilisateur n'empêchent
  pas à eux seuls la création massive de comptes.
- Vulnérabilités, en privé : [SECURITY.md](SECURITY.md).

## Internationalisation et accessibilité

Interface en espagnol et en anglais ; `npm run audit:i18n` échoue sur tout texte visible non traduit et
`npm run check:a11y` sur les boutons-icônes, champs ou images sans libellé.

## Installation

**Prérequis :** Node.js 22, npm, votre propre projet [Supabase](https://supabase.com), la CLI Supabase, et Expo Go ou un
development build.

```bash
git clone <url-du-dépôt> ouioui && cd ouioui
npm ci
cp .env.example .env      # votre URL et clé anon/publishable Supabase
npx expo start
```

1. `supabase link --project-ref <votre-ref>` (utilisez un projet jetable).
2. Appliquez le schéma, les migrations et les données initiales : [docs/deployment.md](docs/deployment.md).
3. IA facultative : `supabase secrets set GROQ_API_KEY=...` puis déployez `supabase/functions/`.

Toutes les variables sont décrites dans [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Tests

| Commande | Contenu |
|---|---|
| `npm test` | Tests de logique (`node --test`) et d'interface (Jest, Testing Library) |
| `npx tsc --noEmit` · `npm run lint` · `npm run typecheck:functions` | Vérifications statiques |
| `bash scripts/db-local/reset.sh && bash scripts/db-local/run-sql-tests.sh` | Suites SQL sur une base locale jetable ([guide](docs/testing-local.md)) |

## Limites connues

- Contenu de démonstration uniquement (voir ci-dessus).
- Les intégrations IA sont testées ici avec des fournisseurs simulés ; le comportement réel dépend de vos clés.
- Non validé sur appareils physiques pour l'audio, la voix, les notifications et les publicités.
- Un avis de sécurité sur `expo-router` → `query-string` → `decode-uri-component` nécessite Expo SDK 58 ; à titre de
  mitigation, l'application rejette les liens profonds démesurés.

## Crédits de tiers

Les photographies proviennent de Wikimedia Commons et d'autres sources sous licence Creative Commons ou du domaine
public ; chacune est créditée dans l'application et dans [le manifeste des images](src/content/expression-images.manifest.json).
Voir [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Licence

Copyright © 2026 Joaquín González Rodríguez. Tous droits réservés sur le code et les contenus originaux : la consultation
et le fork standard de GitHub sont permis ; la réutilisation, la modification, la redistribution et l'exploitation
commerciale ne le sont pas. Les composants tiers conservent leurs licences. Texte complet : [LICENSE](LICENSE).
