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

---

## Ma démarche

### Étape 0 : fork et AGENTS.md

J'ai fait le fork moi-même. Ensuite, j'ai demandé à l'IA de m'écrire le `AGENTS.md` à partir de ce que je connaissais déjà du projet : les choses fondamentales, les commandes du terminal, et les interdits (ne jamais commiter le `.env`, faire des commits propres dans un format précis).

### Étape 1 : installer la file

**Ce que j'ai compris :** il faut installer `@adonisjs/queue` avec sa commande `ace` de configuration, puis choisir le driver **database**.

```bash
node ace add @adonisjs/queue     # choix : database
node ace migration:run           # crée les tables de la file
```

Les jobs qui appellent TMDB vont dans une file dédiée, `tmdb`.

### Étape 2 : mettre à jour un film depuis TMDB

**Ce que j'ai compris :** les films de la base viennent de TMDB, mais leurs informations changent avec le temps (note, nombre de votes, popularité, images…). Il faut donc un service qui récupère le détail d'un film sur TMDB (endpoint `GET /movie/{id}`) et met à jour le film en base.

**Fichiers :**
- `app/services/tmdb_service.ts` : appels à TMDB (`popular`, `upcoming`, `details`) et la fonction `toMovieAttribute`, qui convertit un film TMDB en attributs du modèle. Elle n'est écrite qu'une seule fois : le seeder et la synchro l'utilisent tous les deux.

**Pourquoi ne pas tout réécrire à chaque fois ?**
Écrire seulement quand il y a un changement évite des requêtes inutiles en base. Renvoyer les changements permet aussi de savoir ce que la synchronisation a réellement modifié, ce qui est utile pour les logs et pour déboguer.

### Étape 3 : les jobs de synchronisation

<!-- à compléter -->

### Étape 4 : synchro tous les jours à 3h

Dans `start/scheduler.ts` :

```ts
await SyncAllMovies.schedule({})
  .id('sync-all-movies')
  .cron('0 3 * * *')
  .timezone('Europe/Paris')
  .run()
```

- **`.timezone('Europe/Paris')`** : sans ça, l'heure est en UTC.
- **`.id()`** : quand on redémarre le serveur, la planification est mise à jour au lieu d'être recréée en double. Vérifié avec `node ace queue:scheduler:list`.

**Vérification du fuseau :** `next_run_at` vaut `2026-12-15T02:00:00Z` en UTC, soit le 15/12/2026 à 03:00 à Paris. Ce décalage d'une heure prouve que `.timezone('Europe/Paris')` fonctionne. Sans cette ligne, ce serait 3h UTC, donc 4h à Paris.

**Test :** j'ai mis `next_run_at` dans le passé, et le worker a lancé la synchro tout de suite. Après ça, `run_count` est passé à 1 et la prochaine exécution a été calculée pour 3h.

**Difficulté :** au début ça ne marchait pas, parce que le worker était arrêté et que ma modification dans TablePlus n'était pas enregistrée.

### Étape 5 : la commande `movies:sync`

<!-- à compléter -->

### Étape 6 : importer les prochaines sorties

**Ce que j'ai compris :** le seeder n'importe que les films populaires, donc il n'y a presque pas de films à venir en base. Il faut importer les prochaines sorties en France (endpoint *Upcoming* avec `region: 'FR'`), chaque nuit avant la synchro de 3h.

**1. Le service `importUpcomingMovies()`**
- Il lit les pages une par une, jusqu'à `MAX_PAGES = 5` ou jusqu'à la dernière page de TMDB (le plus petit des deux).
- Il ne garde que les films qui sortent aujourd'hui ou plus tard (heure de Paris).
- Il range les films dans une `Map` avec l'id TMDB comme clé : un film présent sur deux pages n'est gardé qu'une fois.
- Il compte les films déjà en base **avant** d'écrire, sinon on ne pourrait plus distinguer les nouveaux des anciens.
- Il écrit avec `updateOrCreateMany('tmdbId', ...)`, comme le seeder : si le `tmdbId` existe déjà, le film est mis à jour, sinon il est créé. Il ne peut donc pas y avoir de doublon.
- Il renvoie `{ created, updated }`.

