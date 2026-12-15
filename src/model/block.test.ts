import { describe, expect, it } from 'vitest'
import { readRoadmap } from '../api/roadmap'
import { checkScenario, readFactory, simulate } from '../factory/engine'
import { blockDocument } from '../patterns/block'
import { linkSpec, startDiagram } from '../samples/builder'
import { columns, handOff, on, PITCH, relation } from '../samples/factory/kit'
import { layerTint } from '../samples/palette'
import { applyInsert, isRefusal, landedBy, planInsert, waysOutOf } from './block'
import type { Block, InsertAt, InsertHints, InsertPlan } from './block'
import { LINE_COLORS } from './defaults'
import { resolveEdgeFactory } from './factory'
import { footprintBounds, rectsIntersect } from './geometry'
import { docAsOf, thereIn } from './phases'
import { FIXTURE_PHASES, phasesFixture } from './phasesFixture'
import type { ArchDocument, DiagramContent, EdgeItem, ID } from './types'
import { parseDocument, serializeDocument } from './validate'

/** The ticket line: five shapes west to east on one layer, the person who reviews on a layer named People, two ways back. */
function ticketLine(also?: ID): ArchDocument {
  const [c0, c1, c2, c3, c4, c5] = columns(6)
  const d = startDiagram('Ticket line')
  d.layer('line', { name: 'The line', color: layerTint('green'), ground: true })
  d.layer('people', { name: 'People', color: layerTint('orange') })
  d.shape('line', 'tickets', { concept: 'new-ticket', at: [c0, 0] })
  d.shape('line', 'agent', { concept: 'ephemeral-agent', label: 'Coding agent', at: [c1, 0] })
  d.shape('line', 'pull_request', { concept: 'pull-request', at: [c2, 0] })
  d.shape('line', 'ci', { concept: 'ci-pipeline', at: [c3, 0] })
  d.shape('people', 'reviewer', { concept: 'reviewer', at: [c4, -PITCH] })
  d.shape('line', 'main', { concept: 'source-control', label: 'Main branch', at: [c5, 0] })
  d.shape('line', 'board', { concept: 'conversation', label: 'Board', at: [c0, PITCH] })
  // A shape under an id of the caller's choosing: one that a block has too.
  if (also) d.shape('line', also.replace(/^n_/, ''), { concept: 'conversation', label: 'Taken', at: [c5, PITCH] })
  d.link('tickets', 'agent', handOff)
  d.link('agent', 'pull_request', handOff)
  d.link('pull_request', 'ci', handOff)
  d.link('ci', 'reviewer', on('passed'))
  d.link('reviewer', 'main', linkSpec(on('approved'), { from: 'e', to: 'n', via: [[c5, -PITCH]] }))
  d.link('ci', 'agent', on('failed', 'warn'))
  d.link('reviewer', 'agent', on('changed', 'warn'))
  d.link('tickets', 'board', relation)
  d.scenario('ticket', {
    name: 'A ticket is merged',
    about: 'One ticket from the board to the main branch.',
    starts: [{ at: 'tickets' }],
    steps: [
      { hop: 'tickets_to_agent', say: 'A ticket comes in.' },
      { hop: 'agent_to_pull_request', say: 'It becomes a pull request.' },
      { hop: 'pull_request_to_ci', say: 'CI checks it.' },
      { hop: 'ci_to_reviewer', say: 'A person reads it.' },
      { hop: 'reviewer_to_main', say: 'Merged.' },
    ],
  })
  return d.build()
}

function part(id: string): Block {
  const made = blockDocument(id)
  if ('refused' in made) throw new Error(made.refused)
  return { name: made.doc.name, doc: made.doc, ways: made.ways }
}

const between = (content: DiagramContent, from: ID, to: ID): EdgeItem[] => Object.values(content.edges).filter((edge) => edge.source.nodeId === from && edge.target.nodeId === to)
const on_ = (content: DiagramContent, edge: EdgeItem): string => resolveEdgeFactory(content, edge).on

/** How many steps of each story cannot happen: what the app and the operation hand the model. */
const cannotHappen: NonNullable<InsertHints['cannotHappen']> = (doc) => {
  const graph = readFactory(doc)
  return new Map((doc.factory?.scenarios ?? []).map((scenario) => [scenario.id, checkScenario(graph, scenario).filter((problem) => problem.code === 'stepCannotHappen').length]))
}

