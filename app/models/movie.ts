import env from '#start/env'
import { MovieSchema } from '#database/schema'
import { DateTime } from 'luxon'


export default class Movie extends MovieSchema {
  get posterUrl(): string | null {
    return this.posterPath ? `${env.get('TMDB_IMAGE_BASE_URL')}/w500${this.posterPath}` : null
  }

  get backdropUrl(): string | null {
    return this.backdropPath ? `${env.get('TMDB_IMAGE_BASE_URL')}/w1280${this.backdropPath}` : null
  }

  get releaseYear(): number | null {
    return this.releaseDate ? this.releaseDate.year : null
  }

  get isUpcoming(): boolean {
    if (!this.releaseDate) {
      return false
    }
    return this.releaseDate > DateTime.now()
  }
}
  get isReleased(): boolean {
    if (!this.releaseDate) {
      return false
    }
    const today = DateTime.now().setZone('Europe/Paris').startOf('day')
    return this.releaseDate >= today
  }

