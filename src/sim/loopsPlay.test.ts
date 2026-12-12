import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import type { ArchDocument } from '../model/types'
import { HOME_LOOP_LOOK } from '../scene/homeLoops/drawn'
import { loopsToDraw } from '../scene/homeLoops/sheaves'
import { useDoc } from '../store/docStore'
import { drawsHomeLoops } from '../store/drawsHomeLoops'
import { shapesShownIn } from '../store/selectors'
import { useUI } from '../store/uiStore'
import { laidHomeLoops, lessMotionHolds, whyNoLoopTravels } from './loopsPlay'
import { docOf } from './testkit'

/** Two shapes side by side and no connector; with `loop`, one loop from the first to the second. */
function twoShapes(loop: boolean, apart = 240): ArchDocument {
  useDoc.getState().setDocument(docOf([{ id: 'a' }, { id: 'b', x: apart }]))
  if (loop) useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
  return useDoc.getState().doc
}

/** Whether the scene would show an arrowhead travelling on the stage now, asked as the scene asks it. */
function sceneShowsTravel(): boolean {
  const doc = useDoc.getState().doc
  const ui = useUI.getState()
  if (!drawsHomeLoops(ui.viewMode) || lessMotionHolds()) return false
  const drawn = loopsToDraw(doc, layoutHomeLoops(doc, { shown: shapesShownIn(doc, ui.shownNodeIds) }), 1)
  return drawn.some(({ laid }) => laid.rx >= HOME_LOOP_LOOK.leastHeadRx)
}

beforeEach(() => {
  useUI.setState({ appMode: 'basic', viewMode: '2d', shownNodeIds: null, exporting: false })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('whether a loop would travel', () => {
  it('says that one would where a loop is drawn in the 2D view, as the scene shows it', () => {
    twoShapes(true)
    expect(whyNoLoopTravels()).toBeNull()
    expect(sceneShowsTravel()).toBe(true)
  })

  it('says that none is there on a drawing with no loop', () => {
    twoShapes(false)
    expect(whyNoLoopTravels()).toBe('none')
    expect(sceneShowsTravel()).toBe(false)
  })

  it('says that none is there while a shape of the only loop is not shown', () => {
    twoShapes(true)
    useUI.setState({ shownNodeIds: ['a'] })
    expect(whyNoLoopTravels()).toBe('none')
    expect(sceneShowsTravel()).toBe(false)
  })

  it('says that the view is 3D where a loop would be drawn in the 2D view', () => {
    twoShapes(true)
    useUI.setState({ viewMode: '3d' })
    expect(whyNoLoopTravels()).toBe('view3d')
    expect(sceneShowsTravel()).toBe(false)
  })

  it('says that less motion holds it where the system asks for less motion', () => {
    twoShapes(true)
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    expect(whyNoLoopTravels()).toBe('lessMotion')
    expect(sceneShowsTravel()).toBe(false)
  })

  it('answers as the scene shows it for a loop at any length, a loop too short for arrowheads too', () => {
    for (const apart of [240, 120, 60, 30, 10]) {
      twoShapes(true, apart)
      expect(whyNoLoopTravels() === null, `shapes ${apart} apart`).toBe(sceneShowsTravel())
    }
  })
})

describe('the loops as they are laid', () => {
  it('are laid out once for one drawing and one set of shown shapes, whoever asks', () => {
    const doc = twoShapes(true)
    const first = laidHomeLoops(doc, shapesShownIn(doc, null))
    expect(laidHomeLoops(doc, shapesShownIn(doc, null))).toBe(first)
    expect([...first.keys()]).toEqual([...layoutHomeLoops(doc, { shown: shapesShownIn(doc, null) }).keys()])
  })

  it('are laid out anew when a shape leaves the stage', () => {
    const doc = twoShapes(true)
    const first = laidHomeLoops(doc, shapesShownIn(doc, null))
    expect(laidHomeLoops(doc, shapesShownIn(doc, ['a']))).not.toBe(first)
  })
})