function inserted(doc: ArchDocument, block: Block, at: InsertAt, content: DiagramContent = doc, diagramId: ID | null = null): { doc: ArchDocument; plan: InsertPlan } {
  const plan = planInsert(doc, content, block, at, { cannotHappen })
  if (isRefusal(plan)) throw new Error(plan)
  const before = JSON.stringify(doc)
  expect(JSON.stringify(doc)).toBe(before)
  applyInsert(doc, content, diagramId, plan)
  return { doc, plan }
}

/** The shapes that lie on another shape, by name. */
function piled(content: DiagramContent): string[] {
  const shapes = Object.values(content.nodes)
  return shapes.filter((one) => shapes.some((other) => other !== one && rectsIntersect(footprintBounds(one), footprintBounds(other)))).map((node) => node.label)
}

const told = (doc: ArchDocument): string[] => (doc.factory?.scenarios[0].steps ?? []).map((step) => step.title ?? step.say)
const leadEnds = (doc: ArchDocument): string[] => simulate(readFactory(doc), (doc.factory?.scenarios ?? [])[0]).items.filter((item) => item.parent === null).slice(0, 1).map((item) => item.fate)

describe('the shape that holds a block', () => {
  it('comes at the text size that the drawing says for its shapes', () => {
    const line = ticketLine()
    line.settings.shapeFontSize = 20
    const plan = planInsert(line, line, part('release-gate'), { on: between(line, 'n_reviewer', 'n_main')[0].id })
    expect(isRefusal(plan) ? plan : plan.holder.style.fontSize).toBe(20)
  })
})

describe('a block on a hand-off: Release gate between Reviewer and Main branch', () => {
  const line = ticketLine()
  const cutId = between(line, 'n_reviewer', 'n_main')[0].id
  const layersBefore = line.layers.map((layer) => layer.name)
  const shapesBefore = Object.keys(line.nodes).length
  const { doc, plan } = inserted(line, part('release-gate'), { on: cutId })
  const gate = doc.nodes[landedBy(plan)[0]]

  it('lands its one shape in free room, on no shape, and leaves no holder and no diagram behind', () => {
    expect(landedBy(plan)).toHaveLength(1)
    expect(Object.keys(doc.nodes)).toHaveLength(shapesBefore + 1)
    expect(piled(doc)).toEqual([])
    expect(doc.nodes[plan.holder.id]).toBeUndefined()
    expect(doc.diagrams).toBeUndefined()
  })

  it('keeps the cut hand-off under its id, with all it is for a run, and ends it at the block', () => {
    const cut = doc.edges[cutId]
    expect(cut.source.nodeId).toBe('n_reviewer')
    expect(cut.target.nodeId).toBe(gate.id)
    expect(on_(doc, cut)).toBe('approved')
    expect(cut.label).toBe('approved')
  })

  it('drops the bend point that lay beyond the block: the corner above Main branch', () => {
    expect(doc.edges[cutId].waypoints).toBeUndefined()
  })

  it('lays one new hand-off from the block to Main branch, with no label', () => {
    const onward = between(doc, gate.id, 'n_main')
    expect(onward).toHaveLength(1)
    expect(resolveEdgeFactory(doc, onward[0]).role).toBe('flow')
    expect(onward[0].label).toBe('')
  })

  it('sends what the block sends back to the shape it was wired from, in the colour of a way back', () => {
    const back = between(doc, gate.id, 'n_reviewer')
    expect(back.map((edge) => on_(doc, edge))).toEqual(['rejected'])
    expect(back[0].style.color).toBe(LINE_COLORS.find((one) => one.id === 'orange')?.color)
    expect(plan.backs).toBe(1)
  })

  it('adds no layer: the gate, whose own layer the diagram has no name for, stands on the layer of the shape it is wired from', () => {
    expect(doc.layers.map((layer) => layer.name)).toEqual(layersBefore)
    expect(doc.layers.find((layer) => layer.id === gate.layerId)?.name).toBe('People')
  })

  it('tells the story through the block and on to Main branch, and every step can happen', () => {
    expect(told(doc).slice(-3)).toEqual(['Merged.', expect.any(String), 'Main branch'])
    expect(plan.told.map((one) => one.at)).toEqual([[5]])
    expect(cannotHappen(doc).get(doc.factory?.scenarios[0].id as ID)).toBe(0)
    expect(leadEnds(doc)).toEqual(['done'])
  })

  it('is a document the reader repairs nothing of', () => {
    expect(parseDocument(JSON.parse(serializeDocument(doc))).warnings).toEqual([])
  })

  it('stands clear of the first when the same block is inserted on the same hand-off again, every id used once', () => {
    const again = inserted(doc, part('release-gate'), { on: cutId })
    expect(piled(again.doc)).toEqual([])
    expect(landedBy(again.plan)[0]).not.toBe(gate.id)
    expect(again.doc.edges[cutId].target.nodeId).toBe(landedBy(again.plan)[0])
    expect(cannotHappen(again.doc).get(doc.factory?.scenarios[0].id as ID)).toBe(0)
  })
})

