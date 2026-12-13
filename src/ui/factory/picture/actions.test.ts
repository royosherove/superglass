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
 * Whether a press of Play would start the first run of a picture, read from the stage as it stands: the open
 * drawing, the run on the stage and the view in hand.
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

describe('whether Play would start the first run of a picture, on the stage as it stands', () => {
  it('is so on a marked drawing with no run, in Build and in Phases', () => {
    expect([stage('marked', 'build', 'no run'), stage('marked', 'phases', 'no run')]).toEqual([true, true])
  })

  it('is not so once a run stands, in Build and in Phases', () => {
    expect([stage('marked', 'build', 'a run'), stage('marked', 'phases', 'a run')]).toEqual([false, false])
  })

  it('is not so in Story, with a run or with none', () => {
    expect([stage('marked', 'story', 'no run'), stage('marked', 'story', 'a run')]).toEqual([false, false])
  })

  it('is never so on a drawing that is not marked', () => {
    const views: FactoryView[] = ['build', 'phases', 'story']
    expect(views.flatMap((view) => [stage('not marked', view, 'no run'), stage('not marked', view, 'a run')])).toEqual([false, false, false, false, false, false])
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
