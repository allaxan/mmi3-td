import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { importUpcomingMovies } from '#services/upcoming_import_service'
import ImportUpcomingMovies from '#jobs/import_upcoming_movies'

export default class MoviesUpcoming extends BaseCommand {
  static commandName = 'movies:upcoming'
  static description = 'Import des prochaines sorties'
  static options: CommandOptions = { startApp: true }

  @flags.boolean({ description: "Mettre le job en file d'attente" })
  declare queue: boolean

  async run() {
    if (this.queue) {
      await ImportUpcomingMovies.dispatch({}).run()
      this.logger.success('Import des prochaines sorties mis en file')
      return
    }

    // CAS 2 : sinon → appeler le service directement
    //         et afficher "X ajoutés, Y mis à jour"
    const { created, updated } = await importUpcomingMovies()
    this.logger.success(`Import des prochaines sorties : ${created} ajoutés, ${updated} mis à jour`)
  }
}