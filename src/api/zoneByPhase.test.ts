import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from '../model/defaults'
import type { ArchDocument, DiagramContent, LaterShape, NodeItem } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { describeDocument } from './outline'
import { garden, gardenMoved, SEASONS } from './testing/glasshouse'
import { drawnOtherwiseSaid } from './zoneByPhase'

/*
 * What the line of a zone says of later phases. The beds of the market garden stand at 0,0 and are 600 by 400
 * in the file; `gardenMoved` draws them at 2000,1200 and 1200 by 600 from summer on, and at 0,1200 from autumn on.
 */

const { summer: SUMMER, autumn: AUTUMN } = SEASONS
const BEDS = '  n_beds "Beds" [zone] at 0,0, size 600x400x2'
const BEDS_BY_PHASE = 'from p_summer on at 2000,1200 size 1200x600x2, from p_autumn on at 0,1200'

/** The line of the outline that begins with these words, its indent kept. */
const lineOf = (doc: ArchDocument, head: string): string | undefined => describeDocument(doc).split('\n').find((line) => line.trimStart().startsWith(head))

const bedsLine = (later: unknown): string | undefined => lineOf(gardenMoved(later), 'n_beds ')

describe('the line of a zone that a later phase draws elsewhere or in another size', () => {
  it('says, phase by phase, from which phase on the zone stands where and how large', () => {
    expect(lineOf(garden(), 'n_beds ')).toBe(BEDS)
    expect(lineOf(gardenMoved(), 'n_beds ')).toBe(`${BEDS}, ${BEDS_BY_PHASE}`)
  })

  it('says a place alone with no size and a size alone with no place, in the three measures that the phase draws', () => {
    expect(bedsLine([{ from: SUMMER, position: { x: 40, z: -60 } }])).toBe(`${BEDS}, from p_summer on at 40,-60`)
    expect(bedsLine([{ from: AUTUMN, size: { depth: 500.126 } }])).toBe(`${BEDS}, from p_autumn on size 600x500.13x2`)
  })

  it('says what is drawn: nothing for an entry that says where the zone stands already, and the place of the file where a phase brings the zone back to it', () => {
    expect(bedsLine([{ from: SUMMER, position: { x: 0, z: 0 }, size: { width: 600 } }])).toBe(BEDS)
    expect(bedsLine([{ from: SUMMER, position: { x: 40, z: -60 } }, { from: AUTUMN, position: { x: 0, z: 0 } }])).toBe(`${BEDS}, from p_summer on at 40,-60, from p_autumn on at 0,0`)
  })

  it('says nothing of a phase that does not draw the zone: before the phase that it comes in with, and from the phase that it is gone from', () => {
    const comesLate = gardenMoved()
    comesLate.nodes.n_beds.phase = AUTUMN
    expect(lineOf(comesLate, 'n_beds ')).toBe(`${BEDS}, comes in with p_autumn, from p_autumn on at 0,1200 size 1200x600x2`)
    const goesEarly = gardenMoved()
    goesEarly.nodes.n_beds.until = AUTUMN
    expect(lineOf(goesEarly, 'n_beds ')).toBe(`${BEDS}, gone from p_autumn, from p_summer on at 2000,1200 size 1200x600x2`)
  })

  it('says a zone of a diagram inside as it says one of the main diagram', () => {
    const doc = garden()
    const racks = createNode({ id: 'n_racks', layerId: 'l_floor', kind: 'zone', x: 0, z: 0, label: 'Racks', size: { width: 600, depth: 400 } })
    racks.later = [{ from: SUMMER, position: { x: 400, z: 0 } }]
    doc.diagrams = { g_shed: { id: 'g_shed', name: 'Shed', layers: [createLayer('Floor', 0, 'l_floor')], groundLayerId: 'l_floor', nodes: { n_racks: racks }, edges: {}, views: [] } }
    doc.nodes.n_packing.explodesTo = 'g_shed'
    expect(lineOf(doc, 'n_racks ')).toBe('    n_racks "Racks" [zone] at 0,0, size 600x400x2, from p_summer on at 400,0')
  })

  it('says nothing where the drawing has no phases, whatever memory holds of later phases', () => {
    const doc = gardenMoved()
    delete doc.phases
    expect(lineOf(doc, 'n_beds ')).toBe(BEDS)
  })
})

