import { describe, expect, it } from 'vitest'
import { checkContent } from './check'
import { chooseSides } from './reroute'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { agentPlatform } from '../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { aiSoftwareFactory } from '../samples/softwareFactory'
import { tiny } from '../samples/testing'
import { workflowFlat } from '../samples/workflow'
import { countCrossings } from './connectorCrossings'
import { candidateOf, givenUp, isHandMade, measureDrawing, planTidy, sameRoute, tidied, TIDY_ROUNDS, TIDY_WEIGHTS, writeRoute } from './connectorTidy'
import type { TidyPlan } from './connectorTidy'

/**
 * The five examples of the brief's table, and what this seat's pass reaches on each (23 November, measured
 * under the test runner, where the shapes have their artwork as in the app). `drawn`: crossings as drawn.
 * `all`: a selection of every connector, [through a shape, sharing a line, crossings]. `none`: nothing
 * selected, [through a shape, crossings]. `sides`: what giving up and then `chooseSides` leaves, [through a
 * shape, sharing a line].
 *
 * `none` of ticket-to-pull-request is of 5 December, as are the reference's figures further down: the robots of
 * Icon tiles stand level since (the head 12 units up in its box), a connector on a robot's north or south side
 * is that much longer or shorter, and the pass takes other sides where two pairs cost nearly the same.
 *
 * `all` of the reference is of 6 December: the speech bubbles of Icon tiles stand level since (the bubble 10
 * units down in its box), and in the opposite order the connector of Agent console leaves by its north side,
 * which is that much nearer: six crossings fewer, and a pair on one line that `chooseSides` would not leave.
 * The pass mends such a pair: here one of its two connectors takes other sides, for three crossings. With
 * nothing selected it mends the four pairs it used to leave and settles once more: `none` of the reference,
 * one crossing fewer than before.
 *
 * The reference's figures and `all` of ai-software-factory are of 18 December: a connector between two layers
 * goes round the shapes of both since, so a pair of sides whose line would cross a shape of the other layer is
 * one that the pass can take. As drawn nothing differs. With nothing selected the first settling leaves the
 * reference 16 pairs on one line and 63 crossings, the mend none and 70, and the settling after it 59: the way
 * with one crossing fewer led a connector round its own end, which the pass does not take. One more is for a
 * straight step that would be bent: 60.
 *
 * Two connectors of which one is taken for the other (./arrowsJoined.ts) are led apart at the end: with everything
 * selected that takes two crossings more in ticket-to-pull-request and in the reference and four in
 * ai-software-factory, and with nothing selected three more in the reference: 63.
 */
const EXAMPLES: Array<{ id: string; build: () => ArchDocument; drawn: number; all: [number, number, number]; none: [number, number]; sides: [number, number] }> = [
  { id: 'tiny', build: tiny, drawn: 0, all: [0, 0, 0], none: [0, 0], sides: [0, 0] },
  { id: 'ticket-to-pull-request', build: ticketToPullRequest, drawn: 5, all: [0, 0, 3], none: [0, 2], sides: [0, 0] },
  // A selection of everything: in the order of the ids 59 crossings, 1 pair on one line and 1 label on a shape; tried
  // once more in the opposite order, 56 crossings and 1 pair on one line; with that pair mended, 60 crossings and
  // nothing for the check (`chooseSides` leaves 137 crossings and no pair).
  { id: 'agent-platform-2027', build: agentPlatform, drawn: 82, all: [0, 0, 62], none: [0, 63], sides: [0, 0] },
  { id: 'dev-workflow', build: workflowFlat, drawn: 8, all: [0, 0, 3], none: [0, 2], sides: [0, 0] },
  { id: 'ai-software-factory', build: aiSoftwareFactory, drawn: 18, all: [0, 0, 11], none: [0, 11], sides: [0, 0] },
]

const kinds = (doc: ArchDocument): Record<string, number> => {
  const count: Record<string, number> = {}
  for (const finding of checkContent(doc, doc, null)) count[finding.kind] = (count[finding.kind] ?? 0) + 1
  return count
}
const ids = (doc: ArchDocument): ID[] => Object.keys(doc.edges)
/** A drawing with every connector given up, on objects of its own: `chooseSides` writes the sides it chooses. */
const givenUpWhole = (doc: ArchDocument): ArchDocument =>
  structuredClone({ ...doc, edges: Object.fromEntries(Object.values(doc.edges).map((edge) => [edge.id, givenUp(edge)])) })

