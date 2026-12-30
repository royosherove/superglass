import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps, OP_NAMES } from '../src/api'
import type { OpName } from '../src/api'
import { GRID_STYLES } from '../src/model/choices'
import { OPS, opsReference } from './vocabulary'

/**
 * Holds the written-out vocabulary (what `superglass apply --help` and the MCP `apply_ops` tool tell their readers)
 * to what `applyOps` really accepts.
 */

/** A diagram on which every example in the table applies. */
function fixture() {
  return createFromOps('Checkout', [
    { op: 'addLayer', name: 'Agents' },
    { op: 'addLayer', name: 'Scratch' },
    { op: 'addLayer', name: 'Data', where: 'below' },
    { op: 'addShape', concept: 'client', label: 'Web shop' },
    { op: 'addShape', concept: 'gateway', label: 'API gateway' },
    { op: 'addShape', concept: 'service', label: 'Orders' },
    { op: 'addShape', concept: 'service', label: 'Payments' },
    { op: 'addShape', concept: 'service', label: 'Shipping' },
    { op: 'addShape', kind: 'cylinder', label: 'Ledger' },
    { op: 'addShape', kind: 'note', label: 'Extra', layer: 'Scratch' },
    { op: 'addShape', concept: 'database', label: 'Orders DB' },
    { op: 'addShape', concept: 'cache', label: 'Sessions' },
    { op: 'connect', from: 'API gateway', to: 'Orders' },
    { op: 'connect', from: 'Orders', to: 'Orders DB' },
    { op: 'connect', from: 'Orders', to: 'Payments' },
    { op: 'connect', from: 'Payments', to: 'Ledger' },
    { op: 'addLoop', home: 'API gateway', end: 'Payments' },
    { op: 'createSubDiagram', shape: 'Payments' },
    { op: 'addShape', label: 'Card check', diagram: 'g1' },
    { op: 'saveView', name: 'Overview' },
    { op: 'setScenario', scenario: 'Checkout', steps: [{ hop: 'API gateway -> Orders', say: 'The order arrives.' }, { hop: 'Orders -> Payments', say: 'It is paid.' }], whatIfs: [{ name: 'Two at payments', changes: [{ shape: 'Payments', set: { workers: 2 } }] }] },
    { op: 'setWorkKind', id: 'parcel' },
    { op: 'setMovie', movie: 'Launch film', story: 'Checkout', make: 'auto' },
    { op: 'setDecision', title: 'Orders are kept for seven years' },
    { op: 'setPhase', name: 'Today' },
    { op: 'setPhase', name: 'Pilot' },
    { op: 'groupShapes', shapes: ['Web shop', 'API gateway'] },
  ]).doc
}

/**
 * What is done to the drawing only for the example of one operation: a copy for the operation that brings one up to date, a Sankey for the operation that removes one (a
 * layout of the whole drawing would move its bars), and the note clear of the shape under it for the one that says
 * what it leaves.
 */
const STANDS_FIRST: Partial<Record<OpName, object[]>> = {
  updateFromOriginal: [{ op: 'insertDiagram', from: 'bakery', shape: 'Orders' }],
  removeSankey: [{ op: 'setSankey', links: [{ from: 'Income', to: 'Spent', value: 5 }] }],
  setNotation: [{ op: 'addShape', concept: 'schedule' }],
  fix: [{ op: 'updateShape', shape: 'Extra', position: { x: 4000, z: 0 } }],
}

/** The workspace that the examples are written for: it has one other diagram. */
const WORKSPACE = { originals: { itself: 'checkout', read: new Map([['bakery', { doc: createFromOps('Bakery', [{ op: 'addShape', concept: 'service', label: 'Oven' }]).doc }]]), there: [] } }

/** The drawing that the example of an operation is applied to. */
const drawingFor = (op: OpName) => applyOps(fixture(), STANDS_FIRST[op] ?? [], WORKSPACE).doc

