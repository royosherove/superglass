import { describe, expect, it } from 'vitest'
import { loadSample } from '../samples'
import { resolveEdgeFactory } from './factory'
import { ANSWERED_BY_EVERY_OBJECT } from '../testing/answeredByEveryObject'
import { connectorsBetween, fromOutside, neighboursOf } from './neighbours'
import { ownEntry } from './ownEntry'
import { drawing, wire } from './testing/drawing'
import type { ArchDocument, EdgeItem, ID } from './types'

/** What a reading says, in short: the connector, the end at the shape and the shape at the far end. */
const short = (found: ReadonlyArray<{ connector: EdgeItem; end: string; other: { id: ID } }>) => found.map((one) => `${one.connector.id}: ${one.end} of ${one.other.id}`)

describe('the connectors that join a shape and one neighbour of it', () => {
  /** A press that feeds a bench by two belts and takes one back from it; a bin that the press feeds too; a lamp that nothing joins. */
  const works = drawing(['press', 'bench', 'bin', 'lamp'], [wire('belt a', 'press', 'bench'), wire('chute', 'press', 'bin'), wire('belt b', 'press', 'bench'), wire('scrap', 'bench', 'press'), wire('round', 'press', 'press')])

  it('are all that join the two, whichever way each leads, in the order the document keeps them, and the same from either shape', () => {
    expect([connectorsBetween(works, 'press', 'bench'), connectorsBetween(works, 'bench', 'press'), connectorsBetween(works, 'press', 'bin')]).toEqual([['belt a', 'belt b', 'scrap'], ['belt a', 'belt b', 'scrap'], ['chute']])
  })

  it('are none for two shapes that nothing joins, for a shape and itself, and for a shape that is not there', () => {
    expect([connectorsBetween(works, 'press', 'lamp'), connectorsBetween(works, 'press', 'press'), connectorsBetween(works, 'press', 'kettle'), connectorsBetween(works, 'kettle', 'press')]).toEqual([[], [], [], []])
  })

  it.each(ANSWERED_BY_EVERY_OBJECT)('reads no shape by a name that every object answers: name %i', (_place, name) => {
    expect(connectorsBetween(works, 'press', name)).toEqual([])
  })
})

describe('the connectors that join a shape to other shapes', () => {
  it('names the end that is at the shape: a connector that ends there comes with its target, one that starts there with its source', () => {
    const doc = drawing(['hub', 'before', 'after'], [wire('in', 'before', 'hub'), wire('out', 'hub', 'after')])

    expect(short(neighboursOf(doc, 'hub'))).toEqual(['in: target of before', 'out: source of after'])
  })

  it('hands the shape at the far end and the connector themselves', () => {
    const doc = drawing(['hub', 'after'], [wire('out', 'hub', 'after')])

    const [found] = neighboursOf(doc, 'hub')

    expect(found.other).toBe(doc.nodes.after)
    expect(found.connector).toBe(doc.edges.out)
  })

  it('says what each connector is in a run: its role, the outcome it waits for and what it carries', () => {
    const doc = drawing(
      ['hub', 'tool', 'next', 'back'],
      [wire('asks', 'hub', 'tool', '', { role: 'call' }), wire('fails', 'hub', 'back', '', { on: 'failed' }), wire('hands', 'hub', 'next', '', { carries: 'pull-request' })],
    )

    const says = Object.fromEntries(neighboursOf(doc, 'hub').map((one) => [one.connector.id, one.says]))

    expect(says.asks.role).toBe('call')
    expect(says.fails).toMatchObject({ role: 'flow', on: 'failed' })
    expect(says.hands).toMatchObject({ role: 'flow', on: '', carries: 'pull-request' })
  })

  it('lists two connectors to one shape as two, and one each way as one for each end', () => {
    const doc = drawing(['hub', 'peer'], [wire('first', 'hub', 'peer'), wire('second', 'hub', 'peer'), wire('back', 'peer', 'hub')])

    expect(short(neighboursOf(doc, 'hub'))).toEqual(['first: source of peer', 'second: source of peer', 'back: target of peer'])
  })

  it('leaves out a connector that leads from the shape to itself', () => {
    const doc = drawing(['hub', 'after'], [wire('loop', 'hub', 'hub'), wire('out', 'hub', 'after')])

    expect(short(neighboursOf(doc, 'hub'))).toEqual(['out: source of after'])
  })

  it('leaves out a connector whose other shape is gone, and takes no word of every object for a shape', () => {
    const doc = drawing(['hub', 'after'], [wire('lost', 'hub', 'gone'), wire('odd', 'constructor', 'hub'), wire('out', 'hub', 'after')])

    expect(short(neighboursOf(doc, 'hub'))).toEqual(['out: source of after'])
  })

  it('keeps the order the document keeps its connectors in, whichever way they lead', () => {
    const doc = drawing(['hub', 'a', 'b', 'c'], [wire('zulu', 'hub', 'c'), wire('alpha', 'a', 'hub'), wire('mike', 'hub', 'b')])

    expect(neighboursOf(doc, 'hub').map((one) => one.connector.id)).toEqual(['zulu', 'alpha', 'mike'])
  })

  it('says nothing of a connector between two other shapes, and nothing for a shape no connector is at', () => {
    const doc = drawing(['hub', 'a', 'b'], [wire('elsewhere', 'a', 'b')])

    expect(neighboursOf(doc, 'hub')).toEqual([])
  })
})