describe.each(EXAMPLES)('the measure of the pass on $id', ({ build, drawn, all, none, sides }) => {
  it('measures a drawing as the check and the counter of crossings do', () => {
    const doc = build()
    const found = kinds(doc)
    const measure = measureDrawing(doc)
    expect([measure.through, measure.shared, measure.label]).toEqual([found.through ?? 0, found.shared ?? 0, found.label ?? 0])
    expect(measure.crossings).toBe(countCrossings(doc))
    expect(measure.crossings).toBe(drawn)
  })

  it('nothing selected: the press leaves no more connectors through a shape and no more crossings than as drawn (a promise of the press, not of each step); a second press changes nothing', () => {
    const doc = build()
    const before = structuredClone(doc)
    const plan = planTidy(doc, ids(doc), false)
    expect(doc, 'the document is read, never written').toEqual(before)
    expect(plan.after.through).toBeLessThanOrEqual(plan.before.through)
    expect(plan.after.crossings).toBeLessThanOrEqual(plan.before.crossings)
    // Nor more of the two other things the check counts: pairs on one line, labels on a shape.
    expect(plan.after.shared).toBeLessThanOrEqual(plan.before.shared)
    expect(plan.after.label).toBeLessThanOrEqual(plan.before.label)
    expect(plan.after.through).toBeLessThanOrEqual(none[0])
    expect(plan.after.crossings).toBeLessThanOrEqual(none[1])
    expect(plan.rounds).toBeLessThan(TIDY_ROUNDS)
    const after = tidied(doc, plan)
    // What the plan says is what the check and the counter find in the planned drawing.
    const found = kinds(after)
    expect([plan.after.through, plan.after.shared, plan.after.label, plan.after.crossings]).toEqual([found.through ?? 0, found.shared ?? 0, found.label ?? 0, countCrossings(after)])
    // A connector the press changed is as a selection's; one it left is the very connector it was.
    let kept = 0
    for (const edge of Object.values(doc.edges)) {
      const now = after.edges[edge.id]
      if (!plan.edges[edge.id]) {
        expect(now).toBe(edge)
        if (isHandMade(edge)) kept++
        continue
      }
      expect(now.waypoints).toBeUndefined()
      for (const end of [now.source, now.target]) expect(end.offset).toBeUndefined()
      // The place of a label along a line of a person's goes with that line.
      const { labelAlong, ...was } = edge
      expect({ ...now, source: null, target: null, waypoints: null }).toEqual({ ...was, ...(!isHandMade(edge) && labelAlong !== undefined && { labelAlong }), source: null, target: null, waypoints: null })
    }
    expect(plan.handMadeKept).toBe(kept)
    expect(plan.handMadeGone + plan.handMadeKept).toBe(Object.values(doc.edges).filter(isHandMade).length)
    expect(Object.keys(planTidy(after, ids(after), false).edges)).toEqual([])
    // The same press on the same drawing gives the same answer.
    expect(planTidy(build(), ids(doc), false).edges).toEqual(plan.edges)
  })

  it('a selection of everything: every route is given up, and it ends with fewer crossings than as drawn', () => {
    const doc = build()
    const plan = planTidy(doc, ids(doc), true)
    const after = tidied(doc, plan)
    for (const edge of Object.values(after.edges)) {
      expect(edge.waypoints).toBeUndefined()
      for (const end of [edge.source, edge.target]) expect(end.offset).toBeUndefined()
    }
    expect(plan.handMadeGone).toBe(Object.values(doc.edges).filter(isHandMade).length)
    expect(plan.handMadeKept).toBe(0)
    expect(plan.after.through).toBeLessThanOrEqual(sides[0])
    expect(plan.after.shared).toBeLessThanOrEqual(sides[1])
    expect(plan.after.through).toBeLessThanOrEqual(all[0])
    expect(plan.after.shared).toBeLessThanOrEqual(all[1])
    expect(plan.after.crossings).toBeLessThanOrEqual(all[2])
    if (drawn > 0) expect(plan.after.crossings).toBeLessThan(drawn)
    expect(plan.rounds).toBeLessThan(TIDY_ROUNDS)
    expect(Object.keys(planTidy(after, ids(after), true).edges)).toEqual([])
  })

  it.each([
    ['a selection of everything', true],
    ['nothing selected', false],
  ])('%s keeps no pair of connectors on one line that giving up and chooseSides would not leave', (_, whole) => {
    const doc = build()
    const chosen = givenUpWhole(doc)
    chooseSides(chosen, chosen)
    const plan = planTidy(doc, ids(doc), whole)
    expect(plan.after.shared).toBeLessThanOrEqual(measureDrawing(chosen).shared)
    // What the plan says of the pairs is what the check finds in the planned drawing.
    expect(kinds(tidied(doc, plan)).shared ?? 0).toBe(plan.after.shared)
  })
})

