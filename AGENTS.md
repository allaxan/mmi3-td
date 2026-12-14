# AGENTS.md

## Projet
AdonisJS 7 + Lucid + SQLite + Inertia/React. Services dans `app/services`, pages dans `inertia/pages`.

## Commandes
- Serveur : `npm run dev`
- Migrations : `node ace migration:run`
- Vérifier : `npm run typecheck`

## Règles du TP
- Tâches de fond et planification : uniquement `@adonisjs/queue` (pas de cron, `node-cron` ni `setInterval`).
- Files : `tmdb` pour TMDB, `mails` pour les emails.
- Horaires en `Europe/Paris`.
- Commentaires en français, commits au format `feat(scope): ...`.

## Interdits
- Ne jamais lire ni commiter `.env`.
- Ne pas modifier une migration déjà jouée.
