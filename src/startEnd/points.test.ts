import { describe, expect, it } from 'vitest'
import { drawingLines, endsOf, readingOrder, scopeOf, startsOf } from '../factory/advice'
import { shapeNamed } from '../factory/advice/testkit'
import { readFactory } from '../factory/engine'
import type { FactoryGraph } from '../factory/engine'
import { factoryDoc } from '../factory/engine/testkit'
import { createDocument } from '../model/defaults'
import { resolveNodeFactory } from '../model/factory'
import { parseDocument, serializeDocument } from '../model/validate'
import type { ArchDocument, ID } from '../model/types'
import { loadSample } from '../samples'
import { wrapped } from '../ui/wrap/fixtures'
import { pointsNow } from './now'
import { pointsOf, takesPoint } from './points'
import type { PointsOfShape, Which, Why } from './points'
import { entered, line, link, shape, standIn } from './testing'

/**
 * Which shapes are a start point or an end point: by a person's word, and without
 * being told where the app's own reading of the drawing says so: the reading Build's sentence is made of.
 */

const sample = (id: string): ArchDocument => loadSample(id) as ArchDocument
const names = (doc: ArchDocument, points: ReadonlyMap<ID, PointsOfShape>, which: Which, why?: Why): string[] =>
  [...points].filter(([, of]) => (why ? of[which] === why : of[which] !== null)).map(([id]) => doc.nodes[id].label.replace(/\s+/g, ' '))
const read = (doc: ArchDocument, which: Which): string[] => names(doc, pointsOf(doc, readFactory(doc)), which)
/**
 * The names Build's own sentence of where work starts and ends holds, in its order. The sentence is the app's: it
 * is read, never written here, and a list of names is held against it with every joint of a list ("," and "and",
 * which a name may hold too) read as one sign on both sides.
 */
const SENTENCE = /^Work starts at (.+?),? and ends at (.+)\.$/
const joints = (list: string): string => list.replace(/,? and |, /g, ' | ')
function sentenceNames(doc: ArchDocument, graph: FactoryGraph): { starts: string; ends: string } {
  const [, starts, ends] = drawingLines(doc, graph).flatMap((line) => SENTENCE.exec(line) ?? [])
  return { starts: joints(starts), ends: joints(ends) }
}
/** The shapes of the engine's finding "Starts nothing" in the main diagram, by name. */
const startNothing = (doc: ArchDocument, graph: FactoryGraph): string[] =>
  graph.problems.flatMap((problem) => (problem.code === 'sourceGoesNowhere' && 'node' in problem.at && !problem.at.diagram ? [doc.nodes[problem.at.node].label] : []))