describe('the lines that say nothing of a later place', () => {
  /** A shape of the garden with what it says of a later phase: a place, a size, a name and another shape. */
  function saying(id: string, shape: NodeItem): ArchDocument {
    const doc = garden()
    doc.nodes[id] = { ...shape, id, later: [{ from: SUMMER, position: { x: 40, z: 40 }, size: { width: 300 }, label: 'Seeding', kind: 'cylinder' }] }
    return doc
  }

  it('say no later place and no later size of a box and of a sticky note: of what a later phase draws otherwise, the name and the sort alone', () => {
    const sowing = garden().nodes.n_sowing
    expect(lineOf(saying('n_sowing', sowing), 'n_sowing ')).toBe('  n_sowing "Sowing" [roundedBox] at -140,0, from p_summer on "Seeding" [cylinder]')
    const note = createNode({ id: 'n_memo', layerId: 'l_ground', kind: 'note', x: 300, z: 600, label: 'Water at dawn' })
    const plain = garden()
    plain.nodes.n_memo = note
    expect(lineOf(saying('n_memo', note), 'n_memo ')).toBe(`${lineOf(plain, 'n_memo ')}, from p_summer on [cylinder]`)
    expect(lineOf(plain, 'n_memo ')).toBe('  n_memo "Water at dawn" [note] at 300,600')
  })

  it('no line of the outline of any example gains the clause: no zone of an example is drawn otherwise by a later phase', () => {
    let zones = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const contents: DiagramContent[] = [doc, ...Object.values(doc.diagrams ?? {})]
      for (const zone of contents.flatMap((content) => Object.values(content.nodes)).filter((shape) => shape.kind === 'zone')) {
        zones++
        expect(drawnOtherwiseSaid(doc, zone), `${id} ${zone.id}`).toBeNull()
      }
    }
    expect(zones).toBeGreaterThan(20)
  })
})

describe('the clause of a shape by phase, asked of any shape', () => {
  it('answers a box as it answers a zone, with what the phase draws', () => {
    const doc = garden()
    doc.nodes.n_packing.later = [{ from: SUMMER, position: { x: 900, z: 300 } }]
    expect(drawnOtherwiseSaid(doc, doc.nodes.n_packing)).toBe('from p_summer on at 900,300')
    expect(drawnOtherwiseSaid(doc, doc.nodes.n_sowing)).toBeNull()
  })

  it('asks a shape that says nothing of later phases nothing beyond one look at what it says of them', () => {
    const doc = garden()
    let looks = 0
    Object.defineProperty(doc.nodes.n_beds, 'later', { get: () => (looks++, undefined) })
    Object.defineProperty(doc, 'phases', { get: () => expect.fail('the phases were read') })
    expect(drawnOtherwiseSaid(doc, doc.nodes.n_beds)).toBeNull()
    expect(looks).toBe(1)
  })
})

