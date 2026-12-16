# TP Ciné-club : synchro TMDB et alertes de sortie
 
## Lancer le projet
 
```bash
npm install
cp .env.example .env        # puis mettre les clés TMDB
node ace generate:key
node ace migration:run
node ace db:seed
```
 
Il faut deux terminaux :
 
```bash
npm run dev                          # serveur
node ace queue:work --all-queues     # worker
```
 
Les commandes :
 
```bash
node ace movies:sync 42              # met à jour le film 42
node ace movies:sync 42 --queue      # pareil mais c'est le worker qui le fait
node ace movies:sync --all           # met à jour tous les films
 
node ace movies:upcoming             # importe les prochaines sorties
node ace movies:upcoming --queue     # pareil mais c'est le worker qui le fait
```
 
<!-- Séance 2 : MailDev, notify:movie-releases -->
 
---
 
## Ma démarche
 
### Étape 0 : fork et AGENTS.md
 
J'ai fait le fork moi-même. Après j'ai demandé à l'IA de m'écrire le `AGENTS.md` avec ce que je connaissais déjà du projet : les commandes, les règles du TP et les interdits (ne jamais commit le `.env`, faire des commits dans un format précis).
 
### Étape 1 : installer la file
 
J'ai installé `@adonisjs/queue` avec `node ace add @adonisjs/queue` et j'ai choisi le driver database. Ensuite `node ace migration:run` a créé les tables de la file.
 
Les jobs qui appellent TMDB vont dans la file `tmdb`.
 
### Étape 2 : mettre à jour un film depuis TMDB
 
Les films viennent de TMDB mais leurs infos changent (note, votes, popularité, images…). Il faut donc pouvoir mettre à jour un film avec les infos de TMDB.
 
- `tmdb_service.ts` : les appels à TMDB et la fonction `toMovieAttribute`, qui transforme un film TMDB en film de ma base. Elle est écrite une seule fois et le seeder et la synchro l'utilisent tous les deux.
- `movie_sync_service.ts` : la fonction `syncMovie`. Elle met les nouvelles infos sur le film avec `merge()`, regarde ce qui a changé avec `$dirty` et `$original`, et enregistre seulement s'il y a un changement. Elle renvoie la liste des changements (colonne, avant, après).
 
Il faut lire les changements avant le `save()`, parce qu'après Lucid vide `$dirty`.
 
Pourquoi ne pas tout réécrire à chaque fois ? Ça évite d'écrire en base pour rien, et la liste des changements permet de savoir ce qui a vraiment changé.
 
### Étape 3 : les jobs de synchronisation
 
Il y a deux jobs :
 
