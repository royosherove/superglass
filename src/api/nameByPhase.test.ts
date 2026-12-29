import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from '../model/defaults'
import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { nameByPhaseSaid } from './nameByPhase'
import { describeDocument } from './outline'
import { garden, SEASONS } from './testing/glasshouse'

/*
 * What the line of a shape says of its name and its sort in later phases. The shape "Packing" of the market
 * garden stands beside the beds, a rounded box in the file.
 */

const { spring: SPRING, summer: SUMMER, autumn: AUTUMN } = SEASONS
const PACKING = '  n_packing "Packing" [roundedBox] at 900,0'

/** The garden whose "Packing" says this of later phases, whatever memory may hold there, and is this beside. */
function packing(later: unknown, beside: Partial<NodeItem> = {}): ArchDocument {
  const doc = garden()
  Object.assign(doc.nodes.n_packing, { later, ...beside })
  return doc
}

/** The line of the outline that begins with the id of a shape, its indent kept. */
const lineOf = (doc: ArchDocument, id: string): string | undefined => describeDocument(doc).split('\n').find((line) => line.trimStart().startsWith(`${id} `))

const packingLine = (later: unknown, beside?: Partial<NodeItem>): string | undefined => lineOf(packing(later, beside), 'n_packing')

describe('the line of a shape that a later phase draws by another name or as another sort', () => {
  it('says the name of the file at its head and, behind it, each phase from which on the shape has another name, with that name', () => {
    expect(packingLine(undefined)).toBe(PACKING)
    expect(packingLine([{ from: SUMMER, label: 'Crates' }])).toBe(`${PACKING}, from p_summer on "Crates"`)
    expect(packingLine([{ from: SUMMER, label: 'Crates' }, { from: AUTUMN, label: 'Cold store' }])).toBe(`${PACKING}, from p_summer on "Crates", from p_autumn on "Cold store"`)
  })

  it('says another sort in the brackets that the head of a line has: a basic outline by its kind, a ready-made shape by its concept and its kind', () => {
    expect(packingLine([{ from: SUMMER, kind: 'cylinder' }])).toBe(`${PACKING}, from p_summer on [cylinder]`)
    expect(packingLine([{ from: SUMMER, concept: 'database' }])).toBe(`${PACKING}, from p_summer on [database, art]`)
  })

  it('says a name and a sort of one phase together, the name first', () => {
    expect(packingLine([{ from: SUMMER, label: 'Crates', kind: 'cylinder' }])).toBe(`${PACKING}, from p_summer on "Crates" [cylinder]`)
  })

  it('says what is drawn: nothing for an entry that says what the shape is already, and the name and the sort of the file where a phase brings them back', () => {
    expect(packingLine([{ from: SUMMER, label: 'Packing', kind: 'roundedBox' }])).toBe(PACKING)
    expect(packingLine([{ from: SUMMER, label: 'Crates', kind: 'cylinder' }, { from: AUTUMN, label: 'Packing', kind: 'roundedBox' }])).toBe(`${PACKING}, from p_summer on "Crates" [cylinder], from p_autumn on "Packing" [roundedBox]`)
    expect(packingLine([{ from: SUMMER, label: 'Crates' }, { from: AUTUMN, label: 'Crates', kind: 'cylinder' }])).toBe(`${PACKING}, from p_summer on "Crates", from p_autumn on [cylinder]`)
  })

  it('says nothing of a phase that does not draw the shape: before the phase that it comes in with, and from the phase that it is gone from', () => {
    const later = [{ from: SUMMER, label: 'Crates' }, { from: AUTUMN, label: 'Cold store' }]
    expect(packingLine(later, { phase: AUTUMN })).toBe(`${PACKING}, comes in with p_autumn, from p_autumn on "Cold store"`)
    expect(packingLine(later, { until: AUTUMN })).toBe(`${PACKING}, gone from p_autumn, from p_summer on "Crates"`)
    expect(packingLine(later, { until: SUMMER })).toBe(`${PACKING}, gone from p_summer`)
  })

  it('says a shape of a diagram inside as it says one of the main diagram', () => {
    const doc = garden()
    const scale = createNode({ id: 'n_scale', layerId: 'l_floor', x: 0, z: 0, label: 'Scale' })
    scale.later = [{ from: SUMMER, label: 'Sorter' }]
    doc.diagrams = { g_shed: { id: 'g_shed', name: 'Shed', layers: [createLayer('Floor', 0, 'l_floor')], groundLayerId: 'l_floor', nodes: { n_scale: scale }, edges: {}, views: [] } }
    doc.nodes.n_packing.explodesTo = 'g_shed'
    expect(lineOf(doc, 'n_scale')).toBe('    n_scale "Scale" [roundedBox] at 0,0, from p_summer on "Sorter"')
  })
})