describe('the operation vocabulary', () => {
  it('describes every operation there is, once, in the order of the API', () => {
    expect(OPS.map((doc) => doc.op)).toEqual([...OP_NAMES])
  })

  it.each(OPS.map((doc) => [doc.op, doc] as const))('%s: the example applies', (_name, doc) => {
    expect(doc.example.op).toBe(doc.op)
    const applied = applyOps(drawingFor(doc.op), [doc.example], WORKSPACE)
    expect(applied.results).toHaveLength(1)
    expect(applied.results[0].op).toBe(doc.op)
    // The shape of the example stands over others on another layer, which its answer says.
    expect(applied.warnings.filter((line) => !line.includes('on different layers lie over one another'))).toEqual([])
  })

  it.each(OPS.map((doc) => [doc.op, doc] as const))('%s: lists exactly the fields the operation reads', (_name, doc) => {
    // An unknown field makes applyOps name every field it does know, which is the list to compare with.
    let message = ''
    try {
      applyOps(drawingFor(doc.op), [{ ...doc.example, zzProbe: 1 }], WORKSPACE)
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(message).toContain('unknown field "zzProbe"')
    const known = [...(/Fields here: (.*)\.$/.exec(message)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((match) => match[1])
    expect([...doc.fields].sort()).toEqual(known.sort())
  })

  it.each(OPS.map((doc) => [doc.op, doc] as const))('%s: the signature mentions every field', (_name, doc) => {
    for (const field of doc.fields) expect(doc.signature).toMatch(new RegExp(`(^|[^A-Za-z])${field}([^A-Za-z]|$)`))
    for (const field of Object.keys(doc.example)) if (field !== 'op') expect(doc.fields).toContain(field)
  })

  // What a scenario holds is written inside its lists: each part of setScenario's signature is held to the
  // fields the operation reads there, the same way (an unknown field makes it name the ones it knows).
  it.each([
    ['a start', 'starts [', { starts: [{ at: 'Orders', zzProbe: 1 }] }],
    ['a step', 'steps [', { steps: [{ hop: 'Orders -> Payments', zzProbe: 1 }] }],
    ['a hop', 'steps [', { steps: [{ hop: { from: 'Orders', to: 'Payments', zzProbe: 1 } }] }],
    ['a change', 'changes [', { changes: [{ shape: 'Payments', set: { workers: 2 }, zzProbe: 1 }] }],
    ['an expectation', 'expects [', { expects: [{ measure: 'done', is: 'over', value: 1, zzProbe: 1 }] }],
    ['a what-if', 'whatIfs [', { whatIfs: [{ name: 'Tried', changes: [], zzProbe: 1 }] }],
    ['a ready-made change', 'whatIfs [', { whatIfs: [{ name: 'Tried', changes: [{ preset: 'Skip it', at: 'Payments', zzProbe: 1 }] }] }],
    ['a what-if that is added', 'whatIfs [', { addWhatIf: { name: 'Tried', changes: [], zzProbe: 1 } }],
    ['the clock', 'clock {', { clock: { zzProbe: 1 } }],
  ] as const)('setScenario: the signature names every field of %s that the operation reads', (_what, part, fields) => {
    let message = ''
    try {
      applyOps(fixture(), [{ op: 'setScenario', scenario: 'Checkout', ...fields }])
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(message).toContain('zzProbe"')
    const known = [...(/Fields here: (.*)\.$/.exec(message)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((match) => match[1])
    expect(known.length).toBeGreaterThan(2)
    const { signature } = OPS.find((doc) => doc.op === 'setScenario')!
    const parts = ['starts [', 'steps [', 'changes [', 'expects [', 'whatIfs [', 'clock {']
    const from = signature.indexOf(part)
    const next = parts[parts.indexOf(part) + 1]
    const said = signature.slice(from, next ? signature.indexOf(next) : undefined)
    expect(from).toBeGreaterThanOrEqual(0)
    for (const field of known) expect(said, field).toMatch(new RegExp(`(^|[^A-Za-z])${field}([^A-Za-z]|$)`))
  })

  it('connect, updateConnector and updateWhere say what a connector means, and which way the word reads', () => {
    const signature = (op: string): string => OPS.find((doc) => doc.op === op)!.signature
    expect(signature('connect')).toContain(', means: trusts (what the connector says of its two shapes: "from" trusts "to", so where B may assume A, draw it from A to B), routing:')
    expect(signature('updateConnector')).toContain(', means: trusts (as in connect; null takes it off), routing,')
    expect(signature('updateWhere')).toContain('connectors: label, means, routing,')
    expect(signature('updateWhere')).toContain(', crossLayer, means (one word or a list: connectors that say one of them), not {..}}')
  })

  it('setSettings names every style of a grid in the order of the list, and no other word', () => {
    const styles = / gridStyle: ([^ ,]+) \(null: lines\),/.exec(OPS.find((doc) => doc.op === 'setSettings')!.signature)
    expect(styles?.[1].split('|')).toEqual([...GRID_STYLES])
    expect(GRID_STYLES).toHaveLength(3)
  })

  it('reads as one entry per operation: what it does, its fields, an example', () => {
    const text = opsReference('  ')
    expect(text.split('\n')).toHaveLength(OPS.length * 3)
    expect(text).toContain('  connect: draw a connector between two shapes (on the same layer or across layers); the same shape as "from" and "to" connects that shape to itself (a zone is refused).')
    expect(text).toContain('    {"op":"connect","from":"Web shop","to":"API gateway","label":"HTTPS"}')
  })
})
