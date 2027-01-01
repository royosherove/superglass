import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import { checkContent, checkDocument, checkReport } from './check'
import type { Finding } from './check'
import { checkSteps } from './checkBound'
import { FIXING_STEPS_AT_MOST, LAYOUTS_CURE_UP_TO, layoutsPart } from './fixOperation'
import { curesOfLayout, layoutLeavesSays } from './layoutCures'
import { applyOps, createFromOps } from './ops'
import type { NextFacts } from './next'
import type { OpResult } from './ops'
import { depot } from './testing/depotDrawings'
import type { DepotAsked } from './testing/depotDrawings'
import { lineThroughTheRoom } from './testing/yard'

/**
 * The cures at the end of a layout (./layoutCures.ts): what is found about the connectors of the shapes that were
 * arranged is cured as the operation `fix` cures it. Every drawing is made here or dealt by a seed; no row reads a clock.
 */

type Raw = Record<string, unknown>

const OF_CONNECTORS = ['through', 'shared', 'label', 'loop']

const aboutConnectors = (doc: ArchDocument): Finding[] => checkDocument(doc).filter(({ kind }) => OF_CONNECTORS.includes(kind))

const placesOf = (doc: ArchDocument): unknown => Object.values(doc.nodes).map(({ id, position, size, layerId }) => [id, position, size, layerId])

function laid(doc: ArchDocument, ...ops: Raw[]): { doc: ArchDocument; result: OpResult; warnings: string[]; next?: NextFacts } {
  const { doc: after, results, warnings, next } = applyOps(doc, ops.length > 0 ? ops : [{ op: 'layout', force: true }])
  return { doc: after, result: results[0], warnings, next }
}

const ASKED: DepotAsked[] = [
  { placed: 'roomy' },
  { placed: 'roomy', routing: 'straight' },
  { placed: 'roomy', routing: 'curved' },
  { placed: 'roomy', shapes: 'mixed', routing: 'straight' },
  { placed: 'tight', shapes: 'boxes' },
]
const DRAWINGS = ASKED.flatMap((asked) => [1, 2, 3, 4, 5, 6].map((seed) => ({ name: JSON.stringify([seed, asked]), doc: depot(seed, asked) })))

/** A mill and a shop on one row with a store between them, and a straight connector from the one to the other. */
const row = (extra: Raw[] = [], connect: Raw = {}): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'addShape', id: 'mill', label: 'Mill', kind: 'roundedBox', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'store', label: 'Store', kind: 'roundedBox', position: { x: 300, z: 0 } },
    { op: 'addShape', id: 'shop', label: 'Shop', kind: 'roundedBox', position: { x: 600, z: 0 } },
    { op: 'connect', id: 'a', from: 'mill', to: 'store' },
    { op: 'connect', id: 'b', from: 'store', to: 'shop' },
    { op: 'connect', id: 'over', from: 'mill', to: 'shop', routing: 'straight', ...connect },
    ...extra,
  ]).doc

