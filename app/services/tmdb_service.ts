import env from '#start/env'
import ky, { type KyInstance } from 'ky'
import { DateTime } from 'luxon'


/**
 * https://developer.themoviedb.org/reference/movie-popular-list
 */
export interface TmdbMovie {
  id: number
  title: string
  original_title: string
  overview: string
  poster_path: string | null
  backdrop_path: string | null
  release_date: string
  vote_average: number
  vote_count: number
  popularity: number
  original_language: string
}

export function toMovieAttribute(movie: TmdbMovie) {
  return {
    tmdbId: movie.id,
    title: movie.title,
    originalTitle: movie.original_title,
    overview: movie.overview || null,
    posterPath: movie.poster_path,
    backdropPath: movie.backdrop_path,
    releaseDate: movie.release_date ? DateTime.fromISO(movie.release_date) : null,
    voteAverage: movie.vote_average,
    voteCount: movie.vote_count,
    popularity: movie.popularity,
    originalLanguage: movie.original_language,
  }
}
export class TmdbService {
  #client: KyInstance

  constructor() {
    this.#client = ky.create({
      prefix: env.get('TMDB_BASE_URL'),
      headers: {
        Authorization: `Bearer ${env.get('TMDB_READ_ACCESS_TOKEN').release()}`,
        Accept: 'application/json',
      },
    })
  }

  /**
   * Récupère une page de films populaires (20 films par page).
   */
  async popular(page: number = 1): Promise<TmdbMovie[]> {
    const response = await this.#client
      .get('movie/popular', { searchParams: { page, language: 'fr-FR' } })
      .json<{ results: TmdbMovie[] }>()

    return response.results
  }
  
  /**
   * Récupère une page des prochaines sorties en salle en France.
   * https://developer.themoviedb.org/reference/movie-upcoming-list
   */
  async upcoming(page: number = 1): Promise<{ results: TmdbMovie[]; totalPages: number }> {
    const response = await this.#client
      .get('movie/upcoming', { searchParams: { page, language: 'fr-FR', region: 'FR' } })
      .json<{ results: TmdbMovie[]; total_pages: number }>()

    return { results: response.results, totalPages: response.total_pages }
  }

  async details(tmdbId: number): Promise<TmdbMovie> {
    return this.#client
      .get(`movie/${tmdbId}`, { searchParams: { language: 'fr-FR' } })
      .json<TmdbMovie>()
  }
}

export default new TmdbService()
