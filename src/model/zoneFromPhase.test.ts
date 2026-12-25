import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import { comesAfter, comesAfterFirst, goneBy } from './goneByPhase'
import { changesFrom, sameInEveryPhase, takenBackFrom } from './laterSaid'
import { applyMoves, planMoves, zonePassengers } from './lineUp'
import { editFromPhase } from './phaseEdit'
import { shapeAsOf, withShapesAsOf } from './phases'
import { FIXTURE_PHASES } from './phasesFixture'
import { countingShapes } from './testing/countingShapes'
import { CRANE, CRATE, DRUM, PALLET, SKIP, YARD, YARD_AT, YARD_TODAY, yardCarriedBreaks, yardFixture } from './testing/zoneYard'
import type { ArchDocument, ID, Vec2 } from './types'
import { serializeDocument } from './validate'

/* A zone under a later phase: the yard of `yardFixture`, with what stands in it. */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const RIDERS_OF_TODAY = YARD_TODAY.filter((id) => id !== YARD)
const AT = YARD_AT
const yard = yardFixture

type Recipe = (draft: ArchDocument) => void

/** The edit as the store hands it: the recipe is made from the drawing as the phase draws it. */
function under(file: ArchDocument, phase: ID, recipe: (drawn: ArchDocument) => Recipe): ArchDocument {
  return editFromPhase(file, phase, (drawn) => produce(drawn, recipe(drawn))).doc
}

/** The move of those shapes by a distance as every door plans it: what stands in a zone rides, and what the phase in hand has gone stays. */
const movedBy =
  (ids: readonly ID[], by: Vec2, phase: ID) =>
  (drawn: ArchDocument): Recipe => {
    const to = Object.fromEntries(ids.map((id) => [id, { x: drawn.nodes[id].position.x + by.x, z: drawn.nodes[id].position.z + by.z }]))
    const moves = planMoves(drawn, to, undefined, goneBy(drawn, phase))
    return (draft) => applyMoves(draft, moves)
  }

/** A pull on the west handle of the frame of the yard: wider by so much, and its middle goes half of it west. */
const widened =
  (by: number) =>
  (): Recipe =>
  (draft) => {
    draft.nodes[YARD].size.width += by
    draft.nodes[YARD].position.x -= by / 2
  }

const places = (doc: ArchDocument, phase: ID | null, ids: readonly ID[]) => ids.map((id) => shapeAsOf(doc, doc.nodes[id], phase).position)
const DRAWN_TODAY = YARD_TODAY

describe('the shapes that a phase has gone', () => {
  it('are those that came in by it and are there no more; none with no phase, the first or a word that is no phase', () => {
    const doc = yard()
    expect([...goneBy(doc, SCALE)].sort()).toEqual(['n_manual_deploy', SKIP].sort())
    for (const phase of [null, TODAY, PILOT, 'nowhere']) expect(goneBy(doc, phase).size).toBe(0)
  })

  it('and those that come in after it are those that it does not draw yet; none with no phase, the first, the last or a word that is no phase', () => {
    const doc = yard()
    expect([...comesAfter(doc, PILOT)].sort()).toEqual(['n_deploy_pipeline', CRANE].sort())
    for (const phase of [null, TODAY, SCALE, 'nowhere']) expect(comesAfter(doc, phase).size).toBe(0)
  })

  it('and those that come in after the first phase are asked of the first phase alone; none with no phase, a later phase or a word that is no phase', () => {
    const doc = yard()
    expect([...comesAfterFirst(doc, TODAY)].sort()).toEqual(Object.values(doc.nodes).flatMap((shape) => (shape.phase === PILOT || shape.phase === SCALE ? [shape.id] : [])).sort())
    expect(comesAfterFirst(doc, TODAY).size).toBeGreaterThan(comesAfter(doc, PILOT).size)
    for (const phase of [null, PILOT, SCALE, 'nowhere']) expect(comesAfterFirst(doc, phase).size).toBe(0)
  })
})