describe('a layout cures the connectors of what it arranged', () => {
  it.each(DRAWINGS)('$name: nothing that fix cures is left', ({ doc }) => {
    const { doc: after, next } = laid(doc)
    expect(next).toBeUndefined()
    expect(applyOps(after, [{ op: 'fix', kinds: OF_CONNECTORS }]).results[0].fixed).toBe(0)
  })

  it('the answer names each connector whose words went along its line, and no other', () => {
    // The words of the connector touch the store, which its line passes: nothing moves, so the words do.
    const doc = createFromOps('Bakery', [
      { op: 'addShape', id: 'mill', label: 'Mill', kind: 'roundedBox', position: { x: 0, z: 0 }, size: { width: 160, depth: 80 } },
      { op: 'addShape', id: 'store', label: 'Store', kind: 'roundedBox', position: { x: 400, z: 44 }, size: { width: 80, depth: 80 } },
      { op: 'addShape', id: 'shop', label: 'Shop', kind: 'roundedBox', position: { x: 800, z: 0 }, size: { width: 160, depth: 80 } },
      { op: 'connect', id: 'over', from: 'mill', to: 'shop', routing: 'straight', label: 'flour' },
      ...['mill', 'store', 'shop'].map((shape) => ({ op: 'updateShape', shape, locked: true })),
    ]).doc
    expect(checkDocument(doc).map(({ kind }) => kind)).toEqual(['label'])
    const { doc: after, result } = laid(doc)
    expect(result.labelsMoved).toEqual(['over'])
    expect(after.edges.over.labelAlong).toBeDefined()
    expect(laid(row()).result).not.toHaveProperty('labelsMoved')
  })

  it('slides apart two labels that read as one, where it finds nothing else, and stays as it is laid out again', () => {
    // Four rows so slim that the words of two lines lie over one another as one text of two lines.
    const size = { width: 120, depth: 20 }
    const doc = createFromOps('Bakery', [
      ...['mill', 'store'].map((id, at) => ({ op: 'addShape', id, label: id, kind: 'roundedBox', position: { x: 0, z: at * 300 }, size })),
      ...['oven', 'shop'].map((id, at) => ({ op: 'addShape', id, label: id, kind: 'roundedBox', position: { x: 600, z: at * 300 }, size })),
      { op: 'connect', id: 'flour', from: 'mill', to: 'oven', label: 'rye', style: { fontSize: 24 } },
      { op: 'connect', id: 'salt', from: 'store', to: 'shop', label: 'salt', style: { fontSize: 24 } },
    ]).doc
    const crowded = (of: ArchDocument): number => (checkReport(of).notes ?? []).filter(({ kind }) => kind === 'labels-crowded').length
    const { doc: after, result } = laid(doc, { op: 'layout', force: true, spacing: { rank: 400, node: 10 } })
    expect(result).toMatchObject({ findings: 0, labelsMoved: ['flour'] })
    expect([crowded(after), after.edges.salt.labelAlong]).toEqual([0, undefined])
    expect(placesOf(laid(after, { op: 'layout', force: true, spacing: { rank: 400, node: 10 } }).doc)).toEqual(placesOf(after))
  })

  it('of all these drawings at most one finding about a connector in thirty stays', () => {
    const before = DRAWINGS.reduce((sum, { doc }) => sum + aboutConnectors(doc).length, 0)
    const after = DRAWINGS.reduce((sum, { doc }) => sum + aboutConnectors(laid(doc).doc).length, 0)
    expect(before).toBeGreaterThan(60)
    expect(after).toBeLessThanOrEqual(before / 30)
  })

  it.each(DRAWINGS)('$name: laid out once more it stays as it stands', ({ doc }) => {
    const once = laid(doc).doc
    expect(laid(once).doc).toEqual(once)
  })

  it('bends a straight connector round the shape in its way, says so in the answer, and leaves the others as they are', () => {
    const { doc, result, warnings } = laid(row(), { op: 'layout', force: true })
    expect(aboutConnectors(doc)).toEqual([])
    expect(result).toMatchObject({ findings: 0, bent: ['over'] })
    expect(doc.edges.over).toMatchObject({ routing: 'straight' })
    expect(doc.edges.over.waypoints?.length).toBeGreaterThan(0)
    expect([doc.edges.a.waypoints, doc.edges.b.waypoints]).toEqual([undefined, undefined])
    expect(warnings.filter((line) => /leaves|may go/.test(line))).toEqual([])
  })

  it('cures a diagram inside a shape, and nothing of the main one', () => {
    const doc = row([
      { op: 'createSubDiagram', shape: 'store', name: 'Inside the store' },
      { op: 'addShape', diagram: 'Inside the store', id: 'rack', label: 'Rack', kind: 'roundedBox', position: { x: 0, z: 0 } },
      { op: 'addShape', diagram: 'Inside the store', id: 'scale', label: 'Scale', kind: 'roundedBox', position: { x: 300, z: 0 } },
      { op: 'addShape', diagram: 'Inside the store', id: 'door', label: 'Door', kind: 'roundedBox', position: { x: 600, z: 0 } },
      { op: 'connect', diagram: 'Inside the store', from: 'rack', to: 'scale' },
      { op: 'connect', diagram: 'Inside the store', from: 'scale', to: 'door' },
      { op: 'connect', diagram: 'Inside the store', id: 'in', from: 'rack', to: 'door', routing: 'straight' },
    ])
    const { doc: after, result } = laid(doc, { op: 'layout', force: true, diagram: 'Inside the store' })
    expect(result.bent).toEqual(['in'])
    expect(after.edges).toEqual(doc.edges)
    expect(aboutConnectors(after).map(({ connectors }) => connectors)).toEqual([['over']])
  })
})

