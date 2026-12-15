import ImportUpcomingMovies from '#jobs/import_upcoming_movies'
import SyncAllMovies from '#jobs/sync_all_movies'

await SyncAllMovies.schedule({})
  .id('sync-all-movies')
  .cron('0 3 * * *')
  .timezone('Europe/Paris')
  .run()

await ImportUpcomingMovies.schedule({})
  .id('import-upcoming-movies')
  .cron('0 2 * * *')
  .timezone('Europe/Paris')
  .run()