describe('a block after a shape that one hand-off leaves: Review after Pull request', () => {
  const review = part('review')
  const taken = Object.keys(review.doc.nodes)[0]
  const line = ticketLine(taken)
  const cutId = between(line, 'n_pull_request', 'n_ci')[0].id
  const { doc, plan } = inserted(line, review, { after: 'n_pull_request' })

  it('goes between the shape and the next: the hand-off is cut', () => {
    expect(plan.cut?.edge).toBe(cutId)
    expect(plan.from).toBe('n_pull_request')
    expect(plan.to).toBe('n_ci')
    expect(doc.edges[cutId].target.nodeId).toBe(plan.unwrap.entry)
    expect(piled(doc)).toEqual([])
  })

  it('gives a new id only to the shape whose id the diagram has', () => {
    const renamed = plan.unwrap.shapes.filter((one) => one.from !== one.id).map((one) => one.from)
    expect(renamed).toEqual([taken])
    expect(doc.nodes[taken].label).toBe('Taken')
  })

  it('starts each way out and each way back at its own shape of the block', () => {
    const after = new Map(plan.unwrap.shapes.map((one) => [one.from, one.id]))
    const outs = review.ways.outs.map((out) => `${after.get(out.from)} ${out.on ?? ''}`).sort()
    const backs = review.ways.backs.map((back) => `${after.get(back.from)} ${back.on}`).sort()
    expect(review.ways.outs.length + review.ways.backs.length).toBeGreaterThan(2)
    expect(Object.values(doc.edges).filter((edge) => edge.target.nodeId === 'n_ci' && [...after.values()].includes(edge.source.nodeId)).map((edge) => `${edge.source.nodeId} ${on_(doc, edge)}`).sort()).toEqual(outs)
    expect(Object.values(doc.edges).filter((edge) => edge.target.nodeId === 'n_pull_request' && [...after.values()].includes(edge.source.nodeId)).map((edge) => `${edge.source.nodeId} ${on_(doc, edge)}`).sort()).toEqual(backs)
  })

  it('keeps the shapes whose layer the diagram has a name for on that layer, and puts the rest on the layer of the shape it is wired from', () => {
    const layerOf = (id: ID): string | undefined => doc.layers.find((layer) => layer.id === doc.nodes[id].layerId)?.name
    const after = new Map(plan.unwrap.shapes.map((one) => [one.from, one.id]))
    expect(doc.layers.map((layer) => layer.name)).toEqual(ticketLine().layers.map((layer) => layer.name))
    expect(Object.values(review.doc.nodes).map((node) => `${review.doc.layers.find((layer) => layer.id === node.layerId)?.name} > ${layerOf(after.get(node.id) as ID)}`)).toEqual(['Agents > The line', 'Agents > The line', 'People > People'])
  })

  it('tells its steps after the hop along the cut hand-off, and the lead still reaches its old end', () => {
    expect(plan.told.map((one) => one.at)).toEqual([[3]])
    expect(plan.untold).toEqual([])
    expect(cannotHappen(doc).get(doc.factory?.scenarios[0].id as ID)).toBe(0)
    expect(leadEnds(doc)).toEqual(['done'])
    expect(parseDocument(JSON.parse(serializeDocument(doc))).warnings).toEqual([])
  })
})

