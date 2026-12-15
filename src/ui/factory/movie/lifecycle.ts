import { useRun } from '../../../factory'
import { showFilmOf } from '../../../factory/movie/driving'
import { scenariosOf } from '../../../model/factory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { viewOpensOn } from '../../sidePanel/away'
import { enter as wearStory, leave as takeStoryOff } from '../story/telling'
import { filmInHand, stopFilm, watch } from './driver'
import { hideFrame, showFrame } from './frameHost'
import { movieLastChosen, scenarioOf } from './store'

/**
 * Entering and leaving the Movie view (the view's brief, rules 2 and 10). The view wears Story's dress by
 * Story's own hands: the title, the caption, the plates, the spotlight and the end plate are put on the stage
 * and taken off by `enter` and `leave` of ../story/telling.ts, so the rests are as long as the captions read.
 * Nothing of a caption is drawn here.
 */

let unwatch: (() => void) | null = null
/** The core's hold on the camera was on before the view opened: the person's own "Follow", theirs again when the view is left. */
let holdFound = false
/** Takes the movie in hand off the stage as its film: there while the view is open. */
let offStage: (() => void) | null = null

/** The view opens: the scenario of the movie last chosen is in hand, the stage wears the story, the film's frame is on it. */
export function enter(): void {
  const movie = movieLastChosen()
  const scenario = movie ? scenarioOf(movie) : null
  if (scenario !== null && scenario !== useUI.getState().scenarioId && scenariosOf(useDoc.getState().doc).some((one) => one.id === scenario)) useUI.getState().setScenario(scenario)
  holdFound = useRun.getState().cameraHeld
  // The film on the stage is the movie in hand: one that leaves its captions out is seen without them here.
  offStage = showFilmOf(() => filmInHand()?.movie)
  wearStory()
  // Story asks the core to hold the camera on each step. Here the camera is the person's or the movie's and
  // nobody else's: the hold is off while the view is open.
  if (useRun.getState().cameraHeld) useRun.getState().holdCamera(false)
  // Story brings its own side tab forward; this view has none yet, so Design stays in front as in Build.
  viewOpensOn('design')
  unwatch = watch()
  showFrame()
}

/** The view closes: the film stops, the person's view is back, and no frame, plate or caption is left on the stage. */
export function leave(): void {
  stopFilm()
  unwatch?.()
  unwatch = null
  hideFrame()
  takeStoryOff()
  offStage?.()
  offStage = null
  if (holdFound && !useRun.getState().cameraHeld) useRun.getState().holdCamera(true)
  holdFound = false
}