it('the reference, a selection of everything: the pair on one line that both tries leave is mended for four crossings, and two lead apart the connectors that are taken for one another', () => {
  const doc = agentPlatform()
  const plan = planTidy(doc, ids(doc), true)
  expect([plan.after.through, plan.after.shared, plan.after.label, plan.after.crossings]).toEqual([0, 0, 0, 62])
  const found = kinds(tidied(doc, plan))
  expect([found.through ?? 0, found.shared ?? 0, found.label ?? 0]).toEqual([0, 0, 0])
  // The same press on the same drawing gives the same answer.
  expect(planTidy(agentPlatform(), ids(doc), true).edges).toEqual(plan.edges)
})

it('the work of a press is counted in the pairs of sides it rates: mending a pair does not double what the two tries take', () => {
  const doc = agentPlatform()
  // The two tries rate 8,675 pairs of sides on the reference; each connector of a pair that is mended, 25 more.
  const tries = 8675
  expect(planTidy(doc, ids(doc), true).rated).toBeLessThanOrEqual(2 * tries)
  // With nothing selected the pass rated 5,450 before it mended; the mend and the settling after it take as much
  // again (10,800 in all), and what meets is led apart at the end and settled once more (15,200).
  expect(planTidy(doc, ids(doc), false).rated).toBeLessThanOrEqual(3 * 5450)
  // A connector is rated on 25 pairs of sides, and a drawing with nothing to tidy costs one asking of each.
  const small = tiny()
  expect(planTidy(small, ids(small), true).rated).toBe(25 * ids(small).length)
})

it('the reference counts its hand-made routes: 35 for a selection of everything', () => {
  const doc = agentPlatform()
  expect(Object.keys(doc.edges)).toHaveLength(56)
  const whole = planTidy(doc, ids(doc), true)
  expect(whole.handMadeGone).toBe(35)
  expect(Object.keys(whole.edges)).toHaveLength(56)
  const careful = planTidy(doc, ids(doc), false)
  expect(careful.handMadeGone + careful.handMadeKept).toBe(35)
  expect(careful.handMadeKept).toBeGreaterThan(0)
})

it('nothing selected, the connectors whose shapes stand closest are asked first: the reference is left with no pair on one line of its 50, no connector that loops over itself, and 63 crossings', () => {
  const doc = agentPlatform()
  expect(kinds(doc).shared).toBe(50)
  const careful = planTidy(doc, ids(doc), false)
  // The order of the ids leaves the same.
  expect([careful.after.through, careful.after.shared, careful.after.label, careful.after.round, careful.after.crossings]).toEqual([0, 0, 0, 0, 63])
  expect([Object.keys(careful.edges).length, careful.handMadeGone, careful.handMadeKept]).toEqual([49, 28, 7])
  const found = kinds(tidied(doc, careful))
  expect([found.through ?? 0, found.shared ?? 0, found.label ?? 0]).toEqual([0, 0, 0])
  // The order is of the shapes, which a tidy does not move: the plan is the same whatever order the ids come in.
  expect(planTidy(doc, ids(doc).reverse(), false).edges).toEqual(careful.edges)
  const ticket = ticketToPullRequest()
  expect(planTidy(ticket, ids(ticket), false).after.crossings).toBe(2)
})

