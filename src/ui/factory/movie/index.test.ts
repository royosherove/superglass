// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../../factory'
import { scenariosOf } from '../../../model/factory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { useStory } from '../story/store'
import { factoryViewParts } from '../slots'
import { viewHasTab } from '../views'
import { makeMovie } from './actions'
import './index'
import { letGo } from './driver'
import { stageAway, stageWithStory } from './testkit'
import type { StandIn } from './testkit'

// The frame draws itself a moment after it is put on the stage: the page's own watcher of sizes stands for the whole file.
vi.stubGlobal('ResizeObserver', class {
  observe(): void {}
  disconnect(): void {}
})

describe('the Movie view\'s registration', () => {
  let camera: StandIn
  beforeEach(() => {
    camera = stageWithStory()
  })
  afterEach(stageAway)

  it('is on the strip once its card is registered, plays the lead step by step and shows a run when it opens', () => {
    const parts = factoryViewParts('movie')
    expect(parts.Card).toBeDefined()
    expect(viewHasTab('movie')).toBe(true)
    expect([parts.part, parts.needsRun]).toEqual(['lead', true])
  })

  it('wears the story\'s dress while it is open and leaves nothing on the stage: no caption, no plate, no spotlight, no frame, nobody at the camera', () => {
    const parts = factoryViewParts('movie')
    makeMovie()
    parts.enter?.()
    useRun.getState().seekBeat(1)
    expect(useRun.getState().caption).not.toBeNull()
    expect(document.querySelector('canvas')?.parentElement?.querySelector('.movie-frame')).not.toBeNull()
    parts.leave?.()
    const playback = useRun.getState()
    expect(playback.caption).toBeNull()
    expect(playback.spotlight).toBeNull()
    expect(playback.callouts).toEqual([])
    expect(document.querySelector('.movie-frame')).toBeNull()
    expect(useUI.getState().showUI).toBe(true)
  })

  it('opens on the scenario of the movie last chosen, of a run as of a story', () => {
    const [first, second] = scenariosOf(useDoc.getState().doc)
    useDoc.getState().setMovies([{ id: 'r', name: 'A run', plays: { run: second.id }, marks: [] }])
    useUI.getState().setScenario(first.id)
    const parts = factoryViewParts('movie')
    parts.enter?.()
    try {
      expect(useUI.getState().scenarioId).toBe(second.id)
    } finally {
      parts.leave?.()
    }
  })

  it('has ONE camera: with Story\'s closer look at each step switched on, Story\'s directed camera travels to a step while no movie drives, and stands down while one does', () => {
    useStory.setState({ settings: { ...useStory.getState().settings, closeIn: true } })
    const parts = factoryViewParts('movie')
    makeMovie()
    parts.enter?.()
    try {
      // A scrub takes the camera for the movie: every step from here is placed by its driver, at once.
      useRun.getState().seekBeat(1)
      camera.flown = 0
      useRun.getState().seekBeat(2)
      expect(camera.flown).toBe(0)
      // Nobody drives: the story's own camera goes to the next step, as it does in Story.
      letGo()
      useRun.getState().seekBeat(3)
      expect(camera.flown).toBeGreaterThan(0)
    } finally {
      parts.leave?.()
      useStory.setState({ settings: { ...useStory.getState().settings, closeIn: false } })
    }
  })
})