describe('what a layout leaves as it was', () => {
  /** Arranged once: every shape stands where a layout puts it. */
  const arranged = (): ArchDocument => laid(row()).doc
  const bentByHand = (): ArchDocument => applyOps(arranged(), [{ op: 'updateConnector', connector: 'over', waypoints: [{ x: arrangedStore().x, z: arrangedStore().z }] }]).doc
  const arrangedStore = (): { x: number; z: number } => arranged().nodes.store.position

  it('a connector with bend points of its own whose shapes did not move: it is named, and so is fix, which cures it', () => {
    const doc = bentByHand()
    const { doc: after, warnings, next } = laid(doc)
    expect(after.edges.over).toEqual(doc.edges.over)
    expect(warnings).toContainEqual(expect.stringContaining('the arrangement leaves 1 thing that is of a connector that this layout left as it was (1 connector runs through a shape):'))
    expect(next).toEqual({ id: 'layout-fix', count: 1 })
    expect(aboutConnectors(applyOps(after, [{ op: 'fix' }]).doc)).toEqual([])
  })

  it('the connectors of a layer that it does not arrange', () => {
    const doc = row([
      { op: 'addLayer', name: 'Yard' },
      { op: 'addShape', id: 'cart', label: 'Cart', kind: 'roundedBox', layer: 'Yard', position: { x: 0, z: 900 } },
      { op: 'addShape', id: 'gate', label: 'Gate', kind: 'roundedBox', layer: 'Yard', position: { x: 300, z: 900 } },
      { op: 'connect', from: 'cart', to: 'gate' },
    ])
    const { doc: after, next } = laid(doc, { op: 'layout', force: true, layer: 'Yard' })
    expect(after.edges.over).toEqual(doc.edges.over)
    expect(next).toEqual({ id: 'layout-fix', count: 1 })
  })

  it('takes no step of the count where nothing is found about a connector', () => {
    const doc = arranged()
    const steps = checkSteps(FIXING_STEPS_AT_MOST)
    const cures = curesOfLayout(doc, null, checkContent(doc, doc, null), new Set(Object.keys(doc.nodes)), steps)
    expect(cures).toEqual({ operations: [], sided: [], bent: [], labelsMoved: [], left: [], fixable: 0 })
    expect(steps.taken).toBe(0)
  })
})