describe('a block after a shape that nothing leaves: Deploy after Main branch', () => {
  const line = ticketLine()
  const main = { ...line.nodes.n_main }
  const { doc, plan } = inserted(line, part('deploy'), { after: 'n_main' })
  const wayIn = doc.nodes[plan.unwrap.entry]

  it('lands east of the shape, its way in on the shape’s row, one new hand-off from the shape', () => {
    expect(wayIn.position.z).toBe(main.position.z)
    expect(footprintBounds(wayIn).minX).toBeGreaterThan(footprintBounds(main).maxX)
    expect(between(doc, 'n_main', wayIn.id)).toHaveLength(1)
    expect(plan.cut).toBeUndefined()
    expect(piled(doc)).toEqual([])
  })

  it('goes on with the story after the step that ended there: the first step of the block travels the new hand-off', () => {
    const steps = doc.factory?.scenarios[0].steps ?? []
    expect(plan.told.map((one) => one.at)).toEqual([[5]])
    expect(steps[5].hops.map((hop) => hop.edge)).toEqual([between(doc, 'n_main', wayIn.id)[0].id])
    expect(cannotHappen(doc).get(doc.factory?.scenarios[0].id as ID)).toBe(0)
    expect(leadEnds(doc)).toEqual(['done'])
    expect(parseDocument(JSON.parse(serializeDocument(doc))).warnings).toEqual([])
  })
})

describe('a block after a shape that several hand-offs leave: CI pipeline', () => {
  it('is refused in a sentence that lists them, and nothing changes', () => {
    const line = ticketLine()
    expect(waysOutOf(line, 'n_ci')).toHaveLength(2)
    expect(planInsert(line, line, part('release-gate'), { after: 'n_ci' })).toBe(
      '2 hand-offs leave CI pipeline: to Reviewer (passed), to Coding agent (failed). Say which one the block goes on, or that it is a second way out.',
    )
  })

  it('lands on the one that is named, as on that connector', () => {
    const line = ticketLine()
    const passed = between(line, 'n_ci', 'n_reviewer')[0].id
    const { doc, plan } = inserted(line, part('release-gate'), { on: passed })
    expect(doc.edges[passed].target.nodeId).toBe(landedBy(plan)[0])
    expect(cannotHappen(doc).get(doc.factory?.scenarios[0].id as ID)).toBe(0)
  })

  it('as a second way out lays one new hand-off and nothing after, and tells no step where the story goes on elsewhere', () => {
    const line = ticketLine()
    const { doc, plan } = inserted(line, part('release-gate'), { after: 'n_ci', branch: true })
    const gate = landedBy(plan)[0]
    expect(plan.branch).toBe(true)
    expect(between(doc, 'n_ci', gate)).toHaveLength(1)
    expect(Object.values(doc.edges).filter((edge) => edge.source.nodeId === gate).map((edge) => edge.target.nodeId)).toEqual(['n_ci'])
    expect(plan.told).toEqual([])
    expect(plan.untold).toEqual([{ scenario: doc.factory?.scenarios[0].id, why: 'cannotHappen' }])
    expect(told(doc)).toEqual(told(ticketLine()))
  })
})

describe('a block with nothing selected', () => {
  const line = ticketLine()
  const { doc, plan } = inserted(line, part('release-gate'), { around: { x: 0, z: 0 } })

  it('lands in free room nearest the place, wired to nothing, its steps not told, what it sends back not laid', () => {
    const gate = landedBy(plan)[0]
    expect(piled(doc)).toEqual([])
    expect(Object.values(doc.edges).filter((edge) => edge.source.nodeId === gate || edge.target.nodeId === gate)).toEqual([])
    expect(plan.wires).toEqual([])
    expect(plan.from).toBeUndefined()
    expect(plan.backs).toBe(1)
    expect(plan.told).toEqual([])
    expect(told(doc)).toEqual(told(ticketLine()))
  })

  it('takes a block that only starts work, which nothing can lead into', () => {
    const tickets = part('tickets')
    expect(isRefusal(planInsert(ticketLine(), ticketLine(), tickets, {}))).toBe(false)
    const line2 = ticketLine()
    expect(planInsert(line2, line2, tickets, { after: 'n_main' })).toBe('“Tickets” only starts work: nothing can lead into it. Insert it with nothing selected.')
  })
})

