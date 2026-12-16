import type { HttpContext } from '@adonisjs/core/http'
import Movie from '#models/movie'
import MovieFollow from '#models/movie_follow'
import auth from '#config/auth'

export default class MovieFollowsController {
  async store({ params, auth, response }: HttpContext) {
    // 1. L'utilisateur connecté
    const user = auth.getUserOrFail()

    // 2. Le film (404 s'il n'existe pas)
    const movie = await Movie.findOrFail(params.id)

    // 3. Refuser si le film est déjà sorti
    if (!movie.isUpcoming) {
      return response.badRequest('Ce film est déjà sorti')
    }

    // 4. Créer le suivi, ou récupérer celui qui existe déjà
    await MovieFollow.firstOrCreate({ userId: user.id, movieId: movie.id })

    // 5. Revenir sur la page du film
    return response.redirect().back()
  }

  async destroy({ params, auth, response }: HttpContext) {


    const user = auth.getUserOrFail()

     await MovieFollow.query()
      .where('userId', user.id)
      .where('movieId', params.id)
      .delete()

      return reponse.redirect().back()
     

  }
}