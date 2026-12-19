import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { takeRunOff, useRun } from '../../../factory/runStore'
import { docOf } from '../../../sim/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { FactoryView } from '../../../store/uiStore'
import { registerFactoryView } from '../slots'
import { playStartsNoRunHere, sayOfPicture } from './actions'
import { A_PICTURE_PLAYS_IN_STORY, PLAY_STARTS_NO_RUN } from './words'

/*
 * Whether a press of Play would start no run, read from the stage as it stands: the open drawing, the run on the
 * stage and the view in hand. It never is so.
 */

let takeBack: Array<() => void> = []

beforeEach(() => {
  // Build and Phases wait for the first press of Play; Story shows a run as it opens.
  takeBack = [registerFactoryView('build', { part: 'lead' }), registerFactoryView('phases', { part: 'lead' }), registerFactoryView('story', { needsRun: true })]
})

afterEach(() => {
  useUI.setState({ toasts: [] })
  takeRunOff()
  for (const take of takeBack) take()
  useUI.setState({ appMode: 'basic', factoryView: 'build' })
})

/** Two shapes joined by a connector that carries work, in AI factory, in the view asked for. */
function stage(mark: 'marked' | 'not marked', view: FactoryView, run: 'a run' | 'no run'): boolean {
  useDoc.getState().setDocument(docOf([{ id: 'a' }, { id: 'b', x: 240 }], [{ id: 'ab', source: 'a', target: 'b' }]))
  if (mark === 'marked') useDoc.getState().updateFactory({ picture: true })
  useUI.setState({ appMode: 'factory', factoryView: view })
  takeRunOff()
  if (run === 'a run') useRun.getState().ensure()
  expect(useRun.getState().run !== null).toBe(run === 'a run')
  return playStartsNoRunHere()
}

describe('whether Play would start no run, on the stage as it stands', () => {
  it('is never so: with the mark `factory.picture` or without it, with a run or with none, in Build, in Phases and in Story', () => {
    const views: FactoryView[] = ['build', 'phases', 'story']
    const asked = (['marked', 'not marked'] as const).flatMap((mark) => views.flatMap((view) => [stage(mark, view, 'no run'), stage(mark, view, 'a run')]))
    expect(asked).toEqual(asked.map(() => false))
  })
})

describe('the two sentences that a picture answers a press with', () => {
  it('never stand together: saying one takes the other back, and one that still stands is not said a second time', () => {
    const stand = () => useUI.getState().toasts.map((up) => up.message)
    const storiesPlay = `${A_PICTURE_PLAYS_IN_STORY}.`
    sayOfPicture(PLAY_STARTS_NO_RUN)
    sayOfPicture(PLAY_STARTS_NO_RUN)
    expect(stand()).toEqual([PLAY_STARTS_NO_RUN])
    sayOfPicture(storiesPlay)
    expect(stand()).toEqual([storiesPlay])
    sayOfPicture(PLAY_STARTS_NO_RUN)
    expect(stand()).toEqual([PLAY_STARTS_NO_RUN])
  })
})
