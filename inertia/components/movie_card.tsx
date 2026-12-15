import { type Data } from '@generated/data'
import { Link } from '@adonisjs/inertia/react'

type MovieCardProps = {
  movie: Data.Movie.Variants['toSummary']
  showReleaseDate?: boolean
}

export default function MovieCard({ movie, showReleaseDate }: MovieCardProps) {

  const details =
    showReleaseDate && movie.releaseDate
      ? `Sortie le ${new Date(movie.releaseDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`
      : `${movie.releaseYear ?? '—'} · ${movie.voteAverage.toFixed(1)}/10`

  return (
    <Link route="movies.show" routeParams={{ id: movie.id }}>
      {movie.posterUrl ? (
        <img src={movie.posterUrl} alt={movie.title} loading="lazy" />
      ) : (
        <div className="poster-placeholder">Pas d&apos;affiche</div>
      )}
      <h3>{movie.title}</h3>
      <p className="movie-card-meta">{details}</p>
    </Link>
  )
}