describe('without being told: the shapes the app’s own sentence names, and a trigger that hands nothing on yet', () => {
  const EXAMPLES: Array<[id: string, starts: string[], ends: string[], handsNothingOn: string[]]> = [
    ['agent-platform-2027', ['Partner', 'Month-end', 'Mail stream', 'Monitor'], ['Reviewer', 'File and notify', 'Swarm', 'Mail agent'], []],
    ['ai-software-factory', ['Chat message', 'Webhook', 'Schedule'], ['Developer', 'Production'], ['Product']],
    ['ticket-to-pull-request', ['New ticket'], ['Main branch'], []],
  ]

  it.each(EXAMPLES)('%s: the starts are the names of Build’s sentence and the shapes of “Starts nothing”; the ends are the sentence’s', (id, starts, ends, handsNothingOn) => {
    const doc = sample(id)
    const graph = readFactory(doc)
    expect(startNothing(doc, graph)).toEqual(handsNothingOn)
    const points = pointsOf(doc, graph)
    expect(names(doc, points, 'start').sort()).toEqual([...starts, ...handsNothingOn].sort())
    expect(names(doc, points, 'end')).toEqual(ends)
    const named = names(doc, points, 'start').filter((name) => !handsNothingOn.includes(name))
    expect(sentenceNames(doc, graph)).toEqual({ starts: joints(named.join(', ')), ends: joints(names(doc, points, 'end').join(', ')) })
    expect(named).toEqual(starts)
    expect([...points.values()].every((of) => of.start !== 'said' && of.end !== 'said')).toBe(true)
  })

  it('no example holds a field: every flag there is by the reading', () => {
    for (const [id] of EXAMPLES) {
      const doc = sample(id)
      const every = [doc, ...Object.values(doc.diagrams ?? {})].flatMap((diagram) => Object.values(diagram.nodes))
      expect(every.filter((node) => node.startPoint !== undefined || node.endPoint !== undefined)).toEqual([])
    }
  })

  it('the keys stand in reading order, the order Build’s sentence names them in', () => {
    const doc = sample('agent-platform-2027')
    const graph = readFactory(doc)
    const points = pointsOf(doc, graph)
    const order = readingOrder(doc, [...graph.stations.values()].filter((station) => station.parent === null)).map((station) => station.nodeId)
    expect([...points.keys()]).toEqual(order.filter((id) => points.has(id)))
    expect(names(doc, points, 'start')).toEqual(['Partner', 'Month-end', 'Mail stream', 'Monitor'])
  })

  it('a lone Schedule is a start as soon as it stands, with nothing connected and nothing saved', () => {
    const doc = createDocument('New')
    shape(doc, 'schedule', 'schedule', 'Schedule', 0)
    expect(pointsOf(doc, readFactory(doc)).get('schedule')).toEqual({ start: 'read', end: null })
    expect('startPoint' in doc.nodes.schedule).toBe(false)
  })

  it('a trigger that hands work on is a start, and the last shape of the line an end', () => {
    const doc = line()
    expect(read(doc, 'start')).toEqual(['Schedule'])
    expect(read(doc, 'end')).toEqual(['Publish'])
  })

  it('a trigger that a hand-off arrives at is no start: the reading calls it work', () => {
    const doc = line()
    shape(doc, 'webhook', 'webhook', 'Webhook', -300)
    link(doc, 'e0', 'webhook', 'schedule')
    expect(read(doc, 'start')).toEqual(['Webhook'])
  })

  it('nothing is a start or an end while Build says “Nothing starts work yet.”', () => {
    const doc = standIn()
    expect(drawingLines(doc, readFactory(doc))).toContain('Nothing starts work yet.')
    expect(pointsOf(doc, readFactory(doc)).size).toBe(0)
  })
})

describe('the first case a person meets: an AI agent and a Reviewer', () => {
  it('the connector from an agent to a person who reviews is read as a call, so the sentence names the start and no end', () => {
    const doc = createDocument('First drawing')
    shape(doc, 'agent', 'agent', 'Agent', 0)
    shape(doc, 'reviewer', 'reviewer', 'Reviewer', 300)
    link(doc, 'e1', 'agent', 'reviewer')
    doc.nodes.agent.startPoint = true
    const graph = readFactory(doc)
    expect(drawingLines(doc, graph)).toContain('Work starts at Agent.')
    expect(pointsOf(doc, graph)).toEqual(new Map([['agent', { start: 'said', end: null }]]))
  })
})

