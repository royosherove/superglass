// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { searchSteps } from '../../geometry/path'
import { getRoutes } from '../../geometry/routing'
import { createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { goInsideByClick } from '../../scene/clickGoesInside'
import { openDiagramOf, whenDiagramSteady } from '../../scene/diagramTransition'
import { addressesAreAskedBy, linksAreFollowedBy } from '../../scene/linkFollower'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { drawingOfTwoLevels, ELSEWHERE, IN_THE_MILL, IN_THE_SIEVE, laidInside, MILL, ONE_CONNECTOR, rowsOfFifty, SACKS, SIEVE, someTurned } from './insideTestkit'
import { CONNECTORS_BOUND, SHAPES_BOUND } from './stillBound'
import { routesPastTheBound, SLICE_STEPS } from './stillRoutes'
import { goInside, goOut, readerGoesInside } from './wayInside'

vi.mock('../../scene/diagramTransition', async (theApps) => {
  const moves = await theApps<typeof import('../../scene/diagramTransition')>()
  return { ...moves, openDiagramOf: vi.fn(moves.openDiagramOf) }
})
vi.mock('./stillRoutes', async (theFrames) => {
  const routes = await theFrames<typeof import('./stillRoutes')>()
  return { ...routes, routesPastTheBound: vi.fn(routes.routesPastTheBound) }
})

const openDiagram = () => useDoc.getState().doc.openDiagramId ?? null
const file = () => serializeDocument(useDoc.getState().doc)
const selected = () => useUI.getState().selection
/** Whoever would follow a link or ask about an address, had the viewer said anybody. */
const asked = vi.fn()

/** The made-up drawing with more shapes in the diagram inside "Mill" than the still stage is given. */
function withTooMuchInTheMill(): ArchDocument {
  const doc = drawingOfTwoLevels()
  const mill = doc.diagrams![IN_THE_MILL]
  for (let index = 0; index <= SHAPES_BOUND; index++) mill.nodes[`n_grain_${index}`] = createNode({ id: `n_grain_${index}`, layerId: mill.layers[0].id })
  return doc
}

/** The diagrams that these rows lay inside "Sacks", and inside a second shape "Sieve" at the top. */
const IN_THE_SACKS = 'g_sacks'
const IN_THE_YARD = 'g_yard'

/** The made-up drawing with the rows of fifty inside "Sacks": as many shapes and connectors as the still stage is given. */
const withRowsInTheSacks = (shape?: typeof someTurned): ArchDocument => laidInside(drawingOfTwoLevels(), SACKS, IN_THE_SACKS, rowsOfFifty(SHAPES_BOUND, CONNECTORS_BOUND, shape))

/** The made-up drawing with a second shape of the id of "Sieve" at the top, which holds a diagram of its own. */
function withASieveAtTheTop(): ArchDocument {
  const doc = drawingOfTwoLevels()
  doc.nodes[SIEVE] = createNode({ id: SIEVE, layerId: doc.layers[0].id, label: 'Sieve of the yard' })
  return laidInside(doc, SIEVE, IN_THE_YARD, rowsOfFifty(2, 1))
}

/**
 * The search steps of each piece of the work between two times that the thread is handed back, from here on.
 * The thread is handed back over a channel that is made for it (./stillRoutes.ts).
 */
function piecesOfTheWork(): () => number[] {
  const taken: number[] = []
  let last = searchSteps()
  const mark = (): void => {
    taken.push(searchSteps() - last)
    last = searchSteps()
  }
  vi.stubGlobal(
    'MessageChannel',
    class extends MessageChannel {
      constructor() {
        super()
        mark()
      }
    },
  )
  return () => {
    mark()
    return taken
  }
}

/** Puts a drawing on a stage that is held read only, as the frame does. */
function held(doc: ArchDocument): void {
  holdReadOnly(false)
  useDoc.getState().setDocument(doc)
  holdReadOnly(true)
}

beforeEach(() => {
  // The moves are made without their flight, as for a reader who asks for less motion.
  window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia
  linksAreFollowedBy(asked)
  addressesAreAskedBy(asked)
  held(drawingOfTwoLevels())
  useUI.getState().clearSelection()
  readerGoesInside()
})
afterEach(() => {
  holdReadOnly(false)
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('the way of a reader into the diagram inside a shape', () => {
  it('answers a press on the mark of a shape: the place changes and the drawing does not', async () => {
    const before = file()
    const plain = vi.fn()
    goInsideByClick(undefined, MILL, plain)
    await vi.waitFor(() => expect(openDiagram()).toBe(IN_THE_MILL))
    await whenDiagramSteady()
    expect(plain).not.toHaveBeenCalled()
    expect(file()).toBe(before)
  })

  it('goes two levels in and two out, one level a press', async () => {
    expect(await goInside(MILL)).toBe(true)
    expect(await goInside(SIEVE)).toBe(true)
    expect(openDiagram()).toBe(IN_THE_SIEVE)
    expect(await goOut()).toBe(true)
    expect(openDiagram()).toBe(IN_THE_MILL)
    expect(await goOut()).toBe(true)
    expect(openDiagram()).toBe(null)
    expect(await goOut()).toBe(false)
  })

  it('comes out to the diagram and the selection of before: the shape that was left is not selected', async () => {
    const before = selected()
    await goInside(MILL)
    await goOut()
    expect(openDiagram()).toBe(null)
    expect(selected()).toEqual(before)
  })

  it('never has a diagram made, and opens from the start view where the block asks no view', async () => {
    await goInside(MILL)
    expect(openDiagramOf).toHaveBeenLastCalledWith(MILL, { create: false, fromStart: true })
  })

  it('keeps the view that the block asks: no start view is taken then', async () => {
    readerGoesInside('2d')
    await goInside(MILL)
    expect(openDiagramOf).toHaveBeenLastCalledWith(MILL, { create: false, fromStart: false })
  })

  it.each([
    ['holds no diagram', SACKS, drawingOfTwoLevels],
    ['links to a diagram at an address', ELSEWHERE, drawingOfTwoLevels],
    ['is not in the drawing', 'n_nobody', drawingOfTwoLevels],
    ['holds a diagram past the bound of the still stage', MILL, withTooMuchInTheMill],
  ])('does nothing at a shape that %s: nothing moves, nothing is asked, nothing is said', async (_why, shape, drawing) => {
    held(drawing())
    const before = useDoc.getState().doc
    expect(await goInside(shape)).toBe(false)
    expect(useDoc.getState().doc).toBe(before)
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(asked).not.toHaveBeenCalled()
    expect(useUI.getState().toasts).toEqual([])
  })
})

describe('the routes of a diagram inside, asked before the reader goes in', () => {
  it('are past the bound of the still stage: they are asked in slices, nothing moves, and a press more is answered from what is known', async () => {
    held(withRowsInTheSacks(someTurned))
    const before = useDoc.getState().doc
    const pieces = piecesOfTheWork()
    expect(await goInside(SACKS)).toBe(false)
    const taken = pieces()
    expect([taken.length >= 10, Math.max(...taken) <= SLICE_STEPS + ONE_CONNECTOR], `${taken.length} pieces, the longest of ${Math.max(...taken)} steps`).toEqual([true, true])
    const steps = searchSteps()
    expect(await goInside(SACKS)).toBe(false)
    expect(searchSteps() - steps).toBe(0)
    expect(routesPastTheBound).toHaveBeenCalledTimes(1)
    expect(useDoc.getState().doc).toBe(before)
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(useUI.getState().toasts).toEqual([])
  })

  it('are within the bound: they are worked out in slices, the reader goes in, and the stage that asks for them takes no step more', async () => {
    held(withRowsInTheSacks())
    const pieces = piecesOfTheWork()
    expect(await goInside(SACKS)).toBe(true)
    await whenDiagramSteady()
    const taken = pieces()
    expect([taken.length >= 20, Math.max(...taken) <= SLICE_STEPS + ONE_CONNECTOR], `${taken.length} pieces, the longest of ${Math.max(...taken)} steps`).toEqual([true, true])
    expect(openDiagram()).toBe(IN_THE_SACKS)
    const steps = searchSteps()
    getRoutes(useDoc.getState().doc)
    expect(searchSteps() - steps).toBe(0)
  })

  it('are asked of one diagram at a time: of two presses at once the first goes in, and the second starts no check and no move', async () => {
    held(laidInside(drawingOfTwoLevels(), SACKS, IN_THE_SACKS, rowsOfFifty(2, 1)))
    const presses = [goInside(MILL), goInside(SACKS)]
    expect(await Promise.all(presses)).toEqual([true, false])
    expect(routesPastTheBound).toHaveBeenCalledTimes(1)
    expect(openDiagramOf).toHaveBeenCalledTimes(1)
    expect(openDiagram()).toBe(IN_THE_MILL)
  })

  it.each([
    ['no shape of that id stands', drawingOfTwoLevels],
    ['a shape of the same id stands with a diagram of its own', withASieveAtTheTop],
  ])('open nothing for a reader who has gone out meanwhile, to a place where %s', async (_where, drawing) => {
    held(drawing())
    expect(await goInside(MILL)).toBe(true)
    await whenDiagramSteady()
    let checked = (_past: boolean): void => {}
    vi.mocked(routesPastTheBound).mockImplementationOnce(() => new Promise((answer) => (checked = answer)))
    const press = goInside(SIEVE)
    expect(await goOut()).toBe(true)
    await whenDiagramSteady()
    const atTheTop = useDoc.getState().doc
    checked(false)
    expect(await press).toBe(false)
    await whenDiagramSteady()
    expect(useDoc.getState().doc).toBe(atTheTop)
    expect(openDiagram()).toBe(null)
    expect(openDiagramOf).toHaveBeenCalledTimes(1)
  })
})
