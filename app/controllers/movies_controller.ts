import Movie from '#models/movie'
import MovieFollow from '#models/movie_follow'
import MovieTransformer from '#transformers/movie_transformer'
import type { HttpContext } from '@adonisjs/core/http'

export default class MoviesController {
  async index({ request, inertia }: HttpContext) {
    const page = request.input('page', 1)
    const search = request.input('search', '')

    const query = Movie.query().orderBy('popularity', 'desc')

    if (search) {
      query.whereLike('title', `%${search}%`)
    }

    const movies = await query.paginate(page, 25)

    return inertia.render('movies/index', {
      movies: MovieTransformer.paginate(movies.all(), movies.getMeta()).useVariant('toSummary'),
      search,
    })
  }

  async show({ params, inertia, auth }: HttpContext) {
    const movie = await Movie.findOrFail(params.id)

    // L'utilisateur suit-il ce film ? (false s'il n'est pas connecté)
    let isFollowing = false
    if (auth.user) {
      const follow = await MovieFollow.query()
        .where('userId', auth.user.id)
        .where('movieId', movie.id)
        .first()
      isFollowing = follow !== null
    }

    return inertia.render('movies/show', {
      movie: MovieTransformer.transform(movie),
      isFollowing,
    })
  }
}