describe('who rides in a zone that moves under a later phase', () => {
  const riders = (doc: ArchDocument, phase: ID): ID[] => zonePassengers(withShapesAsOf(doc, phase), [YARD], goneBy(doc, phase)).sort()

  it('one that is gone by the phase in hand stays, and one that comes in later goes along', () => {
    expect(riders(yard(), PILOT)).toEqual([CRANE, CRATE, DRUM, PALLET, SKIP].sort())
    expect(riders(yard(), SCALE)).toEqual([CRANE, CRATE, DRUM, PALLET].sort())
    for (const phase of [PILOT, SCALE]) expect(yardCarriedBreaks(yard(), under(yard(), phase, movedBy([YARD], { x: 40, z: -20 }, phase)), phase, { x: 40, z: -20 })).toEqual([])
    expect(under(yard(), SCALE, movedBy([YARD], { x: 40, z: 0 }, SCALE)).nodes[SKIP]).toEqual(yard().nodes[SKIP])
  })

  it('one that stands in the zone only as the phase draws it rides, and one that stands in it only in the file does not', () => {
    const doc = yard()
    doc.nodes[CRATE].later = [{ from: PILOT, position: { x: -900, z: 1100 } }]
    doc.nodes.n_cart = { ...createNode({ id: 'n_cart', kind: 'box', layerId: doc.nodes[YARD].layerId, x: 900, z: 1300 }), later: [{ from: PILOT, position: { x: 0, z: 1300 } }] }
    expect(riders(doc, PILOT)).toEqual([CRANE, DRUM, PALLET, SKIP, 'n_cart'].sort())
    expect(zonePassengers(doc, [YARD]).sort()).toEqual([CRANE, CRATE, DRUM, PALLET, SKIP].sort())
  })

  it('a zone in a zone brings its own, but for what the phase has gone', () => {
    const doc = yard()
    doc.nodes.n_bay = { ...createNode({ id: 'n_bay', kind: 'zone', layerId: doc.nodes[YARD].layerId, x: 300, z: 1200 }), size: { width: 200, depth: 400, height: 4 } }
    doc.nodes[CRANE].size = { width: 20, depth: 20, height: 20 }
    doc.nodes[SKIP].size = { width: 20, depth: 20, height: 20 }
    const moved = under(doc, SCALE, movedBy([YARD], { x: 0, z: 40 }, SCALE))
    expect(Object.keys(moved.nodes).filter((id) => moved.nodes[id] !== doc.nodes[id]).sort()).toEqual([YARD, 'n_bay', CRANE, CRATE, DRUM, PALLET].sort())
  })
})

describe('the law of an edit under a later phase, for a zone and what stands in it', () => {
  it('moved and then resized under "Pilot": "Today" draws all as it did, each entry says the place alone and that of the zone its size too', () => {
    const file = yard()
    const moved = under(file, PILOT, movedBy([YARD], { x: 120, z: -80 }, PILOT))
    const sized = under(moved, PILOT, widened(200))
    for (const doc of [moved, sized]) {
      expect(places(doc, TODAY, DRAWN_TODAY)).toEqual(places(file, TODAY, DRAWN_TODAY))
      for (const id of RIDERS_OF_TODAY) {
        const was = file.nodes[id].position
        expect(doc.nodes[id]).toEqual({ ...file.nodes[id], later: [{ from: PILOT, position: { x: was.x + 120, z: was.z - 80 } }] })
      }
    }
    expect(moved.nodes[YARD]).toEqual({ ...file.nodes[YARD], later: [{ from: PILOT, position: { x: AT.x + 120, z: AT.z - 80 } }] })
    expect(sized.nodes[YARD]).toEqual({ ...file.nodes[YARD], later: [{ from: PILOT, position: { x: AT.x + 20, z: AT.z - 80 }, size: { width: 1100 } }] })
    expect(shapeAsOf(sized, sized.nodes[YARD], SCALE)).toMatchObject({ position: { x: AT.x + 20, z: AT.z - 80 }, size: { width: 1100, depth: 500 } })
  })

  it('a rider that came in with the phase in hand or comes in later is written in its own place', () => {
    const file = yard()
    const moved = under(file, PILOT, movedBy([YARD], { x: 120, z: -80 }, PILOT))
    for (const id of [PALLET, CRANE]) {
      const was = file.nodes[id].position
      expect(moved.nodes[id]).toEqual({ ...file.nodes[id], position: { x: was.x + 120, z: was.z - 80 } })
    }
  })

  it('moved back and made as narrow again, the entries go and the file is the file before to the byte', () => {
    const file = yard()
    const there = under(under(file, PILOT, movedBy([YARD], { x: 120, z: -80 }, PILOT)), PILOT, widened(200))
    const back = under(under(there, PILOT, widened(-200)), PILOT, movedBy([YARD], { x: -120, z: 80 }, PILOT))
    expect(serializeDocument(back)).toBe(serializeDocument(file))
  })

  it('a zone that the edit makes another shape, and a shape that the edit makes a zone, are of every phase', () => {
    const file = yard()
    const boxed: Recipe = (draft) => {
      draft.nodes[YARD].kind = 'box'
      draft.nodes[CRATE].kind = 'zone'
    }
    const made = under(file, PILOT, () => boxed)
    expect(made).toEqual(produce(file, boxed))
  })

  it('a change of shape that memory holds on a zone is never laid', () => {
    const file = yard()
    const held = { from: PILOT, kind: 'cylinder', position: { x: 5, z: 7 } } as const
    file.nodes[YARD].later = [held]
    const drawn = shapeAsOf(file, file.nodes[YARD], PILOT)
    expect(drawn).toMatchObject({ kind: 'zone', position: { x: 5, z: 7 }, size: file.nodes[YARD].size })
    file.nodes[YARD].later = [{ from: PILOT, kind: 'cylinder' }]
    expect(shapeAsOf(file, file.nodes[YARD], PILOT)).toBe(file.nodes[YARD])
  })
})