it('nothing selected, the check finds nothing more than before: a route that would put a label on a shape is not taken', () => {
  // As drawn the check finds nothing about the connectors of this example; with crossings and cost alone as the
  // bar, one connector took a route that laid its label on a shape (11 crossings for 18 either way).
  const doc = aiSoftwareFactory()
  expect([kinds(doc).through ?? 0, kinds(doc).shared ?? 0, kinds(doc).label ?? 0]).toEqual([0, 0, 0])
  const plan = planTidy(doc, ids(doc), false)
  expect([plan.after.through, plan.after.shared, plan.after.label, plan.after.crossings]).toEqual([0, 0, 0, 11])
  const found = kinds(tidied(doc, plan))
  expect([found.through ?? 0, found.shared ?? 0, found.label ?? 0]).toEqual([0, 0, 0])
})

/** a and b in a row, c under the middle, d far to the right; nothing in anything's way. */
function fixture(): ArchDocument {
  const doc = createDocument('Fixture')
  const layer = doc.layers[0].id
  for (const [id, x, z] of [['a', 0, 0], ['b', 480, 0], ['c', 240, 320], ['d', 960, 0]] as const) doc.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', sourceSide: 'e', sourceOffset: 0.5, targetSide: 'w', waypoints: [{ x: 240, z: -160 }] })
  doc.edges.bd = createEdge({ id: 'bd', source: 'b', target: 'd', waypoints: [{ x: 720, z: 200 }] })
  doc.edges.ac = createEdge({ id: 'ac', source: 'a', target: 'c', routing: 'straight', sourceSide: 's', waypoints: [{ x: 60, z: 240 }] })
  doc.edges.cb = createEdge({ id: 'cb', source: 'c', target: 'b', routing: 'curved', waypoints: [{ x: 420, z: 240 }] })
  return doc
}