describe('what is refused, in a sentence', () => {
  it('a locked shape among what is wired', () => {
    const line = ticketLine()
    line.nodes.n_main.locked = true
    expect(planInsert(line, line, part('release-gate'), { on: between(line, 'n_reviewer', 'n_main')[0].id })).toBe('Main branch is locked: unlock it to wire a block to it.')
  })

  it('a locked layer that would take a shape', () => {
    const line = ticketLine()
    const people = line.layers.find((layer) => layer.name === 'People')
    if (people) people.locked = true
    expect(planInsert(line, line, part('review'), { after: 'n_pull_request' })).toBe('People is locked: unlock it to insert onto it.')
  })

  it('a connector along which no work travels', () => {
    const line = ticketLine()
    expect(planInsert(line, line, part('release-gate'), { on: between(line, 'n_tickets', 'n_board')[0].id })).toBe('A block goes where work travels: that connector is no hand-off.')
  })

  it('a block that nothing leaves, between two shapes', () => {
    const line = ticketLine()
    expect(planInsert(line, line, part('deploy'), { after: 'n_pull_request' })).toBe('Nothing leaves “Deploy”, so it cannot go between Pull request and CI pipeline: put it after a shape that nothing leaves.')
  })
})

describe('inside a diagram that a shape opens', () => {
  it('lands there, and the story that is told in that diagram goes through it', () => {
    const line = ticketLine()
    const above = startDiagram('Above')
    above.layer('above', { name: 'Above', color: layerTint('green'), ground: true })
    above.shape('above', 'holder', { concept: 'ci-pipeline', label: 'The line', at: [0, 0] })
    const doc = above.build()
    doc.nodes.n_holder.explodesTo = 'g_line'
    doc.diagrams = { g_line: { id: 'g_line', name: 'The line', layers: line.layers, groundLayerId: line.groundLayerId, nodes: line.nodes, edges: line.edges, views: [] } }
    const scenario = structuredClone((line.factory?.scenarios ?? [])[0])
    for (const start of scenario.starts) start.at.diagram = 'g_line'
    for (const step of scenario.steps) for (const hop of step.hops) hop.diagram = 'g_line'
    doc.factory = { ...(line.factory as NonNullable<ArchDocument['factory']>), scenarios: [scenario] }
    const inner = doc.diagrams.g_line
    const cutId = between(inner, 'n_reviewer', 'n_main')[0].id
    const { plan } = inserted(doc, part('release-gate'), { on: cutId }, inner, 'g_line')
    const gate = landedBy(plan)[0]
    expect(inner.nodes[gate]).toBeDefined()
    expect(Object.keys(doc.diagrams)).toEqual(['g_line'])
    expect(inner.edges[cutId].target.nodeId).toBe(gate)
    const steps = doc.factory.scenarios[0].steps
    expect(steps).toHaveLength(7)
    expect([steps[5].at?.diagram, steps[6].hops[0].diagram]).toEqual(['g_line', 'g_line'])
    expect(parseDocument(JSON.parse(serializeDocument(doc))).warnings).toEqual([])
  })
})

