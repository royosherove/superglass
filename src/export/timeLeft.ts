/**
 * How long is left of a film that is being made, as the export dialog says it beside the frame count (the
 * film's brief, rule 4): "about 40 s left", in seconds under two minutes and in minutes from there. Nothing
 * for the first frames, from which a rate cannot be told, and nothing once the last frame is in. Pure.
 */

/** Frames that are made before a time left is said. */
export const FRAMES_BEFORE_SAID = 30

function aboutLeft(seconds: number): string {
  if (seconds < 120) return `about ${Math.max(1, Math.round(seconds))} s left`
  return `about ${Math.round(seconds / 60)} min left`
}

export function timeLeft(done: number, total: number, elapsedMs: number): string {
  if (!(done >= FRAMES_BEFORE_SAID) || !(total > done) || !(elapsedMs > 0)) return ''
  return aboutLeft(((total - done) * elapsedMs) / done / 1000)
}

/** The parts of a film that are made at a pace of their own, counted in frames. */
export interface FilmParts {
  /** The film's first frames: the camera turns about the whole diagram. */
  opening: number
  /** Its last frames: the camera goes from the last step back to the whole. */
  ending: number
  /**
   * How many times as long a frame of the opening takes to make as a frame of the steps, as measured: what the
   * steps' pace is reckoned from while few of them are made.
   */
  openingBesideSteps: number
}

/** The time left of a film as it is being made, asked once a frame. */
export interface FilmPace {
  /** After frame `done` of `total` was made, at `now` (milliseconds of any clock): the time left, as `timeLeft` says it. */
  left: (done: number, total: number, now: number) => string
}

/**
 * Frames of the steps that the pace reckoned from the opening counts for beside the steps' own (a hundred seconds of
 * film). The first steps of a story were made twice as fast as its last (fewer of its parts are on the stage),
 * so the steps' own first frames alone would say too little.
 */
const RECKONED_FRAMES = 3000

type Part = 'opening' | 'steps' | 'ending'

/**
 * The time left of a film as it is made. A film with no parts is told from the whole run (`timeLeft`). A movie's
 * film is not made at one pace: its opening took two to four times as long a frame as its steps, so the frames
 * left of each part are counted at that part's own pace. The opening's is told from its own frames. The steps'
 * is reckoned from the opening's (`openingBesideSteps`) and gives way to the steps' own frames as they are made.
 * The ending goes from a step back to the whole and is taken between the two until its own frames tell. `began`:
 * when the first frame was begun, on the clock `left` is asked with.
 */
export function filmPace(began: number, parts?: FilmParts): FilmPace {
  const made: Record<Part, { frames: number; ms: number }> = { opening: { frames: 0, ms: 0 }, steps: { frames: 0, ms: 0 }, ending: { frames: 0, ms: 0 } }
  let counted = { done: 0, at: began }
  const own = (part: Part): number | null => (made[part].frames >= FRAMES_BEFORE_SAID ? made[part].ms / made[part].frames : null)
  return {
    left(done, total, now) {
      if (!parts) return timeLeft(done, total, now - began)
      const endingFrom = total - parts.ending
      const part: Part = done <= parts.opening ? 'opening' : done > endingFrom ? 'ending' : 'steps'
      made[part].frames += done - counted.done
      made[part].ms += now - counted.at
      counted = { done, at: now }
      if (!(done >= FRAMES_BEFORE_SAID) || !(total > done)) return ''
      const opening = own('opening')
      const steps = opening === null ? own('steps') : ((opening / parts.openingBesideSteps) * RECKONED_FRAMES + made.steps.ms) / (RECKONED_FRAMES + made.steps.frames)
      if (steps === null) return ''
      const ending = own('ending') ?? (opening === null ? steps : (opening + steps) / 2)
      const left = { opening: Math.max(0, parts.opening - done), ending: total - Math.max(done, endingFrom) }
      const ms = left.opening * (opening ?? steps) + Math.max(0, total - done - left.opening - left.ending) * steps + left.ending * ending
      return aboutLeft(ms / 1000)
    },
  }
}