describe('the small rules of a tidy', () => {
  it('a hand-made route is a connector that has bend points', () => {
    const doc = fixture()
    expect(isHandMade(doc.edges.ab)).toBe(true)
    expect(isHandMade({ ...doc.edges.ab, waypoints: [] })).toBe(false)
    expect(isHandMade(createEdge({ source: 'a', target: 'b', sourceSide: 'n', sourceOffset: 0.3 }))).toBe(false)
  })

  it('giving up: bend points go, a side goes back to automatic and its place along the side goes with it', () => {
    const { ab } = fixture().edges
    const free = givenUp(ab)
    expect(free.waypoints).toBeUndefined()
    expect('waypoints' in free).toBe(false)
    expect(free.source).toEqual({ nodeId: 'a', side: 'auto' })
    expect('offset' in free.source).toBe(false)
    expect(free.target).toEqual({ nodeId: 'b', side: 'auto' })
    // The connector itself is not written, and nothing else of it changes.
    expect(ab.source).toEqual({ nodeId: 'a', side: 'e', offset: 0.5 })
    expect({ ...free, source: null, target: null }).toEqual({ ...ab, source: null, target: null, waypoints: undefined })
    // A stray place along an automatic end goes too; a connector with nothing to give up is itself.
    expect(givenUp({ ...ab, waypoints: undefined, source: { nodeId: 'a', side: 'auto', offset: 0.2 } }).source).toEqual({ nodeId: 'a', side: 'auto' })
    expect(givenUp(free)).toBe(free)
  })

  it('the place of its words goes with bend points, for which it was chosen, and stays where there are none', () => {
    const { ab } = fixture().edges
    const bent = { ...ab, labelAlong: 0.2 }
    expect('labelAlong' in givenUp(bent)).toBe(false)
    expect(givenUp({ ...bent, waypoints: undefined }).labelAlong).toBe(0.2)
    expect(givenUp({ ...bent, waypoints: [] }).labelAlong).toBe(0.2)
    const written = structuredClone(bent)
    writeRoute(written, givenUp(bent))
    expect('labelAlong' in written).toBe(false)
    const kept = structuredClone(bent)
    writeRoute(kept, bent)
    expect(kept).toEqual(bent)
  })

  it("an end's other fields stay, and an end on a top or bottom face stays as it is", () => {
    const { ab } = fixture().edges
    const doored = { ...ab, source: { ...ab.source, inside: 'door-1' }, target: { nodeId: 'b', side: 'up' as const } } as EdgeItem
    const free = givenUp(doored)
    expect(free.source).toEqual({ nodeId: 'a', side: 'auto', inside: 'door-1' })
    expect(free.target).toBe(doored.target)
    const down = givenUp({ ...ab, source: { nodeId: 'a', side: 'down' }, waypoints: undefined })
    expect(down.source).toEqual({ nodeId: 'a', side: 'down' })

    // The pass keeps them too: a face is never traded for a side, and the field of the doors' seats survives.
    const doc = fixture()
    doc.edges.ab = doored
    const after = tidied(doc, planTidy(doc, ['ab'], true))
    expect(after.edges.ab.target).toEqual({ nodeId: 'b', side: 'up' })
    expect((after.edges.ab.source as unknown as { inside: string }).inside).toBe('door-1')
    expect(after.edges.ab.source.offset).toBeUndefined()
  })

  it('a selection is given up whole, and a connector outside the set is untouched', () => {
    const doc = fixture()
    const before = structuredClone(doc)
    const plan = planTidy(doc, ['ab'], true)
    expect(Object.keys(plan.edges)).toEqual(['ab'])
    const after = tidied(doc, plan)
    expect(after.edges.ab.waypoints).toBeUndefined()
    expect(after.edges.ab.source.offset).toBeUndefined()
    for (const id of ['bd', 'ac', 'cb']) expect(after.edges[id]).toBe(doc.edges[id])
    expect(doc).toEqual(before)
    expect(plan.handMadeGone).toBe(1)
    // The kind of line, the look, the label and the role are never written.
    expect({ ...after.edges.ab, source: null, target: null, waypoints: null }).toEqual({ ...doc.edges.ab, source: null, target: null, waypoints: null })
    // A second run changes nothing.
    expect(planTidy(after, ['ab'], true).edges).toEqual({})
  })

  it('straight and curved connectors lose their bend points and are led round nothing', () => {
    const doc = fixture()
    const plan = planTidy(doc, ['ac', 'cb'], true)
    const after = tidied(doc, plan)
    expect(after.edges.ac).toEqual({ ...doc.edges.ac, source: { nodeId: 'a', side: 'auto' }, waypoints: undefined })
    expect('waypoints' in after.edges.ac).toBe(false)
    expect(after.edges.ac.routing).toBe('straight')
    expect(after.edges.cb.routing).toBe('curved')
    expect(after.edges.cb.waypoints).toBeUndefined()
    expect([after.edges.cb.source.side, after.edges.cb.target.side]).toEqual(['auto', 'auto'])
    expect(plan.freedOnly).toBe(2)
    expect(plan.handMadeGone).toBe(2)
  })

  it('with nothing selected a hand-made route stays where the app’s own way is worse', () => {
    // A shape stands between a and b; the bend point leads the straight connector round it.
    const doc = createDocument('Round')
    const layer = doc.layers[0].id
    for (const [id, x, z] of [['a', 0, 0], ['wall', 300, 0], ['b', 600, 0]] as const) doc.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', routing: 'straight', waypoints: [{ x: 300, z: -200 }] })
    expect(measureDrawing(doc).through).toBe(0)
    const careful = planTidy(doc, ['ab'], false)
    expect(careful.edges).toEqual({})
    expect(careful.handMadeKept).toBe(1)
    expect(careful.after).toEqual(careful.before)
    // A selection is given up whatever comes of it, and the plan says what came of it.
    const whole = planTidy(doc, ['ab'], true)
    expect(whole.edges.ab.waypoints).toBeUndefined()
    expect(whole.through).toBe(1)
    expect(whole.after.through).toBe(1)
  })

  it('with nothing selected a clean drawing keeps its hand-made routes, but for one that bends a straight step', () => {
    const doc = fixture()
    const plan = planTidy(doc, ids(doc), false)
    expect([plan.before.cost, plan.before.cramped]).toEqual([0, 0])
    expect(Object.keys(plan.edges).sort()).toEqual(['ab', 'bd'])
    expect([plan.handMadeGone, plan.handMadeKept]).toEqual([2, 2])
    expect(planTidy(tidied(doc, plan), ids(doc), false).edges).toEqual({})
  })

  it('with nothing selected and connectors that cross, a hand-made route goes where the app’s own is no worse: a tie goes to the app', () => {
    const doc = fixture()
    const layerId = doc.layers[0].id
    for (const [id, x, z] of [['n', 3000, 0], ['s', 3000, 600], ['w', 2700, 300], ['e', 3300, 300]] as const) doc.nodes[id] = createNode({ id, layerId, x, z, label: id })
    for (const [source, target] of [['n', 's'], ['w', 'e']]) doc.edges[source + target] = createEdge({ id: source + target, source, target, routing: 'straight' })
    const plan = planTidy(doc, ids(doc), false)
    expect(Object.keys(plan.edges).sort()).toEqual(['ab', 'ac', 'bd', 'cb'])
    expect(plan.handMadeGone).toBe(4)
    expect(plan.after.through).toBe(0)
    expect(plan.after.crossings).toBeLessThanOrEqual(plan.before.crossings)
  })

  it('rates a pair of sides as chooseSides does: with a crossing weighted 0 it chooses the same sides', () => {
    // The example given up: its automatic routes run through shapes and along each other, and chooseSides cures that.
    const free = givenUpWhole(ticketToPullRequest())
    const theirs = structuredClone(free)
    const changed = chooseSides(theirs, theirs)
    expect(changed.length).toBeGreaterThan(0)
    // The first connector it settles is rated against the routes of the drawing as it stands: so is ours.
    const first = changed[0]
    const ours = candidateOf(free, first, { ...TIDY_WEIGHTS, crossing: 0 }) as EdgeItem
    expect([ours.source.side, ours.target.side]).toEqual([theirs.edges[first].source.side, theirs.edges[first].target.side])
    expect(sameRoute(ours, theirs.edges[first])).toBe(true)
  })
})