describe('where the names under shapes count', () => {
  /** A name as wide as its shape, 40 deep, right under it. */
  const names: NonNullable<InsertHints['names']> = (node) => {
    const box = footprintBounds(node)
    return { minX: box.minX, maxX: box.maxX, minZ: box.maxZ, maxZ: box.maxZ + 40 }
  }

  it('lands on no name and lays its own name on no shape', () => {
    const line = ticketLine()
    const staying = Object.values(line.nodes).map((node) => ({ ...node }))
    const plan = planInsert(line, line, part('release-gate'), { on: between(line, 'n_reviewer', 'n_main')[0].id }, { names })
    if (isRefusal(plan)) throw new Error(plan)
    applyInsert(line, line, null, plan)
    const gate = line.nodes[landedBy(plan)[0]]
    const rooms = [footprintBounds(gate), names(gate) as ReturnType<typeof footprintBounds>]
    const inTheWay = staying.filter((node) => rooms.some((room) => rectsIntersect(room, footprintBounds(node)) || rectsIntersect(room, names(node) as ReturnType<typeof footprintBounds>)))
    expect(inTheWay.map((node) => node.label)).toEqual([])
  })

  /** Where the one shape of a planned block will stand. */
  const stands = (plan: { diagram: { nodes: Record<ID, Parameters<typeof footprintBounds>[0]> } }) => footprintBounds(Object.values(plan.diagram.nodes)[0])

  it('lands clear of what else the caller says is written on the layer it lands on', () => {
    const on = between(ticketLine(), 'n_reviewer', 'n_main')[0].id
    const bare = planInsert(ticketLine(), ticketLine(), part('release-gate'), { on }, {})
    if (isRefusal(bare)) throw new Error(bare)
    // A line of words right where the gate would stand, on the layer of the shape it is wired from.
    const free = stands(bare)
    const words = { minX: free.minX, maxX: free.maxX, minZ: free.minZ, maxZ: free.minZ + 20 }
    const line = ticketLine()
    const asked: ID[] = []
    const plan = planInsert(line, line, part('release-gate'), { on }, { written: (layerId) => (asked.push(layerId), [words]) })
    if (isRefusal(plan)) throw new Error(plan)
    expect(asked).toEqual([line.nodes.n_reviewer.layerId])
    expect(rectsIntersect(stands(plan), words)).toBe(false)
    expect(stands(plan)).not.toEqual(free)
  })

  it('keeps the room of the line the view writes under what lands', () => {
    const on = between(ticketLine(), 'n_reviewer', 'n_main')[0].id
    const bare = planInsert(ticketLine(), ticketLine(), part('release-gate'), { on }, {})
    if (isRefusal(bare)) throw new Error(bare)
    const place = stands(bare)
    /** Whether the gate lands with a shape in the 100 under it, on the ticket line with one shape more: 60 under where the gate lands, further than the air a landing keeps. */
    const landsOver = (hints: InsertHints): boolean => {
      const line = ticketLine()
      const main = line.nodes.n_main
      line.nodes.n_under = { ...structuredClone(main), id: 'n_under', label: 'Under', position: { x: (place.minX + place.maxX) / 2, z: place.maxZ + 60 + main.size.depth / 2 } }
      const plan = planInsert(line, line, part('release-gate'), { on }, hints)
      if (isRefusal(plan)) throw new Error(plan)
      const gate = stands(plan)
      return rectsIntersect({ ...gate, minZ: gate.maxZ, maxZ: gate.maxZ + 100 }, footprintBounds(line.nodes.n_under))
    }
    expect(landsOver({})).toBe(true)
    expect(landsOver({ lineUnder: (node) => ({ ...footprintBounds(node), minZ: footprintBounds(node).maxZ, maxZ: footprintBounds(node).maxZ + 100 }) })).toBe(false)
  })
})

