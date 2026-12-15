import { DateTime } from 'luxon'
import Movie from '#models/movie'
import tmdb, { type TmdbMovie, toMovieAttribute } from '#services/tmdb_service'

const MAX_PAGES = 5

export async function importUpcomingMovies() {
  const today = DateTime.now().setZone('Europe/Paris').startOf('day')
  const movies = new Map<number, TmdbMovie>()

  let page = 1
  let totalPages = 1

  do {
    const response = await tmdb.upcoming(page)
    totalPages = response.totalPages

    for (const movie of response.results) {
      if (DateTime.fromISO(movie.release_date, { zone: 'Europe/Paris' }).startOf('day') >= today) {
        movies.set(movie.id, movie)
      }
    }

    page++
  } while (page <= Math.min(MAX_PAGES, totalPages))

  const ids = [...movies.keys()] // Vérifier les films qui sont déjà dans la base 
  const result = await Movie.query().whereIn('tmdbId', ids).count('* as total').first()
  const updated = Number(result?.$extras.total ?? 0)

  // 2. Écrire sans doublon
  await Movie.updateOrCreateMany('tmdbId', [...movies.values()].map(toMovieAttribute))

  // 3. Renvoyer le résultat
  return { created: movies.size - updated, updated }
}