describe('the clause of a drawing that no reader of a file held', () => {
  const LINE_BREAK = String.fromCharCode(10)
  const TURNS_THE_TEXT = String.fromCharCode(0x202e)

  it('throws nothing and says nothing for a later that is no list and for entries that are none', () => {
    for (const later of [7, 'later', null, {}, [7, null, [SUMMER], 'p_summer', {}]]) expect(bedsLine(later), JSON.stringify(later)).toBe(BEDS)
    for (const from of ['__proto__', 'constructor', 'p_winter', 7]) expect(bedsLine([{ from, position: { x: 40, z: 40 } }]), String(from)).toBe(BEDS)
  })

  it('says no number that is not finite, nor one that is said as none once it is rounded: a place that is none says nothing, and a size is said only as the phase draws it', () => {
    for (const position of [{ x: Number.NaN, z: 40 }, { x: 40, z: Number('1e999') }, { x: '40', z: 40 }]) expect(bedsLine([{ from: SUMMER, position }])).toBe(BEDS)
    for (const width of [0, -1, Number.NaN, Number('1e999')]) expect(bedsLine([{ from: SUMMER, size: { width } }])!.slice(BEDS.length)).toMatch(/^(, from p_summer on size -?\d+(\.\d+)?x400x2)?$/)
    for (const nearTheEnd of [1e308, Number.MAX_VALUE]) {
      expect(bedsLine([{ from: SUMMER, size: { width: nearTheEnd } }]), String(nearTheEnd)).toBe(BEDS)
      expect(bedsLine([{ from: SUMMER, position: { x: nearTheEnd, z: -nearTheEnd } }]), String(nearTheEnd)).toBe(BEDS)
    }
    const doc = gardenMoved([{ from: SUMMER, size: { depth: 500 } }])
    doc.nodes.n_beds.position.x = Number.NaN
    expect(lineOf(doc, 'n_beds ')).toBe('  n_beds "Beds" [zone] at NaN,0, size 600x400x2, from p_summer on size 600x500x2')
  })

  it('says the id of a phase as the line of the phases says it, and no more of it', () => {
    for (const id of [`p_sum${LINE_BREAK}mer`, `p_${TURNS_THE_TEXT}summer`, 'constructor']) {
      const doc = gardenMoved([{ from: id, position: { x: 40, z: 40 } }])
      doc.phases![1].id = id
      const outline = describeDocument(doc)
      expect(outline).toContain(`Phases: p_spring "Spring", ${id} "Summer", p_autumn "Autumn"`)
      expect(outline).toContain(`${BEDS}, from ${id} on at 40,40\n`)
      expect(outline.split(id)).toHaveLength(3)
    }
  })

  it('reads each of 10,000 entries once a later phase, and says the one that names a phase', () => {
    let readings = 0
    const strays = Array.from({ length: 9_999 }, (_, index) => ({
      get from() {
        readings++
        return `p_none_${index}`
      },
      position: { x: index, z: index },
    }))
    const doc = gardenMoved([...strays, { from: AUTUMN, position: { x: 40, z: 40 } }])
    expect(drawnOtherwiseSaid(doc, doc.nodes.n_beds)).toBe('from p_autumn on at 40,40')
    expect(readings).toBe(strays.length * (doc.phases!.length - 1))
  })
})

describe('the room that the clause takes on a line', () => {
  /** A drawing of the most phases that a file holds, whose beds stand elsewhere and are another size from each later phase on, each number at its longest. */
  function mostPhases(idOf: (rank: number) => string): ArchDocument {
    const doc = garden()
    doc.phases = Array.from({ length: 12 }, (_, rank) => ({ id: idOf(rank), name: `Phase ${rank}` }))
    const far = (rank: number): number => (rank % 2 === 0 ? -999_999.99 : -999_999.98)
    const large = (rank: number): number => (rank % 2 === 0 ? 99_999.99 : 99_999.98)
    doc.nodes.n_beds.later = doc.phases.slice(1).map(({ id }, index): LaterShape => ({ from: id, position: { x: far(index), z: far(index) }, size: { width: large(index), depth: large(index), height: large(index) } }))
    return doc
  }
  const gain = (doc: ArchDocument): number => lineOf(doc, 'n_beds ')!.length - BEDS.length

  it('is 1,617 letters at the most with ids of the longest that a file holds, and 847 with ids as the app makes them', () => {
    const longest = mostPhases((rank) => `p_${String(rank).padStart(2, '0')}${'x'.repeat(76)}`)
    expect(longest.phases![1].id).toHaveLength(80)
    expect(drawnOtherwiseSaid(longest, longest.nodes.n_beds)!.split(', from ')).toHaveLength(11)
    expect(gain(longest)).toBe(2 + 11 * 145 + 10 * 2)
    expect(gain(mostPhases((rank) => `p_${String(rank).padStart(2, '0')}abcdef`))).toBe(2 + 11 * (145 - 80 + 10) + 10 * 2)
  })
})
