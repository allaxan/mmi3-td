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
Le but est d'écrire une fonction qui met à jour un film avec les infos TMDB les plus récentes.

Les films de la base viennent de TMDB, mais leurs informations changent
avec le temps (note, nombre de votes, popularité, images…). Il faut donc
un service qui récupère le détail d'un film sur TMDB (endpoint
`GET /movie/{id}`) et met à jour le film en base.

#### Pourquoi ne pas tout réécrire à chaque fois ?
Écrire seulement quand il y a un changement évite des requêtes inutiles en
base. Renvoyer les changements permet aussi de savoir ce que la
synchronisation a réellement modifié, ce qui est utile pour les logs et
pour déboguer.

### Étape 3 : les jobs de synchronisation
<!-- à compléter -->

### Étape 4 : Synchro tous les jours à 3h

Dans `start/scheduler.ts` :

    await SyncAllMovies.schedule({})
      .id('sync-all-movies')
      .cron('0 3 * * *')
      .timezone('Europe/Paris')
      .run()

- **`.timezone('Europe/Paris')`** : sans ça, l'heure est en UTC. En base on voit `02:00 UTC`, donc 3h à Paris.
- **`.id()`** : quand on redémarre le serveur, la planification est mise à jour au lieu d'être recréée en double. Vérifié avec `node ace queue:scheduler:list`.

next_run_at vaut 2026-12-15T02:00:00Z en UTC, soit 15/12/2026 à 03:00 à Paris. Ce décalage d'une heure est la preuve que .timezone('Europe/Paris') fonctionne. Sans cette ligne, ce serait 3h UTC, donc 4h à Paris.

**Qui fait quoi :** le serveur web enregistre la planification en base, le worker la lit et lance le job.

**Test :** j'ai mis `next_run_at` dans le passé, le worker a lancé la synchro tout de suite. Après ça, `run_count` est passé à 1 et la prochaine exécution a été calculée pour 3h.

**Difficulté :** au début ça ne marchait pas, parce que le worker était arrêté et que ma modification dans TablePlus n'était pas enregistrée.

### Étape 5 : la commande movies:sync
<!-- à compléter -->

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