describe('a block that comes in with a phase, on the example in three phases', () => {
  const { today, pilot } = FIXTURE_PHASES
  const before = phasesFixture()
  /** The example after Review came in on a hand-off, with a phase in hand or none. */
  const withReview = (edge: ID, phase?: ID): { doc: ArchDocument; plan: InsertPlan } => {
    const doc = phasesFixture()
    const plan = planInsert(doc, doc, part('review'), { on: edge }, { cannotHappen, ...(phase ? { phase } : {}) })
    if (isRefusal(plan)) throw new Error(plan)
    applyInsert(doc, doc, null, plan)
    return { doc, plan }
  }
  const leaving = (doc: ArchDocument, shape: ID): EdgeItem[] => Object.values(doc.edges).filter((edge) => edge.source.nodeId === shape)
  const rowOf = (doc: ArchDocument, phase: ID) => readRoadmap(doc).rows.find((row) => row.phase.id === phase)

  describe('on a hand-off that an earlier phase has too: Ticket to Build, with Pilot in hand', () => {
    const { doc, plan } = withReview('e_ticket_build', pilot)
    const twin = leaving(doc, 'n_ticket').filter((edge) => edge.id !== 'e_ticket_build')

    it('keeps the hand-off with both its ends, gone from the phase in hand', () => {
      expect(doc.edges.e_ticket_build).toEqual({ ...before.edges.e_ticket_build, until: pilot })
      expect(plan.cut).toBeUndefined()
    })

    it('lays a hand-off like it from its source to the block’s way in, which comes in with the phase in hand', () => {
      const { label, style, factory } = before.edges.e_ticket_build
      expect(twin).toHaveLength(1)
      expect(twin[0]).toMatchObject({ phase: pilot, label, style, ...(factory ? { factory } : {}) })
      expect(twin[0].until).toBeUndefined()
      expect(landedBy(plan)).toContain(twin[0].target.nodeId)
    })

    it('leaves the earlier phase as it was: what is there, its row of the roadmap, the steps that cannot happen', () => {
      expect(thereIn(doc, today, null)).toEqual(thereIn(before, today, null))
      expect(rowOf(doc, today)).toEqual(rowOf(before, today))
      expect(cannotHappen(docAsOf(doc, today))).toEqual(cannotHappen(docAsOf(before, today)))
    })

    it('brings the block’s shapes and every new connector in with the phase in hand', () => {
      expect(landedBy(plan).map((id) => doc.nodes[id].phase)).toEqual(landedBy(plan).map(() => pilot))
      const fresh = Object.values(doc.edges).filter((edge) => !before.edges[edge.id])
      expect(fresh.map((edge) => edge.phase)).toEqual(fresh.map(() => pilot))
    })

    it('tells the stories of the phase in hand and of the later ones, which travel the new hand-off from now on; the earlier phase’s story is told as it was', () => {
      expect(plan.told.map((one) => one.scenario)).toEqual(['s_ticket_pilot', 's_ticket_scale'])
      expect(plan.untold).toEqual([])
      expect(plan.kept?.stories).toEqual(['s_ticket'])
      expect(doc.factory?.scenarios[0]).toEqual(before.factory?.scenarios[0])
      // As the phases' bar reads it: the story named by a phase can be told on the drawing as of that phase.
      const errorsOf = (phase: ID, story: number): unknown[] => checkScenario(readFactory(docAsOf(doc, phase)), (doc.factory?.scenarios ?? [])[story]).filter((problem) => problem.level === 'error')
      expect([errorsOf(today, 0), errorsOf(pilot, 1), errorsOf(FIXTURE_PHASES.scale, 2)]).toEqual([[], [], []])
      const asOfPilot = docAsOf(doc, pilot)
      expect(cannotHappen(asOfPilot)).toEqual(cannotHappen(docAsOf(before, pilot)))
      const story = asOfPilot.factory?.scenarios.find((one) => one.id === 's_ticket_pilot')
      expect(story?.steps.find((step) => step.hops.some((hop) => hop.edge === twin[0].id))).toBeDefined()
      expect(simulate(readFactory(asOfPilot), story as NonNullable<typeof story>).items.filter((item) => item.parent === null).slice(0, 1).map((item) => item.fate)).toEqual(['done'])
    })
  })

  describe('on a hand-off that itself comes in with the phase in hand: Reviewer agent to Review, with Pilot in hand', () => {
    const { doc, plan } = withReview('e_reviewer_agent_review', pilot)

    it('cuts it as ever: it keeps its id and its phase, ends at the block, and no second hand-off leaves its source', () => {
      const cut = doc.edges.e_reviewer_agent_review
      expect(landedBy(plan)).toContain(cut.target.nodeId)
      expect({ phase: cut.phase, until: cut.until }).toEqual({ phase: pilot, until: undefined })
      expect(leaving(doc, 'n_reviewer_agent')).toHaveLength(leaving(before, 'n_reviewer_agent').length)
      expect(thereIn(doc, today, null)).toEqual(thereIn(before, today, null))
    })
  })

  describe('with no phase in hand: Ticket to Build', () => {
    const { doc, plan } = withReview('e_ticket_build')

    it('cuts it as ever: it keeps its id, ends at the block and says nothing of a phase', () => {
      const cut = doc.edges.e_ticket_build
      expect(landedBy(plan)).toContain(cut.target.nodeId)
      expect({ phase: cut.phase, until: cut.until }).toEqual({ phase: undefined, until: undefined })
      expect(leaving(doc, 'n_ticket')).toHaveLength(1)
    })
  })
})

describe('a block in which a shape says where it stands from a later phase on', () => {
  it('lands with that place carried as far as the shape is carried', () => {
    const line = ticketLine()
    line.phases = [
      { id: 'p_now', name: 'Now' },
      { id: 'p_next', name: 'Next' },
    ]
    const block = part('deploy')
    const says = Object.values(block.doc.nodes).find((shape) => shape.kind !== 'zone')!
    says.later = [{ from: 'p_next', position: { x: says.position.x + 7, z: says.position.z + 900 } }]
    const { doc, plan } = inserted(line, block, { after: 'n_main' })
    const landed = doc.nodes[plan.unwrap.shapes.find((one) => one.from === says.id)!.id]
    expect(landed.later).toEqual([{ from: 'p_next', position: { x: landed.position.x + 7, z: landed.position.z + 900 } }])
  })
})