describe('a person’s word wins both ways', () => {
  it('true makes a start of a shape the drawing does not read as one, and says why', () => {
    const doc = line()
    doc.nodes.agent.startPoint = true
    doc.nodes.agent.endPoint = true
    expect(pointsOf(doc, readFactory(doc)).get('agent')).toEqual({ start: 'said', end: 'said' })
  })

  it('false takes a start and an end off shapes the drawing reads as one', () => {
    const doc = line()
    doc.nodes.schedule.startPoint = false
    doc.nodes.publish.endPoint = false
    expect(pointsOf(doc, readFactory(doc)).size).toBe(0)
  })

  it('true on a shape the drawing reads as one is the person’s word, and stays when the drawing is rewired', () => {
    const doc = line()
    doc.nodes.publish.endPoint = true
    expect(pointsOf(doc, readFactory(doc)).get('publish')).toEqual({ start: null, end: 'said' })
    shape(doc, 'store', 'database', 'Store', 900)
    link(doc, 'e3', 'publish', 'store')
    expect(read(doc, 'end')).toEqual(['Publish', 'Store'])
  })

  it('a start point set on the shape that stands in says it is meant: the sentence names it and the last shape is an end', () => {
    const doc = standIn()
    doc.nodes.agent.startPoint = true
    const graph = readFactory(doc)
    expect(drawingLines(doc, graph)).toContain('Work starts at Agent and ends at Publish.')
    expect(pointsOf(doc, graph)).toEqual(
      new Map([
        ['agent', { start: 'said', end: null }],
        ['publish', { start: null, end: 'read' }],
      ]),
    )
  })

  it('a text and a note are never one, whatever they store', () => {
    const doc = line()
    for (const kind of ['text', 'note'] as const) {
      shape(doc, kind, null, kind, 0, 400)
      Object.assign(doc.nodes[kind], { kind, startPoint: true, endPoint: true })
      expect(takesPoint(doc.nodes[kind])).toBe(false)
    }
    const points = pointsOf(doc, readFactory(doc))
    expect(points.has('text') || points.has('note')).toBe(false)
    expect(pointsOf(doc, null, false).size).toBe(0)
  })

  it('a zone, a picture and a locked shape can be one: it is a sign', () => {
    const doc = line()
    shape(doc, 'zone', null, 'Zone', 0, 400)
    Object.assign(doc.nodes.zone, { kind: 'zone', locked: true, endPoint: true })
    expect(pointsOf(doc, readFactory(doc)).get('zone')).toEqual({ start: null, end: 'said' })
  })
})

describe('with `byReading` false (Basic), only what a person set counts', () => {
  it('a drawing with no field has no point; a field that is true is one; a field that is false changes nothing', () => {
    const doc = line()
    expect(pointsOf(doc, readFactory(doc), false).size).toBe(0)
    expect(pointsOf(doc, null, false).size).toBe(0)
    doc.nodes.agent.startPoint = true
    doc.nodes.schedule.startPoint = false
    expect(pointsOf(doc, null, false)).toEqual(new Map([['agent', { start: 'said', end: null }]]))
  })
})

