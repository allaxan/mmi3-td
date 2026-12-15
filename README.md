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

Commandes :

```bash
node ace movies:sync 42              # met à jour le film 42 tout de suite
node ace movies:sync 42 --queue      # met le job en file, le worker le traite
node ace movies:sync --all           # lance la mise à jour complète

node ace movies:upcoming             # importe les prochaines sorties tout de suite
node ace movies:upcoming --queue     # l'import est fait par le worker
```

<!-- Séance 2 : MailDev, notify:movie-releases -->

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
- `app/services/movie_sync_service.ts` : la fonction `syncMovie(movie)`. Elle applique les données TMDB avec `merge()`, lit les changements dans `$dirty` et `$original` **avant** `save()` (après, Lucid vide `$dirty`), n'appelle `save()` que s'il y a des changements, et renvoie la liste `{ column, before, after }`.

**Pourquoi ne pas tout réécrire à chaque fois ?**
Écrire seulement quand il y a un changement évite des requêtes inutiles en base. Renvoyer les changements permet aussi de savoir ce que la synchronisation a réellement modifié, ce qui est utile pour les logs et pour déboguer.

### Étape 3 : les jobs de synchronisation

**Ce que j'ai compris :** il faut deux jobs : un qui met à jour **un seul** film, et un qui met en file un job par film du catalogue.

