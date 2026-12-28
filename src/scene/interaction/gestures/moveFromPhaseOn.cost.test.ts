import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../../geometry/routing'
import { built } from '../../../geometry/testing/builtRoutes'
import { createNode } from '../../../model/defaults'
import { thereIn } from '../../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../../model/phasesFixture'
import { countingShapes } from '../../../model/testing/countingShapes'
import type { ArchDocument, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { withShapesOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { createMoveGesture } from './move'

/**
 * What a step of a drag costs while a later phase is shown, held by counts and not by the clock: how often the
 * shapes of the file are asked, which shapes are laid anew and how many routes are built. The scene is a
 * stand-in camera that looks straight down with one pixel per unit, as in gestures.test.ts.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))
vi.mock('../../../geometry/path', async (importOriginal) => (await import('../../../geometry/testing/builtRoutes')).pathThatCounts(importOriginal))

const NONE: Mods = { shift: false, alt: false, mod: false }
const at = (x: number, y: number): PointerSample => ({ clientX: x, clientY: y, mods: NONE })
const press = (x: number, y: number): PressInfo => ({ ...at(x, y), pointerId: 1, pointerType: 'mouse' })

const { pilot: PILOT } = FIXTURE_PHASES
const REVIEW = 'n_review'
const doc = () => useDoc.getState().doc

/** The drawing in three phases with so many more shapes of "Today" on its layer, away from the line. */
function crowd(more: number): ArchDocument {
  const drawing = phasesFixture()
  drawing.settings.snapToGrid = false
  for (let n = 0; n < more; n++) {
    const shape = createNode({ id: `n_more_${n}`, kind: 'box', layerId: drawing.groundLayerId, x: (n % 100) * 200, z: 2400 + Math.floor(n / 100) * 200 })
    drawing.nodes[shape.id] = shape
  }
  return drawing
}

/**
 * The second step of a drag of "Review" (alone, or with every shape selected) in a drawing with so many more
 * shapes, with that phase shown: how often the step asked a shape of the file, the document before it and
 * after it, and how many routes are built for the drawing that the stage then draws.
 */
function secondStep(more: number, phase: ID | null, all: boolean) {
  useDoc.getState().setDocument(crowd(more))
  useUI.setState({ activeLayerId: doc().groundLayerId, toasts: [] })
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(doc(), phase, null) })
  useDoc.getState().setPhaseForNew(phase)
  useUI.getState().select({ nodeIds: all ? Object.keys(doc().nodes) : [REVIEW] })
  const { x, z } = doc().nodes[REVIEW].position
  const g = createMoveGesture(press(x, z), REVIEW, null)
  g.move(at(x + 31, z + 47))
  let asks = 0
  const first = doc()
  useDoc.setState({ doc: { ...first, nodes: countingShapes(first.nodes, (shapes) => (asks += shapes)) } })
  // What the stage draws of the document before a step is worked out by the step before it: not this step's.
  const drawnBefore = withShapesOnStage(doc())
  getRoutes(drawnBefore)
  asks = 0
  g.move(at(x + 33, z + 49))
  const figures = { asks, routes: 0, shapes: Object.keys(first.nodes).length, before: first, after: doc(), drawnBefore, drawnAfter: withShapesOnStage(doc()) }
  built.routes = 0
  getRoutes(figures.drawnAfter)
  figures.routes = built.routes
  g.cancel()
  return figures
}

afterEach(() => {
  useUI.getState().holdPhase(null)
  useDoc.getState().setPhaseForNew(null)
})

/**
 * How often a step of a drag of one shape under "Pilot" asks each shape of the file: its walks of them all. One of
 * them is the hand of a drawing look (`handWins`), which holds each shape of the step against the shape it was.
 */
const WALKS_OF_ONE = 17
/** What that step asks beside those walks, however many shapes there are. */
const BESIDE_THE_WALKS_OF_ONE = 5
/** How often a step of a drag of every shape under "Pilot" asks each shape of the file: which shapes an earlier phase draws is asked too, for the one that comes in with "Pilot". */
const WALKS_OF_ALL = 21
/** What that step asks beside those walks. */
const BESIDE_THE_WALKS_OF_ALL = 2
/** The routes that are built afresh after such a step: those of the drawing in three phases as "Pilot" draws it. With no phase shown none is: they move along. */
const ROUTES_OF_ALL = 8

describe('what a step of a drag costs while a later phase is shown', () => {
  it('a drag of one shape among 500 lays no other shape anew: every other shape of the file and of the drawing as the stage draws it is the same object after the step', () => {
    const { before, after, drawnBefore, drawnAfter } = secondStep(500, PILOT, false)
    const others = Object.keys(after.nodes).filter((id) => id !== REVIEW)
    expect(others).toHaveLength(506)
    for (const id of others) {
      expect(after.nodes[id]).toBe(before.nodes[id])
      expect(drawnAfter.nodes[id]).toBe(drawnBefore.nodes[id])
    }
    expect(after.nodes[REVIEW]).not.toBe(before.nodes[REVIEW])
    expect(after.nodes[REVIEW].position).toEqual(before.nodes[REVIEW].position)
  })

  it('a drag of one shape asks each shape of the file the same few times at 500 and at 5,000 shapes, and nothing beyond those walks', () => {
    const [few, some, many] = [500, 1000, 5000].map((more) => secondStep(more, PILOT, false))
    expect((some.asks - few.asks) / (some.shapes - few.shapes)).toBe(WALKS_OF_ONE)
    expect((many.asks - some.asks) / (many.shapes - some.shapes)).toBe(WALKS_OF_ONE)
    expect(few.asks - few.shapes * WALKS_OF_ONE).toBe(BESIDE_THE_WALKS_OF_ONE)
    expect(many.asks - many.shapes * WALKS_OF_ONE).toBe(BESIDE_THE_WALKS_OF_ONE)
  })

  it('a drag of 500 shapes of the first phase lays each moved shape once: the asks grow with the shapes and not with their square, and each route of the drawing is built once more; with no phase shown none is', () => {
    const [few, some] = [500, 1000].map((more) => secondStep(more, PILOT, true))
    const laid = Object.keys(few.after.nodes).filter((id) => few.after.nodes[id] !== few.before.nodes[id])
    // Every shape that "Pilot" shows moved; the deploy pipeline comes in with "Scale" and is not on the stage.
    expect(laid).toHaveLength(few.shapes - 1)
    expect((some.asks - few.asks) / (some.shapes - few.shapes)).toBe(WALKS_OF_ALL)
    expect(few.asks - few.shapes * WALKS_OF_ALL).toBe(BESIDE_THE_WALKS_OF_ALL)
    expect(some.asks - some.shapes * WALKS_OF_ALL).toBe(BESIDE_THE_WALKS_OF_ALL)
    expect([few.routes, some.routes]).toEqual([ROUTES_OF_ALL, ROUTES_OF_ALL])
    expect(secondStep(500, null, true).routes).toBe(0)
  })
})