describe('inside a shape', () => {
  const factory = (): ArchDocument => sample('ai-software-factory')
  const inside = (doc: ArchDocument, holder: string): ArchDocument => entered(doc, shapeNamed(doc, holder).id)

  it('inside “CI pipeline” the start is the way in the sentence names, and the ends are the reading’s there', () => {
    const doc = inside(factory(), 'CI pipeline')
    const graph = readFactory(doc)
    expect(drawingLines(doc, graph)).toContain('Work from outside comes in at PR event.')
    const points = pointsOf(doc, graph)
    expect(names(doc, points, 'start')).toEqual(['PR event'])
    expect(names(doc, points, 'end').sort()).toEqual(['Failed build', 'Ready for review'])
    const scope = scopeOf(doc)
    expect(new Set(names(doc, points, 'start'))).toEqual(new Set(startsOf(graph, scope).map((station) => station.label)))
    expect(new Set(names(doc, points, 'end'))).toEqual(new Set(endsOf(graph, scope).map((station) => station.label)))
  })

  it('inside an agent ONE way in is a start; the second trigger there is none', () => {
    const outer = factory()
    const holder = Object.values(outer.nodes).find((node) => node.explodesTo && node.concept?.includes('agent'))
    const doc = entered(outer, (holder as { id: ID }).id)
    const points = pointsOf(doc, readFactory(doc))
    expect(names(doc, points, 'start')).toEqual(['Trigger'])
    expect(names(doc, points, 'end')).toEqual(['Artifact'])
    expect(Object.values(doc.nodes).some((node) => node.label === 'Chat message')).toBe(true)
  })

  it('a person’s word on a shape inside shows there, and NOTHING IS CARRIED OUTWARD to the shape that holds the diagram', () => {
    const outer = factory()
    const holder = shapeNamed(outer, 'CI pipeline')
    const inner = outer.diagrams?.[holder.explodesTo as ID] as { nodes: ArchDocument['nodes'] }
    const bare = entered(outer, holder.id)
    const marked = Object.values(inner.nodes).find((node) => takesPoint(node) && !pointsOf(bare, readFactory(bare)).has(node.id))
    const id = (marked as { id: ID }).id
    // The word is written into the diagram inside the OUTER document, as a press inside leaves it when the person goes back out.
    inner.nodes = { ...inner.nodes, [id]: { ...inner.nodes[id], startPoint: true } }
    const within = entered(outer, holder.id)
    expect(pointsOf(within, readFactory(within)).get(id)).toEqual({ start: 'said', end: null })
    expect(outer.diagrams?.[holder.explodesTo as ID].nodes[id].startPoint).toBe(true)
    expect(pointsOf(outer, readFactory(outer)).has(holder.id)).toBe(false)
    expect(pointsOf(outer, null, false).has(holder.id)).toBe(false)
  })

  it('a person’s word inside shows whichever shape the diagram was opened from', () => {
    const outer = factory()
    const [first, second] = ['Coding agent', 'Review agent'].map((name) => shapeNamed(outer, name))
    expect(second.explodesTo).toBe(first.explodesTo)
    const inner = outer.diagrams?.[first.explodesTo as ID] as { nodes: ArchDocument['nodes'] }
    const bare = entered(outer, first.id)
    const marked = Object.values(inner.nodes).find((node) => takesPoint(node) && !pointsOf(bare, readFactory(bare)).has(node.id))
    const id = (marked as { id: ID }).id
    inner.nodes = { ...inner.nodes, [id]: { ...inner.nodes[id], endPoint: true } }
    for (const holder of [first, second]) {
      const within = entered(outer, holder.id)
      expect(pointsOf(within, readFactory(within)).get(id), holder.label).toEqual({ start: null, end: 'said' })
    }
  })

  it('a holder with a start inside and no connector is in no map', () => {
    const doc = factoryDoc([{ id: 'holder', inside: 'in' }], [], { in: { shapes: [{ id: 'src', role: 'source', by: 'system' }, { id: 'next' }], connectors: [{ id: 'i1', from: 'src', to: 'next' }] } })
    expect(names(entered(doc, 'holder'), pointsOf(entered(doc, 'holder'), readFactory(entered(doc, 'holder'))), 'start')).toEqual(['src'])
    expect(pointsOf(doc, readFactory(doc)).has('holder')).toBe(false)
  })

  it('a trigger wrapped with the shape after it: the new shape only stands in as the start, so it is no start by the reading; a person’s word makes it one', () => {
    const { next, id } = wrapped(line(), ['schedule', 'agent'], { label: 'Group' })
    expect(drawingLines(next, readFactory(next))).toContain('Nothing starts work yet.')
    expect(pointsOf(next, readFactory(next)).size).toBe(0)
    next.nodes[id].startPoint = true
    expect(drawingLines(next, readFactory(next))).toContain('Work starts at Group and ends at Publish.')
    expect(names(next, pointsOf(next, readFactory(next)), 'start', 'said')).toEqual(['Group'])
    expect(names(next, pointsOf(next, readFactory(next)), 'end', 'read')).toEqual(['Publish'])
  })

  it('a trigger wrapped with the shape after it in a new shape that is a trigger itself: the new shape IS a start, by the reading of the outer diagram', () => {
    const { next, id } = wrapped(line(), ['schedule', 'agent'], { concept: 'schedule', label: 'Nightly' })
    expect(drawingLines(next, readFactory(next))).toContain('Work starts at Nightly and ends at Publish.')
    expect(pointsOf(next, readFactory(next)).get(id)).toEqual({ start: 'read', end: null })
  })

  it('a shape that holds a diagram and is itself a trigger IS a start by its own reading: with a hand-off out, and with none, as every trigger that stands', () => {
    const inner = { in: { shapes: [{ id: 'a' }, { id: 'b' }], connectors: [{ id: 'i1', from: 'a', to: 'b' }] } }
    const doc = factoryDoc([{ id: 'holder', role: 'source', by: 'system', inside: 'in' }, { id: 'next' }], [{ id: 'e1', from: 'holder', to: 'next' }], inner)
    expect(pointsOf(doc, readFactory(doc)).get('holder')).toEqual({ start: 'read', end: null })
    const alone = structuredClone(doc)
    delete alone.edges.e1
    expect(drawingLines(alone, readFactory(alone))).toContain('Work starts at holder.')
    expect(pointsOf(alone, readFactory(alone))).toEqual(new Map([['holder', { start: 'read', end: null }]]))
  })

  it('in a diagram opened from a shape that takes no part nothing is one by the reading', () => {
    const doc = factoryDoc([{ id: 'zone', kind: 'zone', inside: 'in' }], [], { in: { shapes: [{ id: 'src', role: 'source', by: 'system' }, { id: 'next' }], connectors: [{ id: 'i1', from: 'src', to: 'next' }] } })
    const within = entered(doc, 'zone')
    expect(pointsOf(within, readFactory(within)).size).toBe(0)
  })
})

