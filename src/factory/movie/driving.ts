/**
 * Two small facts of a film on the stage (the movie's brief, rule 8): plain module state that imports nothing.
 *
 * A MOVIE DRIVES THE CAMERA NOW: set by the Movie view's driver alone while it places the camera frame by frame;
 * read by whoever else moves the camera and must stand down then (the hold that keeps a step in view, Story's
 * directed camera), as they stand down for an export already.
 *
 * WHICH MOVIE'S FILM THE STAGE SHOWS: said by whoever puts a film there (the Movie view for the movie in hand,
 * the export for the film it makes) and asked where a step is dressed, since a movie may leave its captions out.
 */
let driving = false
/** The movie of a film on the stage, as whoever put it there says it now. */
type FilmOnStage = () => { captions?: boolean } | null | undefined
/** The films put on the stage and not taken off yet, the latest last: the stage shows the latest. None: no film is on the stage. */
const films: FilmOnStage[] = []

export function movieDrives(): boolean {
  return driving
}

export function driveByMovie(on: boolean): void {
  driving = on
}

/** False only while a film is on the stage whose movie says `captions: false`: a story is told with its captions. */
export function filmShowsCaptions(): boolean {
  return films[films.length - 1]?.()?.captions !== false
}

/**
 * A film is on the stage from now on: `movie` is asked whenever a step is dressed, so the movie in hand may
 * change under it. Returns what takes THIS film off again and no other, in whatever order films are taken off
 * (the Movie view leaves while an export it started still films): the stage is the latest one's that is left.
 */
export function showFilmOf(movie: FilmOnStage): () => void {
  films.push(movie)
  return () => {
    const place = films.lastIndexOf(movie)
    if (place >= 0) films.splice(place, 1)
  }
}
