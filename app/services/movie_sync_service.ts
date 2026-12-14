import Movie from '#models/movie'
import tmdb, { toMovieAttribute } from '#services/tmdb_service'

export interface MovieSyncChanges {
    title?: string
    originalTitle?: string
    overview?: string | null
    posterPath?: string | null
    backdropPath?: string | null
    releaseDate?: Date | null
    voteAverage?: number
    voteCount?: number
    popularity?: number
    originalLanguage?: string
}

export async function syncMovie(movie: Movie) {

    const tmdbMovie = await tmdb.details(movie.tmdbId)

    const payload = toMovieAttribute(tmdbMovie)

    movie.merge(payload)

    if (movie.$isDirty) {
        await movie.save()
    }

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
