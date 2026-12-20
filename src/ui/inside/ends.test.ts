import { beforeEach, describe, expect, it } from 'vitest'
import { readFactory } from '../../factory/engine/graph'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import { simulate } from '../../factory/engine/simulate'
import { resolveEdgeFactory, scenariosOf } from '../../model/factory'
import type { ArchDocument, DiagramContent, EdgeItem, ID, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { stickyNote } from '../../model/testing/documentNote'
import { canBeLedTo, holdsWords, markWords, nameBy, nameOf, readEnd, readEnds, sayOf, valueWords, wayName, waysOf } from './ends'
import { setEndInside } from './setEndInside'

const s = () => useDoc.getState()

function shape(content: DiagramContent, label: string): NodeItem {
  const found = Object.values(content.nodes).find((node) => nameOf(node) === label)
  if (!found) throw new Error(`no shape called ${label}`)
  return found
}

function connector(content: DiagramContent, from: string, to: string): EdgeItem {
  const a = shape(content, from).id
  const b = shape(content, to).id
  const found = Object.values(content.edges).find((edge) => edge.source.nodeId === a && edge.target.nodeId === b)
  if (!found) throw new Error(`no connector from ${from} to ${to}`)
  return found
}

/** "AI software factory": CI pipeline opens "Inside CI" (nine shapes), with one connector in and two out. */
function factory(): ArchDocument {
  const doc = loadSample('ai-software-factory')
  if (!doc) throw new Error('the sample is gone')
  return doc
}

const INSIDE_CI = ['Lint', 'Failed build', 'PR event', 'Build', 'Unit tests', 'Integration tests', 'All green?', 'Ready for review', 'Security scan']

describe('the reading of an end', () => {
  let doc: ArchDocument
  let into: EdgeItem
  let back: EdgeItem
  let lint: ID

  beforeEach(() => {
    doc = factory()
    into = connector(doc, 'Source control', 'CI pipeline')
    back = connector(doc, 'CI pipeline', 'Coding agent')
    lint = shape(doc.diagrams!.g_inside_ci, 'Lint').id
  })

  it('applies to an end at a shape with a diagram inside, and to no other', () => {
    expect(readEnd(doc, into.id, 'target')?.shapeName).toBe('CI pipeline')
    expect(readEnd(doc, into.id, 'source')).toBeNull()
    expect(readEnds(doc, into.id).map((one) => one.end)).toEqual(['target'])
    // The Coding agent opens "Inside an agent": both ends of the way back apply, the starting end first.
    expect(readEnds(doc, back.id).map((one) => [one.end, one.shapeName])).toEqual([
      ['source', 'CI pipeline'],
      ['target', 'Coding agent'],
    ])
    expect(readEnd(doc, 'e_nothing', 'target')).toBeNull()
  })

  it('lists the shapes inside as a drawing is read, with nothing said first in words', () => {
    const reading = readEnd(doc, into.id, 'target')!
    expect(reading.rows.map((row) => row.name)).toEqual(INSIDE_CI)
    expect(reading.rows.every((row) => !row.greyed && !row.chosen)).toBe(true)
    expect(reading.field).toBe('Goes in at')
    expect(reading.nothingSaid).toBe('Where the app chooses')
    expect(reading.said).toBeNull()
    expect(valueWords(reading)).toBe('Where the app chooses')
    expect(markWords(reading)).toBeNull()
  })

  it('offers no zone, text, note or picture, and a diagram with nothing to lead to applies to nothing', () => {
    const inside = doc.diagrams!.g_inside_ci
    const layer = inside.layers[0].id
    const scenery = (id: string, kind: NodeItem['kind']): NodeItem => ({ ...shape(inside, 'Lint'), id, kind, label: id, layerId: layer, concept: undefined })
    const withScenery: ArchDocument = {
      ...doc,
      diagrams: { ...doc.diagrams, g_inside_ci: { ...inside, nodes: { ...inside.nodes, z1: scenery('z1', 'zone'), t1: scenery('t1', 'text'), s1: scenery('s1', 'note'), p1: scenery('p1', 'image') } } },
    }
    expect(readEnd(withScenery, into.id, 'target')!.rows.map((row) => row.name)).toEqual(INSIDE_CI)
    expect(canBeLedTo(scenery('z', 'zone'))).toBe(false)
    const onlyScenery: ArchDocument = { ...doc, diagrams: { ...doc.diagrams, g_inside_ci: { ...inside, nodes: { z1: scenery('z1', 'zone'), s1: scenery('s1', 'note') } } } }
    expect(readEnd(onlyScenery, into.id, 'target')).toBeNull()
  })

  it('says the role’s words at a starting end with nothing said, in Basic too', () => {
    const reading = readEnd(doc, back.id, 'source')!
    expect(reading.role).toBe('flow')
    expect(reading.field).toBe('Comes out of')
    expect(reading.nothingSaid).toBe('When the inside is done')
    expect(holdsWords(reading)).toBe('When the inside is done')
    const as = (role: 'call' | 'uses' | 'link'): ArchDocument => ({ ...doc, edges: { ...doc.edges, [back.id]: { ...back, factory: { role } } } })
    expect(readEnd(as('call'), back.id, 'source')!.nothingSaid).toBe('Not made: say which shape inside makes it')
    expect(readEnd(as('uses'), back.id, 'source')!.nothingSaid).toBe('Held by CI pipeline for its whole visit')
    expect(readEnd(as('link'), back.id, 'source')!.nothingSaid).toBe('Where the app chooses')
  })

  it('names what the app chooses from the graph the runtime holds, in AI factory only', () => {
    const graph = readFactory(doc)
    expect(holdsWords(readEnd(doc, into.id, 'target', { factory: true, graph })!)).toBe('Goes in where the app chooses: PR event')
    expect(holdsWords(readEnd(doc, into.id, 'target')!)).toBe('Goes in where the app chooses')
    // Of several entries the first is named, and that another may be taken by the kind of work.
    const several = { ...graph, stations: new Map(graph.stations) }
    const door = several.stations.get('n_ci_pipeline')!
    several.stations.set('n_ci_pipeline', { ...door, inner: { entries: [...door.inner!.entries, `n_ci_pipeline/${lint}`] } })
    expect(holdsWords(readEnd(doc, into.id, 'target', { factory: true, graph: several })!)).toBe('Goes in where the app chooses: PR event, or another by the kind of work')
  })

  it('reads what is said, forgivingly: a name that finds no shape is nothing said', () => {
    const said: ArchDocument = { ...doc, edges: { ...doc.edges, [into.id]: { ...into, target: { ...into.target, inside: lint } } } }
    const reading = readEnd(said, into.id, 'target')!
    expect(reading.said?.name).toBe('Lint')
    expect(reading.rows.filter((row) => row.chosen).map((row) => row.name)).toEqual(['Lint'])
    expect(valueWords(reading)).toBe('Lint')
    expect(holdsWords(reading)).toBe('Goes in at Lint')
    expect(markWords(reading)).toBe('Goes in at Lint, inside CI pipeline.')
    const gone: ArchDocument = { ...doc, edges: { ...doc.edges, [into.id]: { ...into, target: { ...into.target, inside: 'n_gone' } } } }
    expect(readEnd(gone, into.id, 'target')!.said).toBeNull()
    expect(markWords(readEnd(gone, into.id, 'target')!)).toBeNull()
  })

  it('greys a shape that takes no part in a run, in AI factory, for a connector that carries work or a unit', () => {
    const inside = doc.diagrams!.g_inside_ci
    const out: ArchDocument = {
      ...doc,
      edges: { ...doc.edges, [into.id]: { ...into, target: { ...into.target, inside: lint } } },
      diagrams: { ...doc.diagrams, g_inside_ci: { ...inside, nodes: { ...inside.nodes, [lint]: { ...inside.nodes[lint], factory: { role: 'none' } } } } },
    }
    const row = (reading: ReturnType<typeof readEnd>) => reading!.rows.find((one) => one.id === lint)!
    const inFactory = readEnd(out, into.id, 'target', { factory: true })!
    expect(row(inFactory)).toMatchObject({ greyed: true, reason: 'takes no part in a run', chosen: true })
    expect(inFactory.idle).toBe(true)
    expect(markWords(inFactory)).toBe('Goes in at Lint, which takes no part in a run: the app chooses.')
    expect(holdsWords(inFactory)).toBe('Goes in at Lint, which takes no part in a run: the app chooses')
    // Basic has no run: every shape that can be led to is offered.
    const inBasic = readEnd(out, into.id, 'target')!
    expect(row(inBasic).greyed).toBe(false)
    expect(inBasic.idle).toBe(false)
    expect(markWords(inBasic)).toBe('Goes in at Lint, inside CI pipeline.')
    // A relation carries nothing: nothing of a run greys a shape for it.
    const relation: ArchDocument = { ...out, edges: { ...out.edges, [into.id]: { ...out.edges[into.id], factory: { role: 'link' } } } }
    expect(row(readEnd(relation, into.id, 'target', { factory: true })).greyed).toBe(false)
  })

  it('lists a shape’s ways in and out, each named for the other shape', () => {
    const ci = shape(doc, 'CI pipeline').id
    const ways = waysOf(doc, ci)
    expect(ways.map((way) => way.name)).toEqual(['from Source control', 'to Unit tests', 'to Coding agent · failed'])
    expect(ways.map((way) => way.end)).toEqual(['target', 'source', 'source'])
    expect(waysOf(doc, shape(doc, 'Source control').id)).toEqual([])
  })

  it('says of a relation whose flow is off that the two shapes are related, the same from either end; a relation that carries data keeps "from" and "to"', () => {
    const layers = loadSample('c4-in-layers')!
    const app = Object.values(layers.nodes).find((node) => node.explodesTo && nameBy(node, 'first') === "Rider's app")!
    const dotted = Object.values(layers.edges).find((edge) => edge.source.nodeId === app.id && edge.flow?.enabled === false)!
    expect([wayName(layers, dotted, 'source'), wayName(layers, dotted, 'target')]).toEqual(["related to Rider's app [Container: Flutter]", "related to Rider's app [Container: Flutter]"])
    expect(waysOf(layers, app.id).map((way) => way.name)).toContain("related to Rider's app [Container: Flutter]")

    const flows = loadSample('data-flows')!
    const relations = Object.values(flows.nodes)
      .filter((node) => node.explodesTo)
      .flatMap((node) => waysOf(flows, node.id))
      .filter((way) => resolveEdgeFactory(flows, way.edge).role === 'link')
    expect(relations.map((way) => way.name).sort()).toEqual([
      'from Dock events · events in order',
      'from Gateway · checked requests',
      'to Audit log · who did what TLS',
      'to Payments · amount, card token',
      'to Rentals database · rides, riders SQL over TLS',
    ])
  })

  it('keeps "from" and "to" on a relation whose flow is off where the line has words of its own', () => {
    const worded = (id: string): string[] => {
      const sample = loadSample(id)!
      return Object.values(sample.nodes)
        .filter((node) => node.explodesTo)
        .flatMap((node) => waysOf(sample, node.id))
        .filter((way) => resolveEdgeFactory(sample, way.edge).role === 'link' && way.edge.flow?.enabled === false && sayOf(sample, way.edge) !== '')
        .map((way) => way.name)
        .sort()
    }
    expect(worded('built-the-old-way')).toEqual(['to Lead · asks, waits'])
    expect(worded('ai-software-factory')).toEqual(['to Loaded on demand · loads'])
  })

  it('reads the engine’s order: the first shape of the list that starts work is the entry the app chooses', () => {
    const inside = doc.diagrams!.g_inside_ci
    expect(inReadingOrder(inside).map(nameOf)).toEqual(INSIDE_CI)
    expect(readFactory(doc).stations.get('n_ci_pipeline')?.inner?.entries).toEqual(['n_ci_pipeline/' + shape(inside, 'PR event').id])
  })
})

describe('writing where a connector goes in', () => {
  let into: EdgeItem
  let back: EdgeItem
  let lint: ID
  let failed: ID

  beforeEach(() => {
    s().setDocument(factory())
    const doc = s().doc
    into = connector(doc, 'Source control', 'CI pipeline')
    back = connector(doc, 'CI pipeline', 'Coding agent')
    lint = shape(doc.diagrams!.g_inside_ci, 'Lint').id
    failed = shape(doc.diagrams!.g_inside_ci, 'Failed build').id
  })

  it('writes the field at the root, as one undo step, and takes it off again with no own key left', () => {
    const before = s().doc
    const steps = s().past.length
    expect(setEndInside(into.id, 'target', lint)).toBe(true)
    expect(s().doc.edges[into.id].target).toEqual({ ...before.edges[into.id].target, inside: lint })
    expect(s().past.length).toBe(steps + 1)
    // Nothing else of the document changed.
    expect({ ...s().doc, edges: { ...s().doc.edges, [into.id]: before.edges[into.id] } }).toEqual(before)

    // Choosing what already holds writes nothing and files no step.
    expect(setEndInside(into.id, 'target', lint)).toBe(true)
    expect(s().past.length).toBe(steps + 1)

    expect(setEndInside(into.id, 'target', null)).toBe(true)
    expect(Object.hasOwn(s().doc.edges[into.id].target, 'inside')).toBe(false)
    expect(s().doc.edges[into.id]).toEqual(before.edges[into.id])
    expect(s().past.length).toBe(steps + 2)

    s().undo()
    expect(s().doc.edges[into.id].target.inside).toBe(lint)
    s().undo()
    expect(s().doc).toEqual(before)
    s().redo()
    expect(s().doc.edges[into.id].target.inside).toBe(lint)
  })

  it('writes the place on that shape with it, as one undo step; a shape said without one, and nothing said, take the place off', () => {
    const before = s().doc
    const steps = s().past.length
    expect(setEndInside(into.id, 'target', lint, 'open', { side: 'n', offset: -0.4 })).toBe(true)
    expect(s().doc.edges[into.id].target).toEqual({ ...before.edges[into.id].target, inside: lint, insideAt: { side: 'n', offset: -0.4 } })
    expect(s().past.length).toBe(steps + 1)
    // The same shape at the same place: nothing is written and no step is filed.
    expect(setEndInside(into.id, 'target', lint, 'open', { side: 'n', offset: -0.4 })).toBe(true)
    expect(s().past.length).toBe(steps + 1)
    // Another place on the same shape is a step of its own.
    expect(setEndInside(into.id, 'target', lint, 'open', { side: 'e', offset: 0.25 })).toBe(true)
    expect(s().doc.edges[into.id].target.insideAt).toEqual({ side: 'e', offset: 0.25 })
    expect(s().past.length).toBe(steps + 2)
    s().undo()
    expect(s().doc.edges[into.id].target.insideAt).toEqual({ side: 'n', offset: -0.4 })
    s().undo()
    expect(s().doc).toEqual(before)
    s().redo()
    expect(s().doc.edges[into.id].target).toEqual({ ...before.edges[into.id].target, inside: lint, insideAt: { side: 'n', offset: -0.4 } })

    // A shape said from a list has no place: the app chooses it again.
    expect(setEndInside(into.id, 'target', lint)).toBe(true)
    expect(s().doc.edges[into.id].target).toEqual({ ...before.edges[into.id].target, inside: lint })
    // Nothing said leaves neither key.
    expect(setEndInside(into.id, 'target', lint, 'open', { side: 's', offset: 0 })).toBe(true)
    expect(setEndInside(into.id, 'target', null)).toBe(true)
    expect(s().doc.edges[into.id]).toEqual(before.edges[into.id])
  })

  it('writes the way out on the end a connector starts from', () => {
    expect(setEndInside(back.id, 'source', failed)).toBe(true)
    expect(s().doc.edges[back.id].source.inside).toBe(failed)
    expect(s().doc.edges[back.id].target.inside).toBeUndefined()
    expect(markWords(readEnd(s().doc, back.id, 'source')!)).toBe('Comes out of Failed build, inside CI pipeline.')
  })

  it('refuses a shape that is not inside, a zone, and an end at a shape with no diagram', () => {
    const before = s().doc
    expect(setEndInside(into.id, 'target', 'n_nowhere')).toBe(false)
    expect(setEndInside(into.id, 'source', lint)).toBe(false)
    expect(setEndInside('e_nothing', 'target', lint)).toBe(false)
    expect(setEndInside(into.id, 'target', lint, 'above')).toBe(false)
    expect(s().doc).toBe(before)
  })

  it('with the diagram open, writes the connector that lies in the diagram above, as one undo step', () => {
    const ci = shape(s().doc, 'CI pipeline').id
    expect(s().enterDiagram(ci)).toBe(true)
    const before = s().doc
    const steps = s().past.length
    expect(before.edges[into.id]).toBeUndefined()
    expect(readEnd(before, into.id, 'target', { where: 'above' })?.rows.map((row) => row.name)).toEqual(INSIDE_CI)
    expect(waysOf(before, ci, { where: 'above' }).map((way) => way.name)).toEqual(['from Source control', 'to Unit tests', 'to Coding agent · failed'])

    expect(setEndInside(into.id, 'target', lint, 'above')).toBe(true)
    const frame = s().doc.trail![0]
    expect(frame.edges[into.id].target).toEqual({ ...before.trail![0].edges[into.id].target, inside: lint })
    expect(s().past.length).toBe(steps + 1)
    // The open diagram itself is what it was: the same shapes and connectors, the very objects.
    expect(s().doc.nodes).toBe(before.nodes)
    expect(s().doc.edges).toBe(before.edges)
    expect(readEnd(s().doc, into.id, 'target', { where: 'above' })?.said?.name).toBe('Lint')

    expect(setEndInside(into.id, 'target', null, 'above')).toBe(true)
    expect(Object.hasOwn(s().doc.trail![0].edges[into.id].target, 'inside')).toBe(false)
    expect(s().past.length).toBe(steps + 2)
    s().undo()
    expect(s().doc.trail![0].edges[into.id].target.inside).toBe(lint)
    s().undo()
    expect(s().doc.trail![0].edges[into.id]).toEqual(before.trail![0].edges[into.id])

    // Back outside the connector says what was written inside.
    s().redo()
    s().exitDiagram()
    expect(s().doc.edges[into.id].target.inside).toBe(lint)
  })
})

/**
 * What a run does with a way said. The rules are the engine's;
 * they are held here because the words of this folder promise them to a person: the way back
 * said at Failed build writes down what the drawing does already, and a way in at Lint sends the work in there.
 */
describe('what a run does with a way said', () => {
  const lead = (doc: ArchDocument) => {
    const graph = readFactory(doc)
    return { graph, run: simulate(graph, scenariosOf(doc)[0], { part: 'lead' }) }
  }
  /** The shapes inside CI pipeline that the work was at, in the order it came to them. */
  const insideCi = (doc: ArchDocument): string[] => {
    const { graph, run } = lead(doc)
    const seen: string[] = []
    for (const span of run.spans) {
      if (span.kind !== 'work' || !span.at.startsWith('n_ci_pipeline/')) continue
      const name = graph.stations.get(span.at)?.label ?? span.at
      if (!seen.includes(name)) seen.push(name)
    }
    return seen
  }

  it('with nothing said the work goes in where the app chooses, at PR event', () => {
    expect(insideCi(factory())[0]).toBe('PR event')
  })

  it('a way in said at Lint: the first shape inside CI pipeline the work is at is Lint', () => {
    const doc = factory()
    const into = connector(doc, 'Source control', 'CI pipeline')
    const lint = shape(doc.diagrams!.g_inside_ci, 'Lint').id
    const said: ArchDocument = { ...doc, edges: { ...doc.edges, [into.id]: { ...into, target: { ...into.target, inside: lint } } } }
    expect(insideCi(said)[0]).toBe('Lint')
    expect(insideCi(said)).not.toContain('PR event')
  })

  it('the way back said at Failed build: the run is what it was, to the span', () => {
    const doc = factory()
    const back = connector(doc, 'CI pipeline', 'Coding agent')
    const failed = shape(doc.diagrams!.g_inside_ci, 'Failed build').id
    const said: ArchDocument = { ...doc, edges: { ...doc.edges, [back.id]: { ...back, source: { ...back.source, inside: failed } } } }
    const record = (document: ArchDocument) => {
      const { run } = lead(document)
      return { ended: run.ended, stopped: run.stopped, spans: run.spans.map((span) => [span.kind, span.at, span.start, span.end, span.outcome ?? null]) }
    }
    expect(record(said)).toEqual(record(doc))
  })
})

describe('what a run of everything the scenario sends does with the way back said', () => {
  it('the load with the way back said at Failed build ends as it did: the same work done and failed, at the same time', () => {
    const doc = loadSample('ai-software-factory')!
    const back = connector(doc, 'CI pipeline', 'Coding agent')
    const failed = shape(doc.diagrams!.g_inside_ci, 'Failed build').id
    const said: ArchDocument = { ...doc, edges: { ...doc.edges, [back.id]: { ...back, source: { ...back.source, inside: failed } } } }
    const ends = (document: ArchDocument) => {
      const run = simulate(readFactory(document), scenariosOf(document)[0], { part: 'load' })
      const outcomes: Record<string, number> = {}
      for (const span of run.spans) {
        if (span.kind === 'work' && span.at === 'n_ci_pipeline') outcomes[span.outcome ?? 'none'] = (outcomes[span.outcome ?? 'none'] ?? 0) + 1
      }
      return { ended: run.ended, stopped: run.stopped, items: run.items.length, spans: run.spans.length, atCi: outcomes }
    }
    expect(ends(said)).toEqual(ends(doc))
  })
})

describe('what a sticky note is called by the first line of its text', () => {
  it('is the first line of its words where it is a small document, and of its text as typed where it is plain', () => {
    expect(nameBy(stickyNote('l'), 'first')).toBe('Plan')
    expect(nameBy(stickyNote('l', 'plain'), 'first')).toBe('# Plan')
  })
})