**Fichiers :**
- `app/jobs/sync_movie.ts` : met à jour un film à partir de son id local.
  - File `tmdb`, avec 5 retries (`exponentialBackoff`, de 30 s à 10 min) : si TMDB échoue (réseau, erreur 5xx, 429), seul ce film est retenté, avec une attente de plus en plus longue.
  - Si TMDB répond 404 (le film n'existe plus), le `try/catch` écrit un avertissement dans les logs et fait `return` : le job ne réessaie pas. Les autres erreurs sont relancées avec `throw`, pour déclencher les retries.
  - Si le film a été supprimé de la base entre-temps (`Movie.find` renvoie `null`), le job écrit un log et se termine sans erreur.
  - `failed()` écrit l'échec définitif dans les logs.
- `app/jobs/sync_all_movies.ts` : récupère les id de tous les films et met en file un job `SyncMovie` par film avec `dispatchMany`. Il n'a pas besoin de paramètre (`Record<string, never>`).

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

**Ce que j'ai compris :** pouvoir lancer la mise à jour à la main depuis le terminal, pour un film ou pour tous.

**Fichier :** `commands/movies_sync.ts`
- `startApp: true` : la commande a besoin de l'application démarrée pour utiliser la base.
- `node ace movies:sync 42` : la commande appelle `syncMovie()` tout de suite et affiche un tableau des changements avec `console.table` (colonne, avant, après).
- `--queue` : la commande met juste le job `SyncMovie` en file, et c'est le worker qui le traite.
- `--all` : la commande met en file le job `SyncAllMovies`.
- Si le film est déjà à jour, un message le dit au lieu d'afficher un tableau vide.
- Un id inconnu, un film absent de TMDB (404), ou un appel sans id ni `--all` affichent une erreur claire, et la commande se termine avec `this.exitCode = 1`.

### Étape 6 : importer les prochaines sorties

**Ce que j'ai compris :** le seeder n'importe que les films populaires, donc il n'y a presque pas de films à venir en base. Il faut importer les prochaines sorties en France (endpoint *Upcoming* avec `region: 'FR'`), chaque nuit avant la synchro de 3h.

**1. Le service `importUpcomingMovies()`** (`app/services/upcoming_import_service.ts`)
- Il lit les pages une par une avec un `do … while`, parce qu'il faut appeler la page 1 au moins une fois pour connaître le nombre total de pages. Il s'arrête à `MAX_PAGES = 5` ou à la dernière page de TMDB (le plus petit des deux).
- Il ne garde que les films qui sortent aujourd'hui ou plus tard (heure de Paris). J'utilise `DateTime.fromISO(date, { zone: 'Europe/Paris' })` : `{ zone }` lit directement la date comme une date de Paris, alors que `setZone` convertit après coup, ce qui peut décaler l'heure, et parfois le jour.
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
- `startApp` : la commande a besoin de l'application démarrée pour utiliser la base et les modèles.
- Sans `--queue`, c'est la commande elle-même qui fait l'import, et elle affiche le nombre de films ajoutés et mis à jour.
- Avec `--queue`, la commande met juste le job en file, et c'est le worker qui fait l'import.
- Le seeder appelle aussi `importUpcomingMovies()` : c'est le même code.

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
- Avant l'import : 4 films à venir sur 99.
- Après l'import : 55 films à venir sur 149.
- Deuxième import : 0 film ajouté, donc pas de doublon.

### Étape 7 : la section « Prochainement au cinéma »

**Ce que j'ai compris :** ajouter un rail sur la page d'accueil avec 6 films à venir, du plus proche au plus lointain. Il affiche la date de sortie en toutes lettres et n'a pas de lien « Tout voir ». Les autres rails ne changent pas, et la bannière ne doit jamais montrer un film pas encore sorti.

**Fichiers :**
- `app/controllers/home_controller.ts` : je calcule `today` une seule fois, à l'heure de Paris. J'ajoute la requête `upcoming` (`releaseDate >= today`, tri `asc`, 6 films). La bannière ne prend plus que des films déjà sortis (`releaseDate <= today`).
- `app/transformers/movie_transformer.ts` : `releaseDate` est ajouté dans `toSummary()` et retiré de `toObject()`, qui le récupère déjà avec `...this.toSummary()`.
- `inertia/components/movie_card.tsx` : nouvelle prop `showReleaseDate`, qui affiche « Sortie le … » à la place de l'année et de la note.
- `inertia/components/movie_rail.tsx` : nouvelles props `showAll` et `showReleaseDate`.
- `inertia/pages/home.tsx` : le nouveau rail, placé après « Dernières sorties » pour suivre l'ordre du temps (sortis récemment, puis bientôt).

**Mes choix :**
- **Des props facultatives** : si on ne les donne pas, le composant garde son comportement actuel. Les 3 rails existants n'ont rien à modifier.
- **`showAll = true` par défaut** : sans cette valeur, `showAll` vaudrait `undefined`, et les autres rails perdraient leur lien « Tout voir ».
- **`NULL <= date` en SQL** : le résultat n'est ni vrai ni faux mais `NULL`, donc les films sans date sont exclus automatiquement.
- **`timeZone: 'UTC'`** : `new Date("2026-12-16")` lit la date à minuit UTC. Sans `timeZone: 'UTC'`, un visiteur à Montréal verrait « 15 décembre ». En l'affichant en UTC, on garde la date telle qu'elle est écrite.
- **Si aucun film n'est à venir**, `MovieRail` renvoie `null`, donc la section n'apparaît pas.

**Vérification :**
<!-- à vérifier : garde seulement ce que tu as vraiment vu -->
- `npm run typecheck` passe sans nouvelle erreur.
- Sur la page d'accueil, le rail affiche 6 films avec « Sortie le … », du plus proche au plus lointain, sans lien « Tout voir ».
- Les autres rails n'ont pas changé, et la bannière montre un film déjà sorti.

---

## Mon agent IA

### AGENTS.md

Le `AGENTS.md` donne à l'agent le contexte du projet à chaque session : la stack, les commandes, les contraintes du TP (`@adonisjs/queue`, files `tmdb` et `mails`, fuseau `Europe/Paris`) et les interdits (ne jamais lire ni commiter le `.env`).

**Règles ajoutées en cours de route :**
- **« Me guider en mini-étapes »** : l'agent me donnait directement tout le code, et je ne comprenais pas ce que je rendais. Maintenant il découpe chaque étape en petites étapes, avec des indices et une vérification à chaque fois, et j'écris le code moi-même.
<!-- ajoute les autres règles, avec le problème qui les a provoquées -->

### Skills

Je n'ai pas créé de skill : `AGENTS.md` suffisait, parce que chaque étape du TP était différente et que je n'ai pas répété plusieurs fois la même tâche.

La skill que j'aurais pu créer : **créer un job `@adonisjs/queue`**, parce que j'en ai écrit plusieurs (`SyncMovie`, `SyncAllMovies`, `ImportUpcomingMovies`) avec toujours les mêmes règles.
Sa description : *« Créer un job @adonisjs/queue dans app/jobs selon les conventions du projet : file tmdb ou mails, retries avec exponentialBackoff, log du résultat dans execute() et log d'erreur dans failed(). »*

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

**Pourquoi un job par film plutôt qu'un seul job qui boucle ?**
Si TMDB échoue sur un film, seul ce film est retenté. Avec un seul gros job, une erreur au 80ᵉ film ferait tout recommencer depuis le début, donc des centaines d'appels TMDB pour rien. Plusieurs jobs peuvent aussi être traités en parallèle par le worker.

### Étape 9 : alerte du jour J
<!-- séance 2 : pourquoi la requête HTTP n'est jamais ralentie ? -->

---

## Schéma d'une alerte de sortie
<!-- séance 2 : du clic sur « M'avertir à la sortie » jusqu'à l'email reçu -->

## Ce qui m'a posé problème

**Le test de la planification (étape 4)** : la synchro ne se lançait pas. J'ai compris que le worker était arrêté et que ma modification de `next_run_at` dans TablePlus n'était pas enregistrée. J'ai relancé le worker et bien enregistré la modification, et le job s'est lancé.

<!-- à vérifier : garde seulement si ça t'est vraiment arrivé -->
**La nouvelle planification n'apparaissait pas (étape 6)** : `queue:scheduler:list` ne montrait pas l'import de 2h. C'est le serveur web qui enregistre les planifications au démarrage : il fallait redémarrer `npm run dev`.

## Ce que je n'ai pas compris ou pas terminé

- **Synopsis tronqués dans `movies:sync`** : le sujet demande de tronquer les synopsis trop longs dans le tableau, je ne l'ai pas encore fait.

- **Le rail « Populaires » et `.offset(1)`** : `.offset(1)` saute le film le plus populaire, parce que c'était lui qui était dans la bannière. Maintenant, la bannière ne prend plus que des films sortis. Si le film le plus populaire est un film à venir, il disparaît des « Populaires » alors qu'il n'est pas dans la bannière, et le film de la bannière peut apparaître deux fois. Je ne l'ai pas corrigé.