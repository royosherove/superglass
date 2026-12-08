import { Download, Play as PlayIcon, Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { openMovieExport } from '../../../export/dialog/movieChosen'
import { openScenario, useRun } from '../../../factory'
import { scenariosOf } from '../../../model/factory'
import type { Movie } from '../../../model/movie'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { Button, Select } from '../../kit'
import { openView } from '../shell'
import { addThisView, makeMovie } from './actions'
import { answerMotion, backToPath, filmInHand, playFilm } from './driver'
import { useMovie, useMovieInHand } from './store'
import { ADD_VIEW, BACK_TO_PATH, CAMERA_YOURS, EXPORT, GO_TO_STORY, lessMotionAsks, MAKE_MOVIE, movieLine, NO_MOVIE, NO_STORY, NOT_NOW, PAUSE_TO_MOVE, PLAY, PLAY_SAYS, slowWords, STORY_TO_FILM } from './words'
import './movie.css'

/** Fewer pictures a second than this and the card says that the page was slow and the file is not. */
const SMOOTH = 24

/**
 * The Movie view's card (the view's brief, T1 to T3), in its three states: no story to film ("Tell a story
 * first", with the way to Story), a story and no movie of it (the ONE press, and the chooser of the story where
 * the diagram has more), a movie (its sentence, "Play", "Add this view", "Export" by the export's own door, and
 * what the camera is doing).
 * The card's main button takes the keyboard when the card comes: Enter makes the movie, Enter again plays it.
 */
export function Card() {
  const doc = useDoc((s) => s.doc)
  useUI((s) => s.scenarioId)
  // The steps are told by the run: the card reads again when one is there.
  useRun((s) => s.run)
  const movie = useMovieInHand()
  const stories = scenariosOf(doc).filter((one) => one.steps.length > 0)
  const story = openScenario()
  const state = stories.length === 0 ? 'no-story' : movie ? 'movie' : 'no-movie'
  const main = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Only where the keyboard is nowhere, or on this card already: a field a person types in keeps it, and so does the strip of views.
    if (document.activeElement === document.body || document.activeElement?.closest('.factory-card')) main.current?.focus()
  }, [state])

  if (state === 'no-story') {
    return (
      <div className="movie-card" data-state={state}>
        <p className="movie-card__line">{NO_STORY}</p>
        <div className="movie-card__row">
          <Button ref={main} variant="primary" onClick={() => openView('story')}>
            {GO_TO_STORY}
          </Button>
        </div>
      </div>
    )
  }
  if (!movie) {
    return (
      <div className="movie-card" data-state={state}>
        <p className="movie-card__line">{NO_MOVIE}</p>
        <div className="movie-card__row">
          <Button ref={main} variant="primary" disabled={story.steps.length === 0} onClick={makeMovie}>
            {MAKE_MOVIE}
          </Button>
        </div>
        {stories.length > 1 && (
          <div className="movie-card__row">
            <Select
              aria-label={STORY_TO_FILM}
              size="sm"
              value={stories.some((one) => one.id === story.id) ? story.id : null}
              options={stories.map((one) => ({ value: one.id, label: one.name }))}
              onChange={(id) => useUI.getState().setScenario(id)}
            />
          </div>
        )}
      </div>
    )
  }
  return <MovieInHand movie={movie} steps={story.steps.length} main={main} />
}

function MovieInHand({ movie, steps, main }: { movie: Movie; steps: number; main: RefObject<HTMLButtonElement | null> }) {
  const said = useMovie((s) => s.said)
  const taken = useMovie((s) => s.taken)
  const moving = useMovie((s) => s.moving)
  const asking = useMovie((s) => s.asking)
  const drew = useMovie((s) => s.drew)
  const film = filmInHand()
  const seconds = film?.times.seconds ?? 0
  if (asking !== null) {
    return (
      <div className="movie-card" data-state="asking">
        <p className="movie-card__line">{lessMotionAsks(seconds)}</p>
        <div className="movie-card__row">
          <Button ref={main} variant="primary" onClick={() => answerMotion(true)}>
            {PLAY}
          </Button>
          <Button onClick={() => answerMotion(false)}>{NOT_NOW}</Button>
        </div>
      </div>
    )
  }
  const note = moving ? PAUSE_TO_MOVE : (said ?? (taken ? CAMERA_YOURS : drew !== null && drew < SMOOTH ? slowWords(drew) : PLAY_SAYS))
  return (
    <div className="movie-card" data-state="movie">
      <p className="movie-card__line" data-testid="movie-line">
        {film ? movieLine(movie, steps, seconds) : movie.name}
      </p>
      <div className="movie-card__row">
        <Button ref={main} variant="primary" icon={<PlayIcon size={14} />} disabled={!film} onClick={playFilm}>
          {PLAY}
        </Button>
        <Button icon={<Plus size={14} />} disabled={!film || moving} onClick={addThisView}>
          {ADD_VIEW}
        </Button>
        <Button icon={<Download size={14} />} disabled={moving} onClick={() => openMovieExport(movie.id)}>
          {EXPORT}
        </Button>
        {taken && <Button onClick={backToPath}>{BACK_TO_PATH}</Button>}
      </div>
      <p className="movie-card__note" role="status" data-testid="movie-note">
        {note}
      </p>
    </div>
  )
}