describe('the lines that say no later name and no later sort', () => {
  it('a shape that a later phase draws at another place or in another size alone, an entry of the first phase, and a drawing with no phases', () => {
    expect(packingLine([{ from: SUMMER, position: { x: 40, z: 40 }, size: { width: 300 } }])).toBe(PACKING)
    expect(packingLine([{ from: SPRING, label: 'Crates' }])).toBe(PACKING)
    const noPhases = packing([{ from: SUMMER, label: 'Crates' }])
    delete noPhases.phases
    expect(lineOf(noPhases, 'n_packing')).toBe(PACKING)
  })

  it('a sticky note and a zone have one text in every phase: a later name that memory holds on one is not drawn and not said', () => {
    const doc = garden()
    doc.nodes.n_memo = createNode({ id: 'n_memo', layerId: 'l_ground', kind: 'note', x: 300, z: 600, label: 'Water at dawn' })
    for (const id of ['n_memo', 'n_beds']) {
      const plain = lineOf(doc, id)
      doc.nodes[id].later = [{ from: SUMMER, label: 'Crates' }]
      expect(lineOf(doc, id), id).toBe(plain)
    }
  })

  it('no line of the outline of any example turns: it is the outline of the same drawing with no later name and no later sort', () => {
    let shapes = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const contents: DiagramContent[] = [doc, ...Object.values(doc.diagrams ?? {})]
      for (const shape of contents.flatMap((content) => Object.values(content.nodes))) {
        shapes++
        expect(nameByPhaseSaid(doc, shape), `${id} ${shape.id}`).toBeNull()
      }
    }
    expect(shapes).toBeGreaterThan(500)
  })
})

describe('what the clause costs and what it lets through', () => {
  const LINE_BREAK = String.fromCharCode(10)
  const TURNS_THE_TEXT = String.fromCharCode(0x202e)

  it('asks a shape that says nothing of later phases one look and does not read the phases', () => {
    const doc = garden()
    let looks = 0
    Object.defineProperty(doc.nodes.n_packing, 'later', { get: () => (looks++, undefined) })
    Object.defineProperty(doc, 'phases', { get: () => expect.fail('the phases were read') })
    expect(nameByPhaseSaid(doc, doc.nodes.n_packing)).toBeNull()
    expect(looks).toBe(1)
  })

  it('says a later name whole, on one line and in quotes, as the head of the line says its name', () => {
    const name = `Crates"${LINE_BREAK}n_beds ${TURNS_THE_TEXT}, gone from p_autumn`
    const asHead = lineOf(packing(undefined, { label: name }), 'n_packing')!.replace(/^ {2}n_packing (".*") \[roundedBox\] at 900,0$/, '$1')
    expect(asHead).toMatch(/^"Crates\\".*"$/)
    expect(packingLine([{ from: SUMMER, label: name }])).toBe(`${PACKING}, from p_summer on ${asHead}`)
  })

  it('says no later name that differs from the one before in its blanks alone: a line says both as one name', () => {
    expect(packingLine([{ from: SUMMER, label: 'Packing ' }])).toBe(PACKING)
  })

  it('throws nothing and says nothing for what is no list, no entry, no name and no sort', () => {
    for (const later of [7, 'later', null, {}, [7, null, [SUMMER], 'p_summer', {}]]) expect(packingLine(later), JSON.stringify(later)).toBe(PACKING)
    for (const entry of [{ label: 7 }, { kind: 'constructor' }, { kind: 'zone' }, { concept: '__proto__' }, { concept: 'no such shape' }, { concept: 'database', kind: 'cylinder' }]) expect(packingLine([{ from: SUMMER, ...entry }]), JSON.stringify(entry)).toBe(PACKING)
    for (const from of ['__proto__', 'constructor', 'p_winter', 7]) expect(packingLine([{ from, label: 'Crates' }]), String(from)).toBe(PACKING)
  })
})
