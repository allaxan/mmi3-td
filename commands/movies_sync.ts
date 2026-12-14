import { BaseCommand, args, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { HTTPError } from 'ky'
import Movie from '#models/movie'
import SyncMovie from '#jobs/sync_movie'
import SyncAllMovies from '#jobs/sync_all_movies'
import { syncMovie } from '#services/movie_sync_service'

export default class MoviesSync extends BaseCommand {
  static commandName = 'movies:sync'
  static description = 'Met à jour un film (ou tous) depuis TMDB'
  static options: CommandOptions = { startApp: true }

  @args.string({ required: false, description: 'Identifiant local du film' })
  declare id?: string

  @flags.boolean({ description: 'Confier le travail au worker' })
  declare queue: boolean

  @flags.boolean({ description: 'Mettre à jour tout le catalogue' })
  declare all: boolean

      async run() {
      // CAS 1 : --all
      if (this.all) {
        await SyncAllMovies.dispatch({}).run()
        this.logger.success('Synchronisation complète mise en file')
        return
      }

      // CAS 2 : ni id, ni --all
      if (!this.id) {
        this.logger.error("Indiquez un identifiant de film ou l'option --all")
        this.exitCode = 1
        return
      }

      // CAS 3 : le film existe-t-il en base ?
      const movie = await Movie.find(Number(this.id))
      if (!movie) {
        this.logger.error(`Film ${this.id} introuvable en base`)
        this.exitCode = 1
        return
      }

      // CAS 4 : --queue
      if (this.queue) {
        await SyncMovie.dispatch({ movieId: movie.id }).run()
        this.logger.success(`Film ${movie.id} mis en file pour synchronisation`)
        return
      }

      // CAS 5 : tout de suite
      try {
        const changes = await syncMovie(movie)
        if (changes.length === 0) {
          this.logger.info(`Film ${movie.id} déjà à jour`)
          return
        }
        console.table(
          changes.map((change) => ({
            colonne: change.column,
            avant: change.before,
            après: change.after,
          }))
        )
      } catch (error) {
        if (error instanceof HTTPError && error.response.status === 404) {
          this.logger.error(`Film ${movie.id} introuvable sur TMDB`)
          this.exitCode = 1
          return
        }
        throw error
      }
    }
  }
