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
import { SENTENCES } from '../loader/viewerSentences.ts'
import { INSIDE_WORDS } from './insideWords'
import { drawingOfTwoLevels, ELSEWHERE, IN_THE_MILL, IN_THE_SIEVE, laidInside, MILL, ONE_CONNECTOR, rowsOfFifty, SACKS, SIEVE, someTurned } from './insideTestkit'
import { CONNECTORS_BOUND, SHAPES_BOUND } from './stillBound'
import { routesPastTheBound, SLICE_STEPS } from './stillRoutes'
import { goInside, goOut, readerGoesInside, takeBack, useWayInside } from './wayInside'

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
/** The line that the reader is told of a press that opened nothing. */
const said = () => useWayInside.getState().unopened?.line
/** Whoever would follow a link or ask about an address, had the viewer said anybody. */
const asked = vi.fn()

/** The made-up drawing with more shapes in the diagram inside "Mill" than the still stage is given. */
function withTooMuchInTheMill(): ArchDocument {
  const doc = drawingOfTwoLevels()
  const mill = doc.diagrams![IN_THE_MILL]
  for (let index = 0; index <= SHAPES_BOUND; index++) mill.nodes[`n_grain_${index}`] = createNode({ id: `n_grain_${index}`, layerId: mill.layers[0].id })
  return doc
}

/** The made-up drawing where "Mesh", two levels in, holds the diagram inside "Mill": the one that the reader came through. */
function withTheMillInTheMesh(): ArchDocument {
  const doc = drawingOfTwoLevels()
  doc.diagrams![IN_THE_SIEVE].nodes.n_mesh.explodesTo = IN_THE_MILL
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
  takeBack()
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
  ])('does nothing at a shape that %s: nothing moves, nothing is asked, nothing is said', async (_why, shape, drawing) => {
    held(drawing())
    const before = useDoc.getState().doc
    expect(await goInside(shape)).toBe(false)
    expect(useDoc.getState().doc).toBe(before)
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(asked).not.toHaveBeenCalled()
    expect(useUI.getState().toasts).toEqual([])
    expect(said()).toBeUndefined()
  })
})

describe('a press that opens nothing, where the shape holds a diagram', () => {
  it('says that a diagram with more than the still stage is given is too large, in the sentence of a block that is too large: nothing moves, nothing is asked', async () => {
    held(withTooMuchInTheMill())
    const before = useDoc.getState().doc
    expect(await goInside(MILL)).toBe(false)
    expect(said()).toBe(SENTENCES['too long'])
    expect(useDoc.getState().doc).toBe(before)
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(routesPastTheBound).not.toHaveBeenCalled()
    expect(asked).not.toHaveBeenCalled()
  })

  it('says the sentence of the card of the app at a shape that holds the diagram the reader came through', async () => {
    held(withTheMillInTheMesh())
    await goInside(MILL)
    await goInside(SIEVE)
    expect(said()).toBeUndefined()
    expect(await goInside('n_mesh')).toBe(false)
    expect(said()).toBe(INSIDE_WORDS.here)
    expect(openDiagram()).toBe(IN_THE_SIEVE)
    expect(openDiagramOf).toHaveBeenCalledTimes(2)
  })

  it('says each line anew: the same line of a second press is a second saying', async () => {
    held(withTooMuchInTheMill())
    await goInside(MILL)
    const first = useWayInside.getState().unopened
    await goInside(MILL)
    expect(useWayInside.getState().unopened).toEqual(first)
    expect(useWayInside.getState().unopened).not.toBe(first)
  })

  it('takes the line back at a press that goes in, and at the way out', async () => {
    held(withTooMuchInTheMill())
    await goInside(MILL)
    held(drawingOfTwoLevels())
    expect(said()).toBe(SENTENCES['too long'])
    expect(await goInside(MILL)).toBe(true)
    expect(said()).toBeUndefined()
    held(withTheMillInTheMesh())
    await goInside(MILL)
    await goInside(SIEVE)
    await goInside('n_mesh')
    expect(said()).toBe(INSIDE_WORDS.here)
    expect(await goOut()).toBe(true)
    expect(said()).toBeUndefined()
  })

  it('where the routes cannot be worked out: the press answers no and throws nothing, the reader stays, the line says that it cannot be shown, and a press more is answered', async () => {
    vi.mocked(routesPastTheBound).mockRejectedValueOnce(new Error('made up: no route'))
    const before = useDoc.getState().doc
    expect(await goInside(MILL)).toBe(false)
    expect(said()).toBe(SENTENCES['no diagram'])
    expect(useDoc.getState().doc).toBe(before)
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(await goInside(MILL)).toBe(true)
    expect(openDiagram()).toBe(IN_THE_MILL)
    expect(said()).toBeUndefined()
  })
})