describe('a drawing that holds a connector from a shape to itself', () => {
  const looped = (): ArchDocument => {
    const doc = tiny()
    doc.edges.loop = createEdge({ id: 'loop', source: 'n_a', target: 'n_a', sourceSide: 'e' })
    return doc
  }

  it.each([
    ['nothing selected', false],
    ['every connector pointed at', true],
  ] as const)('%s: the press settles before its last round, the loop is still a loop, and a second press changes nothing', (_way, whole) => {
    const doc = looped()
    const before = structuredClone(doc)
    const plan = planTidy(doc, ids(doc), whole)
    expect(doc, 'the document is read, never written').toEqual(before)
    expect(plan.rounds).toBeLessThan(TIDY_ROUNDS)
    const after = tidied(doc, plan)
    expect(after.edges.loop).toMatchObject({ source: { nodeId: 'n_a' }, target: { nodeId: 'n_a' } })
    const again = planTidy(after, ids(after), whole)
    expect(again.rounds).toBeLessThan(TIDY_ROUNDS)
    expect(again.edges).toEqual({})
  })
})

describe('a press passes a loop over', () => {
  const WAYS = [
    ['nothing selected', false],
    ['every connector pointed at', true],
  ] as const

  /**
   * A shape with three neighbours below and to its left, a connector to each laid by hand, and `loops` connectors
   * from the shape to itself. The router lays such a loop round the top right corner, clear of the other three.
   */
  const hub = (loops: number): ArchDocument => {
    const doc = createDocument('Hub')
    const layer = doc.layers[0].id
    for (const [id, x, z] of [['hub', 0, 0], ['south', 0, 320], ['west', -480, 0], ['corner', -480, 320]] as const) doc.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
    doc.edges.hc = createEdge({ id: 'hc', source: 'hub', target: 'corner', sourceSide: 's', targetSide: 's', waypoints: [{ x: -240, z: 420 }] })
    doc.edges.hs = createEdge({ id: 'hs', source: 'hub', target: 'south', sourceSide: 'w', targetSide: 'w' })
    doc.edges.wh = createEdge({ id: 'wh', source: 'west', target: 'hub', sourceSide: 's', sourceOffset: 0.2, waypoints: [{ x: -240, z: 120 }] })
    for (let i = 0; i < loops; i++) doc.edges[`loop${i}`] = createEdge({ id: `loop${i}`, source: 'hub', target: 'hub' })
    return doc
  }

  it.each(WAYS)('%s: with a thousand loops on one shape the plan is the plan of the drawing without them, for the same count of rated pairs', (_way, whole) => {
    const looped = hub(1000)
    const bare = hub(0)
    const plan = planTidy(looped, ids(looped), whole)
    expect(Object.keys(plan.edges).sort()).toEqual(['hc', 'hs', 'wh'])
    // The whole plan: what changes, what it counts, the drawing's measure before and after, and its work.
    expect(plan).toEqual(planTidy(bare, ids(bare), whole))
  })

  /** A plan in short: each connector it changes with its two sides and its count of bend points, then its numbers. */
  const told = (plan: TidyPlan) => ({
    laid: Object.values(plan.edges).map((edge) => `${edge.id} ${edge.source.side}>${edge.target.side} ${edge.waypoints?.length ?? 0}`),
    counts: [plan.handMadeGone, plan.handMadeKept, plan.freedOnly, plan.through],
    crossings: [plan.before.crossings, plan.after.crossings],
    rounds: plan.rounds,
    rated: plan.rated,
  })

  it.each([
    ['four connectors of three kinds, nothing selected', fixture, false, { laid: ['ab auto>auto 0', 'bd auto>auto 0'], counts: [2, 2, 0, 0], crossings: [0, 0], rounds: 2, rated: 100 }],
    ['four connectors of three kinds, all pointed at', fixture, true, { laid: ['ab auto>auto 0', 'ac auto>auto 0', 'bd auto>auto 0', 'cb auto>auto 0'], counts: [4, 0, 2, 0], crossings: [0, 0], rounds: 1, rated: 50 }],
    ['a shape and three neighbours, nothing selected', () => hub(0), false, { laid: ['hc auto>n 0', 'hs auto>auto 0', 'wh auto>auto 0'], counts: [2, 0, 0, 0], crossings: [3, 0], rounds: 2, rated: 150 }],
    ['a shape and three neighbours, all pointed at', () => hub(0), true, { laid: ['hc auto>auto 0', 'hs auto>auto 0', 'wh auto>auto 0'], counts: [2, 0, 0, 0], crossings: [3, 0], rounds: 1, rated: 75 }],
  ] as const)('a drawing with no loop is planned as ever: %s', (_drawing, build, whole, plan) => {
    const doc = build()
    expect(told(planTidy(doc, ids(doc), whole))).toEqual(plan)
  })

  const LOOPS: Array<[string, (loop: EdgeItem) => void]> = [
    ['pulled out of the bottom dot keeps its dot', (loop) => void (loop.source.side = 's')],
    ['with bend points keeps them', (loop) => void (loop.waypoints = [{ x: 200, z: -40 }, { x: 200, z: -200 }, { x: 40, z: -200 }])],
    ['that says "while" keeps its word', (loop) => void (loop.logic = 'while')],
  ]

  describe.each(WAYS)('%s', (_way, whole) => {
    it.each(LOOPS)('a loop %s', (_what, lay) => {
      const doc = hub(1)
      lay(doc.edges.loop0)
      const plan = planTidy(doc, ids(doc), whole)
      expect(Object.keys(plan.edges)).not.toContain('loop0')
      // Not a field of it is written: the connector of the tidied drawing is the one that stood.
      expect(tidied(doc, plan).edges.loop0).toBe(doc.edges.loop0)
    })
  })

  it('a selection of loops alone changes nothing and counts no hand-made route', () => {
    const doc = hub(2)
    doc.edges.loop1.waypoints = [{ x: 200, z: -40 }, { x: 200, z: -200 }]
    const plan = planTidy(doc, ['loop0', 'loop1'], true)
    expect(plan).toMatchObject({ edges: {}, handMadeGone: 0, handMadeKept: 0, freedOnly: 0, rated: 0 })
    expect(plan.after).toEqual(plan.before)
  })
})
