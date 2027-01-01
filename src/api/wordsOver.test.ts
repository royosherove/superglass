import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { exampleDocument, examples } from '../samples/list'
import { checkDocument, checkReport } from './check'
import type { Finding } from './check'
import { checkAnswer } from './checkCures'
import { layoutLeavesSays } from './layoutCures'
import { applyOps, createFromOps } from './ops'

/** Two labels of connectors that lie on each other in the flat view: what the check says of them, and how `fix` leads them apart. */

type Raw = Record<string, unknown>

const box = (id: string, x: number, z: number, more: Raw = {}): Raw => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z }, size: { width: 120, depth: 16 }, ...more })
const join = (id: string, from: string, to: string, label: string, more: Raw = {}): Raw => ({ op: 'connect', id, from, to, label, routing: 'straight', ...more })
const made = (...ops: Raw[]): ArchDocument => createFromOps('Bicycle shop', ops).doc
const over = (findings: readonly Finding[]): Finding[] => findings.filter(({ kind }) => kind === 'words-over')
const crowded = (doc: ArchDocument): string[] => (checkReport(doc).notes ?? []).filter(({ kind }) => kind === 'labels-crowded').map(({ message }) => message)

/** Two long connectors side by side, `apart` from each other, each with its words in the middle. */
const sideBySide = (apart: number, bill: Raw = {}, repair: Raw = {}, all: Raw = {}): ArchDocument =>
  made(...pair(apart, bill, repair, all))
const pair = (apart: number, bill: Raw = {}, repair: Raw = {}, all: Raw = {}): Raw[] => [
  ...[box('till', 0, 0), box('office', 1200, 0), box('stand', 0, apart), box('shed', 1200, apart), join('bill', 'till', 'office', 'bill for the brakes', bill), join('repair', 'stand', 'shed', 'wheel to be mended', repair)].map((op) => ({ ...op, ...all })),
]
const LARGE = { style: { fontSize: 26 } }

/** The same two in large letters, with a counter along the one and a bench along the other: there is free room at the west end alone, and for the words of one. */
const roomForOne = (): ArchDocument => made(...pair(18, LARGE, LARGE), ...[['counter', -42], ['bench', 60]].map(([id, z]) => box(String(id), 815, Number(z), { size: { width: 630, depth: 60 } })))

describe('two labels that lie on each other', () => {
  it('are a finding, which ends in the operation that leads them apart', () => {
    const doc = sideBySide(18, LARGE, LARGE)
    const { findings, fixable } = checkAnswer(doc)
    expect(findings).toMatchObject([{ kind: 'words-over', shapes: [], connectors: ['bill', 'repair'], cures: [{ sure: true }] }])
    expect(fixable).toBe(1)
    expect(findings[0].message).toMatch(/^The labels of bill "bill for the brakes" .* and repair "wheel to be mended" .* lie on each other\. Send \{ .* \}: both labels can then be read\.$/)
    const after = applyOps(doc, [JSON.parse(/\{.*\}/.exec(findings[0].message)![0])]).doc
    expect(checkDocument(after)).toEqual([])
    expect(crowded(doc)).toEqual([])
  })

  it('stay a note where they stand close and both can be read', () => {
    const doc = sideBySide(17)
    expect(checkDocument(doc)).toEqual([])
    expect(crowded(doc)).toHaveLength(1)
  })

  it('are none where two connectors of one shape say the same', () => {
    const doc = made(box('till', 0, 0), box('office', 900, 0), box('shed', 900, 4, { position: { x: 900, z: 60 } }), join('one', 'till', 'office', 'paid', { style: { fontSize: 60 } }), join('two', 'till', 'shed', 'paid', { style: { fontSize: 60 } }))
    expect(over(checkDocument(doc))).toEqual([])
  })

  it('have their cure in the file of a diagram inside a shape too', () => {
    const doc = made(box('shop', 0, 0), { op: 'createSubDiagram', shape: 'shop' }, ...pair(18, LARGE, LARGE, { diagram: 'g1' }))
    const [finding] = over(checkAnswer(doc).findings)
    expect(finding).toMatchObject({ diagram: 'g1', cures: [{ operations: [{ op: 'updateConnector', diagram: 'g1', labelAlong: expect.any(Number) }] }] })
    expect(checkDocument(applyOps(doc, [{ op: 'fix', everywhere: true }]).doc)).toEqual([])
  })
})