describe('the count that the layouts of a batch share with fix', () => {
  const found = (doc: ArchDocument): Finding[] => checkContent(doc, doc, null)
  const all = (doc: ArchDocument): ReadonlySet<ID> => new Set(Object.keys(doc.nodes))

  it('ends the cures before a fix finds it spent, and what is left is worth one', () => {
    const doc = row()
    const steps = checkSteps(FIXING_STEPS_AT_MOST)
    steps.take(LAYOUTS_CURE_UP_TO - 10)
    const cures = curesOfLayout(doc, null, found(doc), all(doc), steps)
    expect(cures).toMatchObject({ operations: [], fixable: 1, left: [{ why: 'bound' }] })
    // However many layouts come after it, none of them takes a step of what is kept for a fix.
    for (let more = 0; more < 200; more++) curesOfLayout(doc, null, found(doc), all(doc), steps)
    expect([steps.spent, steps.taken]).toEqual([false, LAYOUTS_CURE_UP_TO - 10])
    expect(layoutLeavesSays(cures.left)).toBe('the arrangement leaves 1 thing that was not tried to the end (1 connector runs through a shape):')
  })

  it('refuses what would pass the part of the layouts before it is counted', () => {
    const steps = checkSteps(FIXING_STEPS_AT_MOST)
    const part = layoutsPart(steps)
    part.take(1000)
    expect(() => part.take(LAYOUTS_CURE_UP_TO)).toThrow()
    expect([part.spent, steps.spent, steps.taken]).toEqual([true, false, 1000])
  })

  it('a batch of many layouts is carried out, a fix behind them too, and it is told what was not tried', () => {
    const doc = depot(3, { placed: 'roomy', routing: 'straight', times: 2 })
    const undone = Object.values(doc.edges).map(({ id }) => ({ op: 'updateConnector', connector: id, waypoints: [] }))
    const ops = Array.from({ length: 4 }, () => [...undone, { op: 'layout', force: true }]).flat()
    const { doc: after, warnings, next } = applyOps(doc, ops)
    expect(warnings.some((line) => line.includes('not tried to the end'))).toBe(true)
    expect(next).toMatchObject({ id: 'layout-fix' })
    expect(placesOf(after)).toEqual(placesOf(laid(doc).doc))
    const { results } = applyOps(doc, [...ops, { op: 'fix' }])
    expect(results.at(-1)?.fixed).toBeGreaterThan(0)
  })
})

describe('the line above what a layout leaves', () => {
  const finding = (kind: Finding['kind']): Finding => ({ kind, message: '', shapes: [], connectors: [] })

  it('one reason', () => {
    expect(layoutLeavesSays([{ finding: finding('through'), why: 'no-way' }])).toBe('the arrangement leaves 1 thing that needs a shape moved (1 connector runs through a shape):')
    expect(layoutLeavesSays([{ finding: finding('overlap'), why: 'shape' }, { finding: finding('through'), why: 'no-way' }])).toBe('the arrangement leaves 2 things that need a shape moved (1 shape overlaps another, 1 connector runs through a shape):')
  })

  it('several reasons, each with its count', () => {
    expect(layoutLeavesSays([{ finding: finding('tight-label'), why: 'shape' }, { finding: finding('through'), why: 'no-way' }, { finding: finding('through'), why: 'locked' }])).toBe(
      'the arrangement leaves 3 things (1 label does not fit its shape, 2 connectors run through shapes): 1 needs words or a size changed, 1 needs a shape moved, 1 has an end on a locked layer.',
    )
  })

  it('of connectors that were left as they were: how many there were before, where that was counted', () => {
    const stays = { finding: finding('through'), why: 'not-asked' } as const
    expect(layoutLeavesSays([stays, stays], 1)).toBe('the arrangement leaves 2 things (2 connectors run through shapes): 2 are of connectors that this layout left as they were (1 before).')
    expect(layoutLeavesSays([stays, { finding: finding('through'), why: 'no-way' }], 0)).toBe('the arrangement leaves 2 things (2 connectors run through shapes): 1 is of a connector that this layout left as it was (none before), 1 needs a shape moved.')
    expect(layoutLeavesSays([stays])).toBe('the arrangement leaves 1 thing that is of a connector that this layout left as it was (1 connector runs through a shape):')
    expect(layoutLeavesSays([{ finding: finding('through'), why: 'no-way' }], 3)).toBe('the arrangement leaves 1 thing that needs a shape moved (1 connector runs through a shape):')
  })

  it('an arrangement of some shapes says it: a line that ran clear of every shape runs through one that was set down on it', () => {
    const doc = lineThroughTheRoom()
    const { warnings } = applyOps(doc, [{ op: 'layout', shapes: ['flour', 'dough'] }])
    expect(warnings.join(' ')).toContain('1 is of a connector that this layout left as it was (none before)')
    // The line runs through the two before it too: then one of the two things is not new.
    for (const [id, x] of [['flour', -140], ['dough', 140]] as const) doc.nodes[id].position = { x, z: 0 }
    doc.nodes.flour.position.z = 20
    expect(applyOps(doc, [{ op: 'layout', shapes: ['flour', 'dough'] }]).warnings.join(' ')).toContain('1 is of a connector that this layout left as it was (1 before)')
  })
})
