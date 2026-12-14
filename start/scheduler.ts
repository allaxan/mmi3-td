import SyncAllMovies from '#jobs/sync_all_movies'

await SyncAllMovies.schedule({})
  .id('sync-all-movies')
  .cron('0 3 * * *')
  .timezone('Europe/Paris')
  .run()