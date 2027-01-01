// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { searchSteps } from '../../geometry/path'
import { getRoutes } from '../../geometry/routing'
import { createNode } from '../../model/defaults'
import { diagramAsDocument } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { goInsideByClick } from '../../scene/clickGoesInside'
import { openDiagramOf, whenDiagramSteady } from '../../scene/diagramTransition'
import { addressesAreAskedBy, linksAreFollowedBy } from '../../scene/linkFollower'
import { aReaderLooks, handedToTheStage } from '../../scene/readersStage'
import { useSim } from '../../sim/simStore'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { goInsideByPress } from '../../ui/linked/goInside'
import { useUI } from '../../store/uiStore'
import { SENTENCES } from '../loader/viewerSentences.ts'
import { INSIDE_WORDS } from './insideWords'
import { drawingOfTwoLevels, ELSEWHERE, IN_THE_MILL, IN_THE_SIEVE, laidInside, MILL, ONE_CONNECTOR, rowsOfFifty, SACKS, SIEVE, someTurned } from './insideTestkit'
import { BUDGET, CONNECTORS_BOUND, costOf, SHAPES_BOUND } from './stillBound'
import { routesPastTheBound, SLICE_STEPS } from './stillRoutes'
import { couldGoInside, goInside, goOut, insideWouldShow, MARKS_BEAT, readerGoesInside, takeBack, useWayInside } from './wayInside'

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
  aReaderLooks()
  readerGoesInside()
  takeBack()
})
afterEach(() => {
  holdReadOnly(false)
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('the marks of the shapes that hold a diagram', () => {
  const size = (after: number): number => {
    vi.spyOn(performance, 'now').mockReturnValue(after)
    return handedToTheStage().markSwells?.() ?? NaN
  }

  it('beat for a while as the diagram plays and then stand still, and not at all for whoever asked for less motion', () => {
    useSim.setState({ playing: true })
    expect([size(0), size(600)]).toEqual([1, 1])
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia
    expect(size(600)).toBeGreaterThan(1.3)
    expect(size(MARKS_BEAT + 700)).toBe(1)
    useSim.setState({ playing: false })
    expect(size(600)).toBe(1)
    vi.restoreAllMocks()
  })
})

describe('the way of a reader into the diagram inside a shape', () => {
  /** The doors of the viewer that go inside, each as its file calls the press of a person, and a door that asks for a diagram to be made. */
  const DOORS: [string, (shape: string) => Promise<boolean>][] = [
    ['the mark in the corner of a shape', (shape) => new Promise((answer) => goInsideByClick(undefined, shape, () => void goInsideByPress(shape).then(answer)))],
    ['the small model over a shape', (shape) => goInsideByPress(shape, { create: false })],
    ['a door that asks for a diagram to be made', (shape) => goInsideByPress(shape, { create: true })],
  ]

  it.each(DOORS)('answers a press by %s: the place changes and the drawing does not', async (_door, pressed) => {
    const before = file()
    expect(await pressed(MILL)).toBe(true)
    expect(openDiagram()).toBe(IN_THE_MILL)
    await whenDiagramSteady()
    expect(vi.mocked(openDiagramOf).mock.calls).toEqual([[MILL, { create: false, fromStart: true }]])
    expect(file()).toBe(before)
  })

  it.each(DOORS)('holds a press by %s to the bound of the still stage and makes nothing: no diagram in a shape that holds none, no move into one that is too large, nobody asked about a link', async (_door, pressed) => {
    const before = file()
    expect(await Promise.all([SACKS, ELSEWHERE, 'n_nowhere'].map(pressed))).toEqual([false, false, false])
    expect([file(), openDiagram()]).toEqual([before, null])
    held(withTooMuchInTheMill())
    expect(await pressed(MILL)).toBe(false)
    expect(said()).toBe(SENTENCES['too long'])
    expect(openDiagramOf).not.toHaveBeenCalled()
    expect(asked).not.toHaveBeenCalled()
  })

  it('a press by a door is answered before the question of a rest: the rest that is over fails, and the press behind it goes in', async () => {
    const rest = insideWouldShow(useDoc.getState().doc, MILL, () => false)
    const press = DOORS[1][1](MILL)
    await expect(rest).rejects.toThrow('Nobody waits')
    expect(await press).toBe(true)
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

describe('the one question about the diagram inside a shape: whether the still stage would show it', () => {
  const now = () => useDoc.getState().doc
  /** A name of 1,650 letters, made of one letter. */
  const longName = String.fromCharCode(0x6d).repeat(1650)

  it.each([
    ['751 shapes', () => rowsOfFifty(SHAPES_BOUND + 1, 10)],
    ['1,001 connectors', () => rowsOfFifty(100, CONNECTORS_BOUND + 1)],
    ['a cost past the budget, within both counts', () => rowsOfFifty(SHAPES_BOUND - 50, CONNECTORS_BOUND - 100, () => ({ label: longName }))],
  ])('a diagram inside of %s is not shown: no route is asked, no search step is taken and the reader is told nothing', async (_what, inside) => {
    held(laidInside(drawingOfTwoLevels(), SACKS, IN_THE_SACKS, inside()))
    const laid = now().diagrams![IN_THE_SACKS]
    expect([Object.keys(laid.nodes).length > SHAPES_BOUND, Object.keys(laid.edges).length > CONNECTORS_BOUND, costOf(laid, 0) > BUDGET].filter(Boolean)).toHaveLength(1)
    const steps = searchSteps()
    expect(await insideWouldShow(now(), SACKS)).toBe('too large')
    expect(searchSteps() - steps).toBe(0)
    expect(routesPastTheBound).not.toHaveBeenCalled()
    expect(said()).toBeUndefined()
    expect(openDiagramOf).not.toHaveBeenCalled()
  })

  it('a diagram at the bound is shown, and its small model then finds the route of every connector made; a press after it takes no search step more', async () => {
    held(withRowsInTheSacks())
    expect(await insideWouldShow(now(), SACKS)).toBe('shown')
    expect(said()).toBeUndefined()
    const steps = searchSteps()
    getRoutes(diagramAsDocument(now(), IN_THE_SACKS) as ArchDocument)
    expect(searchSteps() - steps).toBe(0)
    expect(await goInside(SACKS)).toBe(true)
    expect(searchSteps() - steps).toBe(0)
  })

  it('a diagram whose routes were found past the bound is answered from what is known: no search step more, and nothing said', async () => {
    held(withRowsInTheSacks(someTurned))
    expect(await insideWouldShow(now(), SACKS)).toBe('too large')
    const steps = searchSteps()
    expect(await insideWouldShow(now(), SACKS)).toBe('too large')
    expect(searchSteps() - steps).toBe(0)
    expect(routesPastTheBound).toHaveBeenCalledTimes(1)
    expect(said()).toBeUndefined()
  })

  it('is answered one at a time: a question and a press on one shape do not ask its routes side by side', async () => {
    let checked = (_past: boolean): void => {}
    vi.mocked(routesPastTheBound).mockImplementationOnce(() => new Promise((answer) => (checked = answer)))
    const rest = insideWouldShow(now(), MILL)
    const press = goInside(MILL)
    await vi.waitFor(() => expect(routesPastTheBound).toHaveBeenCalledTimes(1))
    await new Promise((later) => setTimeout(later, 0))
    expect(routesPastTheBound).toHaveBeenCalledTimes(1)
    checked(false)
    expect([await rest, await press]).toEqual(['shown', true])
    expect(routesPastTheBound).toHaveBeenCalledTimes(2)
  })

  it('answers of a shape that holds no diagram, of one that links elsewhere, of a shape that is not there and of the diagram that the reader came through', async () => {
    expect(await Promise.all([SACKS, ELSEWHERE, 'n_nowhere', '__proto__', 'constructor'].map((shape) => insideWouldShow(now(), shape)))).toEqual(['none', 'none', 'none', 'none', 'none'])
    held(withTheMillInTheMesh())
    await goInside(MILL)
    await goInside(SIEVE)
    expect(await insideWouldShow(now(), 'n_mesh')).toBe('open')
    expect(said()).toBeUndefined()
  })

  it('a shape that names a diagram by a word that every object knows holds none', async () => {
    for (const word of ['__proto__', 'constructor']) {
      const doc = drawingOfTwoLevels()
      doc.nodes[SACKS].explodesTo = word
      held(doc)
      expect(await insideWouldShow(now(), SACKS)).toBe('none')
    }
  })

  it('is handed to the stage of a reader, which asks it before a small model is made: yes for a diagram that would be shown, no for one that would not', async () => {
    const asks = handedToTheStage().showsInside
    expect(await asks?.(now(), MILL, () => true)).toBe(true)
    held(withTooMuchInTheMill())
    expect(await asks?.(now(), MILL, () => true)).toBe(false)
    expect(said()).toBeUndefined()
  })

  /** The routes of the diagram inside "Sacks" as the stage finds them, connector by connector. */
  const routesInTheSacks = () => [...getRoutes(diagramAsDocument(now(), IN_THE_SACKS) as ArchDocument)].map(([connector, route]) => [connector, route.samples])

  it('stops where it next hands the thread back once nobody waits for it: it answers nothing and says nothing, and asked anew it takes the steps that were left and finds the routes of one piece', async () => {
    held(withRowsInTheSacks())
    const began = searchSteps()
    expect(await insideWouldShow(now(), SACKS)).toBe('shown')
    const inOnePiece = searchSteps() - began
    const routes = routesInTheSacks()
    // The same drawing made anew: the router has kept nothing about its shapes and connectors.
    held(withRowsInTheSacks())
    let asked = 0
    const anew = searchSteps()
    await expect(insideWouldShow(now(), SACKS, () => ++asked <= 3)).rejects.toThrow('Nobody waits')
    const stopped = searchSteps() - anew
    expect([stopped > 0, stopped < inOnePiece / 2], `${stopped} of ${inOnePiece} steps`).toEqual([true, true])
    expect(said()).toBeUndefined()
    expect(await insideWouldShow(now(), SACKS)).toBe('shown')
    expect(searchSteps() - anew).toBe(inOnePiece)
    expect(routesInTheSacks()).toEqual(routes)
  })

  it('works nothing out where nobody waits for it when its turn comes', async () => {
    held(withRowsInTheSacks())
    const steps = searchSteps()
    await expect(insideWouldShow(now(), SACKS, () => false)).rejects.toThrow('Nobody waits')
    expect([searchSteps() - steps, vi.mocked(routesPastTheBound).mock.calls.length]).toEqual([0, 0])
  })

  it('a press is answered whatever a rest says: the question of a rest that is over fails, and the press behind it goes in', async () => {
    const rest = insideWouldShow(now(), MILL, () => false)
    const press = goInside(MILL)
    await expect(rest).rejects.toThrow('Nobody waits')
    expect(await press).toBe(true)
    expect(said()).toBeUndefined()
  })

  it('the stage of a reader hands its word on: the question of a rest that is over fails for it', async () => {
    await expect(handedToTheStage().showsInside?.(now(), MILL, () => false)).rejects.toThrow('Nobody waits')
  })

  it('the stage is handed the way in, the leave of the frame and the boxes of what stands, stays and comes over it with the question', () => {
    expect(Object.keys(handedToTheStage()).sort()).toEqual(['comes', 'goesInside', 'markSwells', 'pointerLeaves', 'showsInside', 'stands', 'stays'])
  })
})

describe('the line of the questions: a press goes first, and of the rests the last alone waits', () => {
  const now = () => useDoc.getState().doc
  /** How many search steps a question takes at the most before it has handed the thread back once. */
  const ONE_SLICE = SLICE_STEPS + ONE_CONNECTOR

  /** The made-up drawing with that many more shapes at the top, each with the rows of fifty of the bound inside, and their ids. */
  function withFullBarns(count: number): { doc: ArchDocument; barns: string[] } {
    const doc = drawingOfTwoLevels()
    const barns = Array.from({ length: count }, (_, index) => `n_barn_${index}`)
    for (const barn of barns) {
      doc.nodes[barn] = createNode({ id: barn, layerId: doc.layers[0].id, label: barn })
      laidInside(doc, barn, `g_${barn}`, rowsOfFifty(SHAPES_BOUND, CONNECTORS_BOUND))
    }
    return { doc, barns }
  }

  /** The search steps that a question about that shape of a drawing made anew takes, asked alone. */
  async function stepsAlone(drawing: ArchDocument, shape: string): Promise<number> {
    held(drawing)
    const began = searchSteps()
    expect(await insideWouldShow(now(), shape)).toBe('shown')
    return searchSteps() - began
  }

  /** Whether each question was answered, and how. */
  const answersOf = async (questions: Promise<unknown>[]) => (await Promise.allSettled(questions)).map((question) => (question.status === 'fulfilled' ? question.value : 'no answer'))

  it('a press behind the rest that is worked on and the rest that waits goes in after the slice in hand; then the rest that waits is answered, and the one that left its turn is not', async () => {
    const alone = await stepsAlone(drawingOfTwoLevels(), MILL)
    const { doc, barns } = withFullBarns(2)
    held(doc)
    const began = searchSteps()
    const rests = answersOf(barns.map((barn) => insideWouldShow(now(), barn, () => true)))
    expect(await goInside(MILL)).toBe(true)
    const waited = searchSteps() - began
    expect(waited, `${waited} steps before the press was answered, ${alone} alone`).toBeLessThanOrEqual(alone + ONE_SLICE)
    expect(await rests).toEqual(['no answer', 'shown'])
  })

  it('a rest that left its turn to a press is asked anew after it: it is answered, and no step is taken twice', async () => {
    const alone = await stepsAlone(drawingOfTwoLevels(), MILL)
    const inOnePiece = await stepsAlone(withRowsInTheSacks(), SACKS)
    held(withRowsInTheSacks())
    const began = searchSteps()
    const rest = insideWouldShow(now(), SACKS, () => true)
    expect(await insideWouldShow(now(), MILL)).toBe('shown')
    expect(searchSteps() - began).toBeLessThanOrEqual(alone + ONE_SLICE)
    expect(await rest).toBe('shown')
    expect(searchSteps() - began).toBe(alone + inOnePiece)
  })

  it('a rest that waits gives way at once to the rest that comes after it', async () => {
    held(laidInside(drawingOfTwoLevels(), SACKS, IN_THE_SACKS, rowsOfFifty(2, 1)))
    let checked = (_past: boolean): void => {}
    vi.mocked(routesPastTheBound).mockImplementationOnce(() => new Promise((answer) => (checked = answer)))
    const worked = insideWouldShow(now(), MILL)
    const earlier = insideWouldShow(now(), MILL, () => true)
    const later = insideWouldShow(now(), SACKS, () => true)
    await expect(earlier).rejects.toThrow('Nobody waits')
    expect(routesPastTheBound).toHaveBeenCalledTimes(1)
    checked(false)
    expect(await answersOf([worked, later])).toEqual(['shown', 'shown'])
    expect(routesPastTheBound).toHaveBeenCalledTimes(2)
  })

  it('nine rests one after the other, the pointer still on the last: the work is that of the last and of the slice in hand', async () => {
    const { doc, barns } = withFullBarns(10)
    const inOnePiece = await stepsAlone(doc, barns[9])
    let under: string | null = null
    const restOn = (barn: string): Promise<unknown> => {
      under = barn
      return insideWouldShow(now(), barn, () => under === barn)
    }
    const began = searchSteps()
    const rests = barns.slice(0, 9).map(restOn)
    expect(await answersOf(rests)).toEqual([...Array.from({ length: 8 }, () => 'no answer'), 'shown'])
    const taken = searchSteps() - began
    expect(taken, `${taken} steps, ${inOnePiece} for one`).toBeLessThanOrEqual(inOnePiece + ONE_SLICE)
  })

  it('nine rests and a leave: the slice in hand is the last of the work', async () => {
    const { doc, barns } = withFullBarns(9)
    held(doc)
    let under: string | null = null
    const began = searchSteps()
    const rests = barns.map((barn) => {
      under = barn
      return insideWouldShow(now(), barn, () => under === barn)
    })
    under = null
    expect(await answersOf(rests)).toEqual(Array.from({ length: 9 }, () => 'no answer'))
    expect(searchSteps() - began).toBeLessThanOrEqual(ONE_SLICE)
  })
})

describe('whether a shape of the open diagram holds a diagram that a reader could go into', () => {
  const now = () => useDoc.getState().doc
  /** Words that every object answers to, whatever it holds. */
  const KNOWN_TO_ALL = ['__proto__', 'constructor', 'hasOwnProperty']
  /** The made-up drawing where "Sacks" names its diagram by `word`. */
  function withSacksNaming(word: string): ArchDocument {
    const doc = drawingOfTwoLevels()
    doc.nodes[SACKS].explodesTo = word
    return doc
  }

  it('says yes of a shape that holds a diagram, and no of one that holds none, of one that links elsewhere, of one that is not there, of a word that every object knows and of a diagram named by such a word', () => {
    const top = drawingOfTwoLevels()
    const asked = [MILL, SACKS, ELSEWHERE, 'n_granary', ...KNOWN_TO_ALL].map((shape) => couldGoInside(top, shape))
    const named = KNOWN_TO_ALL.map((word) => couldGoInside(withSacksNaming(word), SACKS))
    expect([asked, named]).toEqual([[true, false, false, false, false, false, false], [false, false, false]])
  })

  it('says no of the diagram that the reader came through', async () => {
    held(withTheMillInTheMesh())
    await goInside(MILL)
    const sieve = couldGoInside(now(), SIEVE)
    await goInside(SIEVE)
    expect([sieve, openDiagram(), couldGoInside(now(), 'n_mesh')]).toEqual([true, IN_THE_SIEVE, false])
  })

  it('asks no bound and no route: a diagram of more shapes than the still stage takes is a yes, with no search step', () => {
    const doc = withTooMuchInTheMill()
    const steps = searchSteps()
    expect([couldGoInside(doc, MILL), searchSteps() - steps, vi.mocked(routesPastTheBound).mock.calls.length]).toEqual([true, 0, 0])
  })
})
