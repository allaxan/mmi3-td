import { Job } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import Movie from '#models/movie'
import SyncMovie from '#jobs/sync_movie'


export default class SyncAllMovies extends Job<Record<string, never>> {
  static options: JobOptions = {
    queue: 'tmdb',
   
  }

    async execute() {
    const movies = await Movie.query().select('id')

    await SyncMovie.dispatchMany(movies.map((movie) => ({ movieId: movie.id }))).run()

    logger.info(`${movies.length} films mis en file pour synchronisation`)
  }

  async failed(error: Error) {
    logger.error(`SyncAllMovies a échoué : ${error.message}`)
  }
}