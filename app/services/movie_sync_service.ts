import Movie from '#models/movie'
import tmdb, { toMovieAttribute } from '#services/tmdb_service'

export interface MovieChange {
  column: string
  before: unknown
  after: unknown
}

/**
 * Met à jour un film depuis son détail TMDB.
 * N'écrit en base que si quelque chose a changé et renvoie la liste des changements.
 */
export async function syncMovie(movie: Movie): Promise<MovieChange[]> {
  const tmdbMovie = await tmdb.details(movie.tmdbId)

  movie.merge(toMovieAttribute(tmdbMovie))

  // On lit les changements AVANT save() : après, Lucid vide $dirty
  const changes = Object.keys(movie.$dirty).map((column) => ({
    column,
    before: movie.$original[column],
    after: movie.$dirty[column],
  }))

  if (changes.length > 0) {
    await movie.save()
  }

  return changes
}