describe('what fix does with them', () => {
  it('leaves no two labels on each other where it moves more than one', () => {
    const doc = roomForOne()
    expect(checkDocument(doc).map(({ kind }) => kind)).toEqual(['label', 'label', 'words-over'])
    const { doc: after, results, warnings } = applyOps(doc, [{ op: 'fix' }])
    expect(results[0]).toMatchObject({ ids: ['bill', 'repair'], fixed: 3, findings: 0, say: expect.stringContaining('Other sides: repair. Label moved along its line: bill.') })
    expect(warnings).toEqual([])
    expect(checkDocument(after)).toEqual([])
  })

  it('leaves a label that somebody placed, says so, and the check gives the place for it', () => {
    const doc = sideBySide(18, { labelAlong: 0.5, ...LARGE }, { labelAlong: 0.5, ...LARGE })
    const { doc: same, results, warnings } = applyOps(doc, [{ op: 'fix' }])
    expect(same.edges).toEqual(doc.edges)
    expect(results[0]).toMatchObject({ fixed: 0, findings: 1 })
    expect(warnings).toEqual(['ops[0] (fix): 1 stays: labels lie on each other (bill, repair), and no label that nobody placed has a free place along its line. Move a shape, or say a place with updateConnector "labelAlong".'])
    const [finding] = checkAnswer(doc).findings
    expect(finding).toMatchObject({ kind: 'words-over', why: 'no-way', cures: [{ sure: false, operations: [{ connector: 'repair' }] }] })
    expect(checkDocument(applyOps(doc, finding.cures![0].operations).doc)).toEqual([])
  })
})

describe('a layout', () => {
  it('leaves a drawing as it is whose one fault they are: no shape has to move for them', () => {
    const doc = sideBySide(18, LARGE, LARGE)
    const { doc: after, results } = applyOps(doc, [{ op: 'layout' }])
    expect(results[0]).toMatchObject({ kept: true })
    expect(after.nodes).toEqual(doc.nodes)
  })

  it('tells of those that it could not part, since somebody placed them', () => {
    const { results, warnings } = applyOps(loadSample('ride-request') as ArchDocument, [{ op: 'layout', direction: 'down', force: true }])
    expect(warnings.join(' ')).toContain('pairs of connector labels lie on each other')
    expect(results[0]).toMatchObject({ findings: 5 })
  })

  it('says that what is left needs a word of whoever placed the labels, and no shape moved', () => {
    const words = { finding: { kind: 'words-over' as const, message: '', shapes: [], connectors: ['bill', 'repair'] }, why: 'no-way' as const }
    expect(layoutLeavesSays([words])).toBe('the arrangement leaves 1 thing that needs what its line says (1 pair of connector labels lies on each other):')
  })
})

describe('layers over one another', () => {
  it('bring such labels, and the sentence then names the one setting that lays the layers apart', () => {
    const upper = [box('till2', 0, 0), box('office2', 1200, 0), join('copy', 'till2', 'office2', 'copy for the books', LARGE)].map((op) => ({ ...op, ...(op.op === 'addShape' ? { layer: 'Loft' } : {}) }))
    const doc = made(box('till', 0, 0), box('office', 1200, 0), join('bill', 'till', 'office', 'bill for the brakes', LARGE), { op: 'addLayer', name: 'Loft' }, ...upper)
    const [finding] = over(checkAnswer(doc).findings)
    expect(finding).toMatchObject({ connectors: ['bill', 'copy'] })
    expect(finding.message).toMatch(/ lie on each other\. Lay the layers apart \("layersApart"\), or move a shape\.$/)
  })
})

describe('the examples', () => {
  it('have no two labels on each other', () => {
    for (const example of examples()) expect(over(checkDocument(exampleDocument(example))), example.id).toEqual([])
  })
})