**2. Le job `ImportUpcomingMovies`** (`app/jobs/import_upcoming_movies.ts`)
- Il appelle le service et écrit dans les logs le nombre de films ajoutés et mis à jour.
- Il est dans la file `tmdb`, avec des retries (`exponentialBackoff`).

**3. La planification à 2h** (`start/scheduler.ts`)
- `.cron('0 2 * * *')`, `.timezone('Europe/Paris')`, `.id('import-upcoming-movies')`.

**4. La commande `movies:upcoming` et le seeder**

<!-- à compléter -->

**Pourquoi des retries ?**
Si TMDB est en panne à 2h du matin et qu'il n'y a pas de retry, le job échoue et l'import est perdu jusqu'à la nuit suivante. Avec les retries, le job réessaie un peu plus tard, avec une attente de plus en plus longue entre chaque essai.

**Pourquoi pas de try/catch pour le 404 ?**
`upcoming` ne cible pas un film précis, donc il n'y a pas de film introuvable à gérer. Les erreurs possibles sont temporaires : TMDB en panne (erreur 500 ou 503), trop de requêtes (429) ou un problème de réseau. Ces erreurs méritent une nouvelle tentative.

**Pourquoi un seul job pour tout l'import ?**
L'import fait au maximum 5 appels à TMDB, un par page. Si ça échoue, tout recommencer ne coûte que 5 appels. À l'étape 3, il y avait un appel par film, donc des centaines d'appels : là, il valait mieux un job par film, pour ne relancer que ceux qui avaient échoué.

**Pourquoi l'import à 2h, avant la synchro de 3h ?**
Les films ajoutés à 2h sont mis à jour par la synchro de 3h. Ils ont donc tout de suite leurs infos complètes. Si l'import passait après la synchro, les nouveaux films attendraient la nuit suivante.

**Et avec le même `.id()` pour les deux ?**
La deuxième planification remplacerait la première. Il ne resterait qu'un seul job planifié, et l'autre ne tournerait plus jamais.

**Vérification :**
<!-- à compléter : nombre de films à venir avant / après l'import -->

### Étape 7 : la section « Prochainement au cinéma »

<!-- à compléter -->

---

## Mon agent IA

### AGENTS.md
<!-- son rôle, les règles ajoutées en cours de route et pourquoi -->

### Skills
<!-- créées ou non, et pourquoi -->

Conversations : voir [`docs/ia/`](docs/ia/).

---

## Réponses aux questions « À savoir expliquer »

### Étape 1 : process et file

**Quels process tournent ? Qui enregistre une planification, qui l'exécute ?**
Deux process tournent :
- le serveur web (`npm run dev`), qui reçoit les requêtes ;
- le worker (`node ace queue:work`), qui exécute les jobs en arrière-plan.

Le serveur web enregistre la planification en base, et le worker la lit et lance le job.

**Pourquoi une file plutôt qu'une boucle dans une commande lancée par un cron ?**
Rien ne se perd : les jobs sont stockés en base. Si ça plante, ils sont toujours là et peuvent être relancés. Une boucle qui plante s'arrête et tout ce qui restait à faire est perdu.

### Étape 3 : un job par film
<!-- pourquoi un job par film plutôt qu'un seul job qui boucle ? -->

### Étape 9 : alerte du jour J
<!-- pourquoi la requête HTTP n'est jamais ralentie ? -->

---

## Schéma d'une alerte de sortie
<!-- du clic sur « M'avertir à la sortie » jusqu'à l'email reçu -->

## Ce qui m'a posé problème

**Le test de la planification (étape 4)** : la synchro ne se lançait pas. J'ai compris que le worker était arrêté et que ma modification de `next_run_at` dans TablePlus n'était pas enregistrée. J'ai relancé le worker et bien enregistré la modification, et le job s'est lancé.

## Ce que je n'ai pas compris ou pas terminé
<!-- honnêtement -->