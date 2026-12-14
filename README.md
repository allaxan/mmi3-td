# TP Ciné-club : synchro TMDB et alertes de sortie

## Lancer le projet

```bash
npm install
cp .env.example .env        # puis renseigner les clés TMDB
node ace generate:key
node ace migration:run
node ace db:seed
```

Deux terminaux :

```bash
npm run dev                          # serveur HTTP
node ace queue:work --all-queues     # worker (files default, tmdb, mails)
```

<!-- Plus tard : MailDev, movies:sync, movies:upcoming, notify:movie-releases -->

## Ma démarche

### Étape 0 : fork et AGENTS.md
J'ai fait le fork moi même ensuite j'ai démandé a l'IA de me faire le AGENTS.md mais avec ce que je connaissais déjà du projets et des choses fondamentales, les commandes dans le terminal etc , les interdits fondamentaux ne jamais commit un .env et faire de bon commit dans un tel format


### Étape 1 : installer la file
On doit installer @adonisjs/queue avec sa commande ace de configuration et ensuite choisir database

1. Quels process tournent ? Qui enregistre une planification, qui l'exécute ?

le serveur web (node ace serve), qui reçoit les requêtes ;
le worker (node ace queue:work), qui exécute les jobs en arrière‑plan.

2. Pourquoi une file plutôt qu'une boucle dans une commande lancée par un cron ?

Rien ne se perd : les jobs sont stockés en base. Si ça plante, ils sont toujours là et peuvent être relancés. Une boucle qui plante s'arrête et tout ce qui restait à faire est perdu.

### Étape 2 : mettre à jour un film depuis TMDB
<!-- idem -->

### Étape 3 : les jobs de synchronisation
<!-- idem -->

## Mon agent IA

### AGENTS.md
<!-- son rôle, les règles ajoutées en cours de route et pourquoi -->

### Skills
<!-- créées ou non, et pourquoi -->

Conversations : voir [`docs/ia/`](docs/ia/).

## Réponses aux questions « À savoir expliquer »

### Étape 1 : process et file
<!-- quels process tournent ? qui enregistre la planification, qui l'exécute ? -->
<!-- pourquoi une file plutôt qu'un cron + une boucle ? -->

### Étape 3 : un job par film
<!-- pourquoi un job par film plutôt qu'un seul job qui boucle ? -->

### Étape 9 : alerte du jour J
<!-- pourquoi la requête HTTP n'est jamais ralentie ? -->

## Schéma d'une alerte de sortie
<!-- du clic sur « M'avertir à la sortie » jusqu'à l'email reçu -->

## Ce qui m'a posé problème
<!-- l'erreur, comment je l'ai comprise, comment je l'ai corrigée -->

## Ce que je n'ai pas compris ou pas terminé
<!-- honnêtement -->