describe('the reading beside the examples', () => {
  it.each(['ticket-to-pull-request', 'agent-platform-2027', 'ai-software-factory'])('reads every connector of “%s” once from each of its two shapes, with the end that is at the shape and the shape at its far end', (sample) => {
    const doc = loadSample(sample)
    if (!doc) throw new Error(`the sample ${sample} is gone`)
    const read = Object.keys(doc.nodes).flatMap((shape) => neighboursOf(doc, shape).map((one) => ({ shape, ...one })))

    for (const { shape, connector, end, other, says } of read) {
      expect(connector[end].nodeId).toBe(shape)
      expect(connector[end === 'source' ? 'target' : 'source'].nodeId).toBe(other.id)
      expect(says).toBe(resolveEdgeFactory(doc, connector))
    }
    const between = Object.values(doc.edges).filter((edge) => edge.source.nodeId !== edge.target.nodeId)
    expect(read.map((one) => `${one.connector.id} at its ${one.end}`).sort()).toEqual(between.flatMap((edge) => [`${edge.id} at its source`, `${edge.id} at its target`]).sort())
  })
})

/**
 * The diagram inside "door" is open: its shapes are `inside`; the diagram above holds the door between "before"
 * and "after", joined by `edges`.
 */
function insideTheDoor(inside: readonly ID[], edges: readonly EdgeItem[]): ArchDocument {
  const above = drawing(['door', 'before', 'after'], edges)
  const open = drawing(inside, [])
  return { ...open, openDiagramId: 'g_inside', trail: [{ diagramId: null, viaNodeId: 'door', layers: above.layers, groundLayerId: above.groundLayerId, nodes: above.nodes, edges: above.edges, views: [] }] }
}

/** A connector of the diagram above that names a shape inside the door at one of its ends. */
function through(id: ID, source: ID, target: ID, end: 'source' | 'target', inside: ID): EdgeItem {
  const edge = wire(id, source, target)
  return { ...edge, [end]: { ...edge[end], inside } }
}

describe('the connectors of the diagram above that lead to a shape of the open diagram', () => {
  it('names a connector that goes in at the shape, with its end at the doorway and the shape outside', () => {
    const doc = insideTheDoor(['entry'], [through('in', 'before', 'door', 'target', 'entry')])

    const found = fromOutside(doc, 'entry')

    expect(short(found)).toEqual(['in: target of before'])
    expect(found[0].other).toBe(doc.trail?.[0].nodes.before)
  })

  it('names a connector that comes out of the shape', () => {
    const doc = insideTheDoor(['exit'], [through('out', 'door', 'after', 'source', 'exit')])

    expect(short(fromOutside(doc, 'exit'))).toEqual(['out: source of after'])
  })

  it('says nothing for a shape where the connector names another shape, or none', () => {
    const doc = insideTheDoor(['entry', 'other'], [through('in', 'before', 'door', 'target', 'other'), wire('plain', 'before', 'door')])

    expect(fromOutside(doc, 'entry')).toEqual([])
  })

  it('reads the end at the doorway alone: a shape named at an end that is at another shape is not gone in at', () => {
    const doc = insideTheDoor(['entry'], [through('astray', 'door', 'after', 'target', 'entry')])

    expect(fromOutside(doc, 'entry')).toEqual([])
  })

  it('says nothing at the root, where no diagram is above', () => {
    const doc = drawing(['entry', 'door'], [through('in', 'entry', 'door', 'target', 'entry')])

    expect(fromOutside(doc, 'entry')).toEqual([])
  })

  it('names a connector whose end at the doorway names no shape, at the shape that is chosen for that end', () => {
    const doc = insideTheDoor(['entry', 'other'], [wire('plain', 'before', 'door')])
    const entryForPlain = (connector: EdgeItem, end: 'source' | 'target') => (connector.id === 'plain' && end === 'target' ? 'entry' : null)

    expect(short(fromOutside(doc, 'entry', entryForPlain))).toEqual(['plain: target of before'])
    expect(fromOutside(doc, 'other', entryForPlain)).toEqual([])
  })

  it('takes what is chosen for an end at the doorway alone', () => {
    const doc = insideTheDoor(['entry'], [wire('astray', 'before', 'after')])

    expect(fromOutside(doc, 'entry', () => 'entry')).toEqual([])
  })
})

describe('what a table of a drawing holds under a name', () => {
  it.each(ANSWERED_BY_EVERY_OBJECT)('holds nothing in an empty table, and its own entry in a table that has one: name %i', (_place, name) => {
    expect(ownEntry({}, name)).toBeUndefined()
    expect(ownEntry(Object.fromEntries([[name, 'held']]), name)).toBe('held')
  })

  it('holds nothing where the table is not there', () => {
    expect(ownEntry(undefined, 'a')).toBeUndefined()
  })

  it.each<[what: string, name: unknown]>([
    ['a list of one id', ['a']],
    ['a number', 1],
    ['an object', { toString: () => 'a' }],
    ['null', null],
    ['nothing at all', undefined],
  ])('takes %s for the name of nothing, though the table holds an entry that such a name would turn into', (_what, name) => {
    const table = { a: 'held', 1: 'held', null: 'held', undefined: 'held' }
    expect(ownEntry(table, name as ID)).toBeUndefined()
  })
})
