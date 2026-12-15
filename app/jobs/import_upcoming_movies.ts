import { Job, exponentialBackoff } from '@adonisjs/queue'
import type { JobOptions } from '@adonisjs/queue/types'
import logger from '@adonisjs/core/services/logger'
import { importUpcomingMovies } from '#services/upcoming_import_service'
export default class ImportUpcomingMovies extends Job<Record<string, never>> {
  static options: JobOptions = {
    queue: 'tmdb',
    maxRetries: 3,
    retry: {
      backoff: exponentialBackoff(),
    },
  }

  async execute() {
    const { created, updated } = await importUpcomingMovies()
    logger.info(`Import des prochaines sorties : ${created} ajoutés, ${updated} mis à jour`)
  }

  async failed(error: Error) {
    logger.error({ err: error }, 'Import des prochaines sorties échoué définitivement')
  }
}