describe('the routes of a diagram inside, asked before the reader goes in', () => {
  it('are past the bound of the still stage: they are asked in slices, nothing moves, and a press more is answered from what is known', async () => {
    held(withRowsInTheSacks(someTurned))
    const before = useDoc.getState().doc
    const pieces = piecesOfTheWork()
    expect(await goInside(SACKS)).toBe(false)
    expect(said()).toBe(SENTENCES['too long'])
    takeBack()
    const taken = pieces()
    expect([taken.length >= 10, Math.max(...taken) <= SLICE_STEPS + ONE_CONNECTOR], `${taken.length} pieces, the longest of ${Math.max(...taken)} steps`).toEqual([true, true])
    const steps = searchSteps()
    expect(await goInside(SACKS)).toBe(false)
    expect(searchSteps() - steps).toBe(0)
    expect(said()).toBe(SENTENCES['too long'])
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

  it('are asked of one diagram at a time: of three presses at once the last alone is answered, with one check and one move', async () => {
    held(laidInside(drawingOfTwoLevels(), SACKS, IN_THE_SACKS, rowsOfFifty(2, 1)))
    const presses = [goInside(MILL), goInside(SACKS), goInside(MILL)]
    expect(await Promise.all(presses)).toEqual([false, false, true])
    expect(routesPastTheBound).toHaveBeenCalledTimes(1)
    expect(openDiagramOf).toHaveBeenCalledTimes(1)
    expect(openDiagram()).toBe(IN_THE_MILL)
  })

  it.each([
    ['within the bound', false],
    ['past the bound', true],
  ])('a press that comes while the routes of another diagram are asked is kept: it is answered when that check ends, and the press before it, with routes %s, makes no move and says nothing', async (_routes, past) => {
    held(laidInside(drawingOfTwoLevels(), SACKS, IN_THE_SACKS, rowsOfFifty(2, 1)))
    let checked = (_past: boolean): void => {}
    vi.mocked(routesPastTheBound).mockImplementationOnce(() => new Promise((answer) => (checked = answer)))
    const first = goInside(MILL)
    await vi.waitFor(() => expect(routesPastTheBound).toHaveBeenCalledTimes(1))
    const kept = goInside(SACKS)
    expect(openDiagram()).toBe(null)
    checked(past)
    expect([await first, await kept]).toEqual([false, true])
    expect(said()).toBeUndefined()
    expect(routesPastTheBound).toHaveBeenCalledTimes(2)
    expect(openDiagramOf).toHaveBeenCalledTimes(1)
    expect(openDiagram()).toBe(IN_THE_SACKS)
  })

  it('a kept press is not answered for a reader who has gone out meanwhile, to a place where a shape of the same id stands with a diagram of its own', async () => {
    held(withASieveAtTheTop())
    expect(await goInside(MILL)).toBe(true)
    await whenDiagramSteady()
    let checked = (_past: boolean): void => {}
    vi.mocked(routesPastTheBound).mockImplementationOnce(() => new Promise((answer) => (checked = answer)))
    const first = goInside(SIEVE)
    await vi.waitFor(() => expect(routesPastTheBound).toHaveBeenCalledTimes(2))
    const kept = goInside(SIEVE)
    expect(await goOut()).toBe(true)
    await whenDiagramSteady()
    checked(false)
    expect([await first, await kept]).toEqual([false, false])
    expect(openDiagram()).toBe(null)
    expect(routesPastTheBound).toHaveBeenCalledTimes(2)
    expect(openDiagramOf).toHaveBeenCalledTimes(1)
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
    await vi.waitFor(() => expect(routesPastTheBound).toHaveBeenCalledTimes(2))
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
