import { describe, expect, it } from 'vitest'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { loadSample } from '../samples'
import { OpError } from './fields'
import { applyOps, NULL_TAKES_OFF } from './ops'

/**
 * In an update of a shape or a connector, null in most fields says "left alone": an agent's tools send it for
 * what they do not change. In a few it is a deed, and what was there is taken off. `NULL_TAKES_OFF` is the one
 * list of those few, for whoever says in a line what an update did (server/agent/activity.ts: an update whose
 * null takes a shape's run properties off is no update of its explanation alone). Held here against the
 * operations themselves, in both directions, on "AI software factory".
 */

type Update = keyof typeof NULL_TAKES_OFF

const CODE = 'Coding agent'
const TRIAL = 'eTrial'
/** Two connectors between bars of a small Sankey whose bands close a ring: a plain one, and a band that does not go back. */
const PLAIN = 'ePlain'
const BAND = 'eBand'
/** The fields that are said of a band, each with the connector that it is tried on and a value that lays what its null takes off. */
const OF_A_BAND: Record<string, { connector: string; laid: unknown }> = { value: { connector: PLAIN, laid: 7 }, back: { connector: BAND, laid: true }, bow: { connector: BAND, laid: 6 } }
/** An account zone, a sticky note and a Diagram shape, and the fields that are said of one such shape alone, each with the shape that it is tried on and a value that lays what its null takes off. */
const ACCOUNT = 'Billing account'
const NOTE = 'Shift notes'
const DIAGRAM = 'Payments'
const OF_ONE_SHAPE: Record<string, { shape: string; laid: unknown }> = { accountId: { shape: ACCOUNT, laid: 'acct-prod-01' }, labelAs: { shape: NOTE, laid: 'markdown' }, linkedDiagram: { shape: DIAGRAM, laid: 'payments' } }
/** How each of the two operations names what it changes. */
const NAMED: Record<Update, Record<string, string>> = { updateShape: { shape: CODE }, updateConnector: { connector: TRIAL } }

/** The sample with a zone, and a connector between two shapes that each have a diagram inside, each end on a side of its shape. */
function factory(): ArchDocument {
  return applyOps(loadSample('ai-software-factory') as ArchDocument, [
    { op: 'addShape', kind: 'zone', label: 'Team', size: { width: 400, depth: 300 } },
    { op: 'addShape', concept: 'aws-account', label: ACCOUNT },
    { op: 'addShape', kind: 'note', label: NOTE },
    { op: 'addShape', concept: 'linked-diagram', label: DIAGRAM },
    { op: 'connect', from: 'CI pipeline', to: 'Deploy pipeline', id: TRIAL, label: 'Ready', fromSide: 'e', toSide: 'w' },
    { op: 'setPhase', name: 'Today' },
    { op: 'setPhase', name: 'Pilot' },
    { op: 'setPhase', name: 'Scale' },
    { op: 'setSankey', links: [{ from: 'Ring in', to: 'Ring mid', value: 5 }, { from: 'Ring out', to: 'Ring in', value: 1 }] },
    { op: 'connect', from: 'Ring mid', to: 'Ring out', value: 5, id: BAND },
    { op: 'connect', from: 'Ring in', to: 'Ring out', id: PLAIN },
  ]).doc
}

const insideDeploy = (doc: ArchDocument): NodeItem => Object.values(doc.diagrams!.g_inside_pipeline.nodes).find((node) => node.kind !== 'zone' && node.label.trim() !== '')!

/** For each field of the list, a value that lays the thing its null takes off. */
const laid = (doc: ArchDocument): Record<Update, Record<string, unknown>> => ({
  updateShape: { concept: 'developer', factory: { workers: 2 }, mark: { color: '#cc79a7' }, state: 'planned', startPoint: true, endPoint: true, in: 'Team', phase: 'Pilot', until: 'Scale' },
  updateConnector: { fromOffset: 0.5, toOffset: -0.5, factory: { share: 2 }, fromInside: 'Ready for review', toInside: insideDeploy(doc).id, labelAlong: 0.3, means: 'trusts', waypoints: [{ x: 40, z: 40 }], phase: 'Pilot', until: 'Scale' },
})

/** How an update names what it changes where it tries one field: a field of a band is tried on a connector between two bars, and a field of one sort of shape on such a shape. */
const namedFor = (op: Update, field: string): Record<string, string> =>
  op === 'updateConnector' && Object.hasOwn(OF_A_BAND, field) ? { connector: OF_A_BAND[field].connector } : op === 'updateShape' && Object.hasOwn(OF_ONE_SHAPE, field) ? { shape: OF_ONE_SHAPE[field].shape } : NAMED[op]

/** The shape or the connector the update is of, as the drawing holds it. */
function changed(doc: ArchDocument, op: Update, connector = TRIAL, shape = CODE): NodeItem | EdgeItem {
  return op === 'updateShape' ? Object.values(doc.nodes).find((node) => node.label === shape)! : doc.edges[connector]
}

/** The fields an update reads at its top, as its refusal of an unknown field lists them. */
function fieldsOf(op: Update): string[] {
  try {
    applyOps(factory(), [{ op, ...NAMED[op], zzProbe: 1 }])
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return [...(error as OpError).message.split('Fields here: ')[1].matchAll(/"([^"]+)"/g)].map(([, field]) => field)
  }
  throw new Error('an unknown field was taken')
}

const UPDATES = Object.keys(NULL_TAKES_OFF) as Update[]
const LISTED = UPDATES.flatMap((op) => NULL_TAKES_OFF[op].map((field): [Update, string] => [op, field]))

describe('the fields of an update where null takes a thing off', () => {
  it.each(LISTED)('%s: null in "%s" takes off what a value laid there', (op, field) => {
    const base = factory()
    const named = namedFor(op, field)
    const value = named === NAMED[op] ? laid(base)[op][field] : op === 'updateShape' ? OF_ONE_SHAPE[field].laid : OF_A_BAND[field].laid
    const withIt = applyOps(base, [{ op, ...named, [field]: value }]).doc
    expect(changed(withIt, op, named.connector, named.shape)).not.toEqual(changed(base, op, named.connector, named.shape))
    const without = applyOps(withIt, [{ op, ...named, [field]: null }]).doc
    expect(changed(without, op, named.connector, named.shape)).not.toEqual(changed(withIt, op, named.connector, named.shape))
  })

  it.each(UPDATES)('%s: null in every other field it reads says nothing, but for "explanation", whose null is said of it alone', (op) => {
    const base = factory()
    const full = applyOps(base, [{ op, ...NAMED[op], ...laid(base)[op], explanation: 'Words on its card.' }]).doc
    const others = fieldsOf(op).filter((field) => !NULL_TAKES_OFF[op].includes(field) && !Object.hasOwn(NAMED[op], field) && field !== 'shapes' && field !== 'explanation')
    expect(others.length).toBeGreaterThan(5)
    for (const field of others) expect([field, changed(applyOps(full, [{ op, ...NAMED[op], [field]: null }]).doc, op)]).toEqual([field, changed(full, op)])
    expect(changed(applyOps(full, [{ op, ...NAMED[op], explanation: null }]).doc, op)).not.toHaveProperty('explainedBy')
  })
})