describe('what a zone says of later phases, and taking it back', () => {
  const moved = (): ArchDocument => under(yard(), PILOT, movedBy([YARD], { x: 120, z: -80 }, PILOT))

  it('a zone that moved under "Pilot" answers that phase with its place', () => {
    const doc = moved()
    expect(changesFrom(doc, YARD).map(({ phase, differs }) => [phase.id, differs])).toEqual([[PILOT, { position: { x: AT.x + 120, z: AT.z - 80 } }]])
  })

  it('taken back, the zone is drawn from that phase on as the phase before draws it, and each rider keeps its own entry', () => {
    const doc = moved()
    const back = produce(doc, takenBackFrom([YARD], PILOT))
    expect(back.nodes[YARD]).toEqual(yard().nodes[YARD])
    for (const id of RIDERS_OF_TODAY) expect(back.nodes[id]).toBe(doc.nodes[id])
  })

  it('drawn the same in every phase, the zone stands in the file where that phase draws it and says nothing more', () => {
    const doc = moved()
    const same = produce(doc, sameInEveryPhase([YARD], PILOT))
    expect(same.nodes[YARD]).toEqual({ ...yard().nodes[YARD], position: { x: AT.x + 120, z: AT.z - 80 } })
  })
})

describe('what a step of a drag of a zone costs under a later phase', () => {
  /** How often a step asks each shape of the file whether it moves or not: its walks of them all, as for a drag of one shape. */
  const WALKS = 12

  /** The yard with so many shapes of "Today" in it and so many that stand outside it. */
  function crowd(riding: number, still: number): ArchDocument {
    const doc = yard()
    const layerId = doc.nodes[YARD].layerId
    for (let n = 0; n < riding; n++) doc.nodes[`n_in_${n}`] = createNode({ id: `n_in_${n}`, kind: 'box', layerId, x: -400 + (n % 40) * 20, z: 1000 + Math.floor(n / 40) * 30 })
    for (let n = 0; n < still; n++) doc.nodes[`n_out_${n}`] = createNode({ id: `n_out_${n}`, kind: 'box', layerId, x: n * 10, z: 4800 })
    return doc
  }

  /** Two steps of a drag of the yard under "Pilot", the riders read once as a drag reads them, with every ask of a shape of the file counted at the second. */
  function steps(riding: number, still: number) {
    const file = crowd(riding, still)
    const ids = [YARD, ...zonePassengers(withShapesAsOf(file, PILOT), [YARD], goneBy(file, PILOT))]
    const step =
      (by: number) =>
      (): Recipe =>
      (draft) => {
        for (const id of ids) draft.nodes[id].position.x = file.nodes[id].position.x + by
      }
    const first = under(file, PILOT, step(10))
    let asks = 0
    const second = under({ ...first, nodes: countingShapes(first.nodes, (shapes) => (asks += shapes)) }, PILOT, step(20))
    return { asks, second, moving: ids.length, shapes: Object.keys(file.nodes).length }
  }

  it('carries 400 shapes and writes each from "Pilot" on', () => {
    const { second, moving } = steps(400, 100)
    expect(moving).toBe(406)
    expect(Object.values(second.nodes).filter((shape) => shape.later?.[0].from === PILOT)).toHaveLength(404)
  })

  it('asks a shape that stands still nothing beyond the walks, and each moving shape the same few times', () => {
    const [few, more, most] = [steps(400, 500), steps(400, 1000), steps(400, 5000)]
    const aStill = (more.asks - few.asks) / (more.shapes - few.shapes)
    expect(aStill).toBe(WALKS)
    expect((most.asks - more.asks) / (most.shapes - more.shapes)).toBe(aStill)
    const [some, twice] = [steps(200, 500), steps(400, 500)]
    const aMoving = (twice.asks - some.asks) / (twice.moving - some.moving)
    expect(aMoving - WALKS).toBe(A_MOVING_SHAPE)
    expect((steps(100, 500).asks - some.asks) / (100 - 200)).toBe(aMoving)
  })
})

/** What a step asks of each shape that moves, beside the walks of them all. */
const A_MOVING_SHAPE = 0
