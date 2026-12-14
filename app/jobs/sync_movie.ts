import { Job, exponentialBackoff } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import { HTTPError } from 'ky'
import Movie from '#models/movie'
import { syncMovie } from '#services/movie_sync_service'


interface SyncMoviePayload {
  movieId: number
}

export default class SyncMovie extends Job<SyncMoviePayload> {
  static options: JobOptions = {
    queue: 'tmdb',
    retry: {
      maxRetries: 5,
      backoff: exponentialBackoff({ baseDelay: '30s', maxDelay: '10m' }),
    },
  }



  async execute() {
    const movie = await Movie.find(this.payload.movieId)
    if (!movie) {
      logger.info(`Film ${this.payload.movieId} absent de la base : rien à faire`)
      return
    }

    try {
      const changes = await syncMovie(movie)
      logger.info(`Film ${movie.id} synchronisé : ${changes.length} changement(s)`)
    } catch (error) {
      if (error instanceof HTTPError && error.response.status === 404) {
        logger.warn(`Movie with id ${movie.id} not found on TMDB`)
        return
      }
      throw error
    }
  }

  async failed(error: Error) {
    logger.error(`Failed to sync movie with id ${this.payload.movieId}:
       ${error.message}`)
  }
}