- `sync_movie.ts` : met à jour un seul film.
  - Il est dans la file `tmdb` et réessaie 5 fois si TMDB plante, en attendant de plus en plus longtemps (de 30 s à 10 min).
  - Si TMDB renvoie 404 (le film n'existe plus), il écrit un avertissement et ne réessaie pas.
  - Si le film a été supprimé de la base entre-temps, il s'arrête sans erreur.
  - Si tous les essais ratent, `failed()` écrit l'erreur dans les logs.
- `sync_all_movies.ts` : prend tous les films et crée un job `SyncMovie` pour chacun.
 
### Étape 4 : synchro tous les jours à 3h
 
Dans `start/scheduler.ts` :
 
```ts
await SyncAllMovies.schedule({})
  .id('sync-all-movies')
  .cron('0 3 * * *')
  .timezone('Europe/Paris')
  .run()
```
 
- `.timezone('Europe/Paris')` : sinon l'heure est en UTC. En base `next_run_at` vaut `02:00 UTC`, donc 3h à Paris. Sans cette ligne ce serait 4h à Paris.
- `.id()` : quand je redémarre le serveur, la planification est mise à jour et pas créée en double. J'ai vérifié avec `node ace queue:scheduler:list`.
 
Pour tester sans attendre 3h, j'ai mis `next_run_at` dans le passé dans TablePlus. Le worker a lancé la synchro tout de suite, `run_count` est passé à 1 et la prochaine date a été recalculée pour 3h.
 
### Étape 5 : la commande `movies:sync`
 
La commande est dans `commands/movies_sync.ts`.
 
- Sans option, elle met à jour le film tout de suite et affiche un tableau des changements.
- Avec `--queue`, elle met le job en file et c'est le worker qui le fait.
- Avec `--all`, elle lance la mise à jour de tous les films.
- Si le film est déjà à jour, elle l'écrit au lieu d'afficher un tableau vide.
- Si l'id n'existe pas, si le film n'est plus sur TMDB, ou s'il n'y a ni id ni `--all`, elle affiche une erreur et se termine avec `exitCode = 1`.
 
`startApp: true` sert à démarrer l'application, sinon la commande ne peut pas utiliser la base.
 
### Étape 6 : importer les prochaines sorties
 
Le seeder importe seulement les films populaires, donc il n'y avait presque pas de films à venir. Il faut importer les prochaines sorties en France chaque nuit, avant la synchro de 3h.
 
Le service est dans `upcoming_import_service.ts` :
- J'ai utilisé un `do … while` parce qu'il faut charger la page 1 pour savoir combien il y a de pages. J'arrête à 5 pages maximum.
- Je garde seulement les films qui sortent aujourd'hui ou après. J'ai utilisé `{ zone: 'Europe/Paris' }` plutôt que `setZone`, parce que `setZone` convertit la date après coup et ça peut décaler le jour.
- Je mets les films dans une `Map` avec l'id TMDB, comme ça un film ne peut pas être là deux fois.
- Je compte les films déjà en base avant d'écrire. Après ce serait trop tard, ils seraient tous en base.
- J'enregistre avec `updateOrCreateMany('tmdbId', ...)` : si le film existe il est mis à jour, sinon il est créé. Donc pas de doublon.
 
Le reste :
- le job `ImportUpcomingMovies` appelle le service et écrit le résultat dans les logs (file `tmdb`, avec des retries) ;
- la planification est à 2h avec l'id `import-upcoming-movies` ;
- la commande `movies:upcoming` fait l'import elle-même, ou avec `--queue` elle laisse le worker le faire ;
- le seeder appelle aussi `importUpcomingMovies()`.
 
Pourquoi des retries ? Si TMDB est en panne à 2h et qu'il n'y a pas de retry, l'import est perdu jusqu'à la nuit d'après.
 
Pourquoi pas de try/catch pour le 404 ? `upcoming` ne cherche pas un film précis, donc pas de 404. Les erreurs possibles (TMDB en panne, trop de requêtes, réseau) sont temporaires, donc ça vaut le coup de réessayer.
 
Pourquoi un seul job ? L'import fait au maximum 5 appels à TMDB. Si ça rate, tout recommencer ne coûte pas grand-chose. À l'étape 3 il y a un appel par film, donc des centaines d'appels, c'est pour ça qu'il y a un job par film.
 
Pourquoi 2h et pas après 3h ? Les films ajoutés à 2h sont mis à jour par la synchro de 3h. Sinon ils attendraient la nuit d'après.
 
Et avec le même `.id()` pour les deux ? La deuxième planification remplacerait la première, et un des deux jobs ne tournerait plus.
 
Vérification : avant l'import j'avais 4 films à venir sur 99. Après, 55 sur 149. Au 2ᵉ import, 0 film ajouté, donc pas de doublon.
 
### Étape 7 : la section « Prochainement au cinéma »
 
Il faut un rail sur la page d'accueil avec 6 films à venir, du plus proche au plus lointain, avec la date de sortie écrite en entier et sans « Tout voir ». La bannière ne doit jamais montrer un film pas encore sorti.
 
- `home_controller.ts` : je calcule `today` à l'heure de Paris. J'ai ajouté la requête `upcoming` (date >= aujourd'hui, tri `asc`, 6 films). La bannière prend seulement des films déjà sortis.
- `movie_transformer.ts` : j'ai ajouté `releaseDate` dans `toSummary()` pour que les cartes aient la date.
- `movie_card.tsx` : prop `showReleaseDate` pour afficher « Sortie le … » à la place de l'année et de la note.
- `movie_rail.tsx` : props `showAll` et `showReleaseDate`.
- `home.tsx` : j'ai mis le rail après « Dernières sorties », pour avoir les films sortis puis ceux qui arrivent.
 
Les props sont facultatives, comme ça les autres rails n'ont rien à changer. `showAll` vaut `true` par défaut, sinon les autres rails perdraient leur « Tout voir ».
 
Les films sans date ne sortent pas dans les résultats, parce qu'en SQL `NULL <= date` ne donne pas vrai.
 
Pour la date, j'ai mis `timeZone: 'UTC'`. `new Date("2026-12-16")` lit la date à minuit UTC, donc sans ça quelqu'un à Montréal verrait le 15 décembre.
 
Si aucun film n'est à venir, le rail ne s'affiche pas, parce que `MovieRail` renvoie `null` quand la liste est vide.
 
Vérification : le rail affiche 6 films avec « Sortie le … » dans le bon ordre et sans « Tout voir ». Les autres rails n'ont pas changé.

Par exemple pour le 16 décembre en film il y aurai eu Avengers : Doomsday
 
---

### Étape 8 : Suivre un film à venir

Pour suivre un film a venir, il faudrait par exemple des alertes mails donc comme une newsletter, on a installé le paquet : `@adonisjs/mail` et on a configurer celui ci et on a choisi le plus connu qui est utilisé c'est le smtp, ce qui nous a créer donc dans `config/mail.ts` et ajoute les varibales dans `env.ts`
  
Le mailer utilisé par défaut `MAIL_MAILER`

Pourquoi MailDev plutôt que ta vraie boîte mail ?

On utilise MailDev plutôt que notre vrai boîte mail car imaginons qu'il y a un beug, la boite mail en envoie 100, personne ne recevera donc vraiment les 100 mails car c'est un webmail qui n'envoie pas les mails vraiment pour de vrai et apparait uniquement sur `http://localhost:1080`

**La méthode `store()` du contrôleur de suivi** : j'ai bloqué sur cette étape. Au début j'avais écrit :

    import auth from '#config/auth'
    import user from '#models/user'
    ...
    user = await auth.authenticate()

Ça ne marchait pas, et j'ai compris pourquoi :
- `#config/auth` c'est la configuration, pas l'utilisateur de la requête. Le bon `auth` vient du contexte : `store({ auth }: HttpContext)`.
- `user` était le modèle importé, je ne pouvais pas le remplacer. Il fallait une nouvelle variable `const user`.
- La route est déjà protégée par le middleware `auth`, donc `auth.getUserOrFail()` suffit pour avoir l'utilisateur connecté.

Ensuite l'IA m'a aidée pour la suite : trouver le film avec `findOrFail`, refuser s'il est déjà sorti avec `isUpcoming`, créer le suivi avec `firstOrCreate` et revenir sur la page avec `redirect().back()`.
 
## Mon agent IA
 
### AGENTS.md
 
Le `AGENTS.md` explique le projet à l'agent : la stack, les commandes, les règles du TP (`@adonisjs/queue`, files `tmdb` et `mails`, heure de Paris) et les interdits (ne pas lire ni commit le `.env`).
 
Règle ajoutée en cours de route : « me guider en mini-étapes » plutôt que de faire les grosses étapes et que quand je bloque il me donne tout. Au début l'agent me donnait tout le code d'un coup quand je bloquais et je ne comprenais pas ce que je rendais. Maintenant il découpe en petites étapes, me donne des indices, et c'est moi qui écris le code et je trouve ça plus facile a comprendre.
 
### Skills
 
Je n'ai pas fait de skill, le `AGENTS.md` suffisait parce que chaque étape était différente.
 
J'aurais pu faire une skill pour créer un job, parce que j'en ai écrit trois avec les mêmes règles (file, retries, logs). Description : « Créer un job @adonisjs/queue dans app/jobs : file tmdb ou mails, retries avec exponentialBackoff, log dans execute() et dans failed(). »
 
Conversations : voir [`docs/ia/`](docs/ia/).
 
---
 
## Réponses aux questions « À savoir expliquer »
 
### Étape 1 : process et file
 
Quels process tournent ? Le serveur web (`npm run dev`) qui reçoit les requêtes, et le worker (`node ace queue:work`) qui fait les jobs en arrière-plan. Le serveur web enregistre la planification en base, et le worker la lit et lance le job.
 
Pourquoi une file plutôt qu'un cron avec une boucle ? Les jobs sont gardés en base. Si ça plante, ils sont toujours là et peuvent être relancés. Une boucle qui plante s'arrête et tout ce qui restait est perdu.
 
### Étape 3 : un job par film
 
Si TMDB rate sur un film, seul ce film est relancé. Avec un seul gros job, une erreur au 80ᵉ film ferait tout recommencer depuis le début. Alors que là il reprendrai au 79e film.
 
### Étape 9 : alerte du jour J
 
---
 
## Schéma d'une alerte de sortie
 
## Ce qui m'a posé problème
 
Étape 4 : le test ne marchait pas. Le worker était arrêté et ma modification dans TablePlus n'était pas enregistrée. J'ai relancé le worker et bien enregistré, et le job s'est lancé.
 
Étape 6 : la planification de 2h n'apparaissait pas dans `queue:scheduler:list`. C'est le serveur qui enregistre les planifications quand il démarre, il fallait relancer `npm run dev`.
 
## Ce que je n'ai pas compris ou pas terminé
 
- Dans `movies:sync`, les synopsis trop longs ne sont pas coupés dans le tableau. Je ne l'ai pas encore fait.
- Le rail « Populaires » utilise `.offset(1)` pour sauter le film de la bannière. Mais maintenant la bannière prend seulement des films sortis. Si le film le plus populaire n'est pas encore sorti, il disparaît des Populaires sans être dans la bannière. Je ne l'ai pas corrigé.
 