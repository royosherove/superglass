import { useRun } from '../../../factory'
import { registerFactoryView } from '../slots'
import { Card } from './Card'
import { filmInHand, filmMoves, picturesASecond, poseAt, secondNow } from './driver'
import { enter, leave } from './lifecycle'
import { movieInHand } from './store'
import { PLAY_KEY } from '../../../factory/words/playKey'

/**
 * The Movie view of the AI factory interface: a story filmed by camera marks.
 * Loading this file registers the view's places; the app loads it by itself (src/app/factoryViews.ts)
 * and nothing else imports this folder. The view is on the strip from the moment its card is registered here
 * (`needsCard` in ../views.ts).
 *
 * It plays the story's lead step by step and wears Story's dress (./lifecycle.ts); its camera is the movie's,
 * placed by the one driver (./driver.ts) from the pure half's reckoning (src/factory/movie, src/scene/movie).
 */

/** The status bar's sentence: what a person does next in this view. */
function hint(): string | null {
  if (!movieInHand()) return null
  return useRun.getState().playing ? `${PLAY_KEY} pauses the movie.` : `${PLAY_KEY} plays the movie here. Paused, turn the stage and press "Add this view".`
}

/**
 * Puts the view's handle for tests and harness scripts on the page: `window.__app.movie`: the movie in hand,
 * the film's second the page is at, how many seconds the film lasts, the pose on this stage at a second,
 * whether the film moves, and the pictures a second of the last Play.
 */
function publish(): void {
  const debug = (globalThis as { __app?: Record<string, unknown> }).__app
  if (!debug) return
  const film = (): ReturnType<typeof filmInHand> => filmInHand()
  debug.movie = {
    inHand: () => movieInHand(),
    seconds: () => {
      const now = film()
      return now ? secondNow(now) : null
    },
    lasts: () => film()?.times.seconds ?? null,
    cameraAt: (second: number) => {
      const now = film()
      return now ? poseAt(now, second) : null
    },
    playing: () => filmMoves(),
    picturesASecond: () => picturesASecond(),
  }
}

registerFactoryView('movie', { Card, enter, leave, part: 'lead', needsRun: true, hint })
publish()