describe('a sign alone: what is saved, and what no run reads', () => {
  it('the two fields go through a save and an open as they were, and a drawing without them is saved with no new key', () => {
    const doc = line()
    doc.nodes.agent.startPoint = true
    doc.nodes.publish.endPoint = false
    const back = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(back.doc.nodes.agent.startPoint).toBe(true)
    expect(back.doc.nodes.publish.endPoint).toBe(false)
    expect('endPoint' in back.doc.nodes.agent || 'startPoint' in back.doc.nodes.publish).toBe(false)
    expect(serializeDocument(line())).not.toMatch(/startPoint|endPoint/)
  })

  it('anything but true or false in a file is dropped', () => {
    const raw = JSON.parse(serializeDocument(line()))
    raw.nodes.agent.startPoint = 'yes'
    raw.nodes.agent.endPoint = 3
    const { doc } = parseDocument(raw)
    expect('startPoint' in doc.nodes.agent || 'endPoint' in doc.nodes.agent).toBe(false)
  })

  it('a file that wrote the word as "true", 1, "false" or 0 is repaired with a note, as every true or false of a file is', () => {
    const raw = JSON.parse(serializeDocument(line()))
    Object.assign(raw.nodes.agent, { startPoint: 'true', endPoint: 0 })
    const { doc, warnings } = parseDocument(raw)
    expect(doc.nodes.agent).toMatchObject({ startPoint: true, endPoint: false })
    expect(warnings.filter((warning) => /startPoint|endPoint/.test(warning))).toHaveLength(2)
  })

  it('neither field is in what a run depends on: what the shape does in a run, the graph’s basis and its entries are the same', () => {
    const bare = line()
    const marked = line()
    Object.assign(marked.nodes.agent, { startPoint: true, endPoint: true })
    Object.assign(marked.nodes.schedule, { startPoint: false })
    expect(resolveNodeFactory(marked, marked.nodes.agent)).toEqual(resolveNodeFactory(bare, bare.nodes.agent))
    expect(readFactory(marked).basis).toBe(readFactory(bare).basis)
    expect(readFactory(marked).entries).toEqual(readFactory(bare).entries)
  })
})

describe('the answer kept for the last document, graph and word', () => {
  it('is the same map while none of the three turns, and a new one when one does', () => {
    const doc = line()
    const graph = readFactory(doc)
    const first = pointsNow(doc, graph, true)
    expect(pointsNow(doc, graph, true)).toBe(first)
    expect(pointsNow(doc, graph, false)).not.toBe(first)
    expect(pointsNow({ ...doc }, graph, true)).toEqual(first)
  })
})
