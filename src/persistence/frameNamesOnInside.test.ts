import { describe, expect, it } from 'vitest'
import { contentOf } from '../model/diagrams'
import { docAsOf, drawnBefore, inSeveralPhases, sortedForDelete, thereIn } from '../model/phases'
import type { ArchDocument, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/**
 * While a diagram inside is open, the document holds the diagrams that were left as frames of its trail,
 * and a frame says which diagram it is under `diagramId` and the shape that was opened under `viaNodeId`. Held
 * here: a diagram inside is told from a frame by where it stands, so a property of either name on a diagram
 * inside changes no reading of the phases; and a diagram inside keeps no property under those two names, from a
 * file or from memory.
 */

const PHASES = ['p_1', 'p_2'] as const
const INSIDE = ['g_yard', 'g_shed'] as const
const LAYERS = [{ id: 'l_1', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }]

/** A diagram inside of two shapes: the second comes in with the second phase. */
const inside = (id: string, name: string, first: string, second: string): Raw => ({
  id,
  name,
  layers: LAYERS,
  groundLayerId: 'l_1',
  nodes: {
    [first]: { layerId: 'l_1', kind: 'roundedBox', label: first, position: { x: 0, z: 0 } },
    [second]: { layerId: 'l_1', kind: 'roundedBox', label: second, position: { x: 300, z: 0 }, phase: 'p_2' },
  },
  edges: {},
  views: [],
})

/** A depot of two phases, written by hand: a yard and a shed, each with a diagram inside. */
function depot(): Raw {
  return handwritten({
    name: 'Depot',
    phases: [
      { id: 'p_1', name: 'Opening' },
      { id: 'p_2', name: 'Growth' },
    ],
    nodes: {
      yard: { layerId: 'l_1', kind: 'roundedBox', label: 'Yard', position: { x: 0, z: 0 }, explodesTo: 'g_yard' },
      shed: { layerId: 'l_1', kind: 'roundedBox', label: 'Shed', position: { x: 300, z: 0 }, explodesTo: 'g_shed' },
    },
    diagrams: { g_yard: inside('g_yard', 'Inside the yard', 'gate', 'scale'), g_shed: inside('g_shed', 'Inside the shed', 'bench', 'lathe') },
  })
}

/** The drawing with one of its diagrams inside open, as the store opens it: the main diagram is a frame of the trail. */
function opened(doc: ArchDocument, id: ID, via: ID): ArchDocument {
  return { ...doc, ...contentOf(doc.diagrams![id]), openDiagramId: id, trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: via }] }
}

/** Every reading of the phases that a stage, an export of a phase and a Delete under the later phase ask. */
function readings(doc: ArchDocument) {
  const shed = opened(doc, 'g_shed', 'shed')
  const bench = { nodes: ['bench'], edges: [] }
  return {
    there: PHASES.flatMap((phase) => [null, ...INSIDE].map((diagram) => [phase, diagram, thereIn(doc, phase, diagram)])),
    exported: PHASES.map((phase) => INSIDE.map((diagram) => Object.keys(docAsOf(doc, phase).diagrams![diagram].nodes))),
    shedOpen: PHASES.map((phase) => Object.keys(docAsOf(shed, phase).nodes)),
    before: drawnBefore(shed, 'p_2'),
    several: inSeveralPhases(shed, bench),
    deleted: sortedForDelete(shed, bench, 'p_2'),
  }
}

const plain = (): ArchDocument => parseDocument(depot()).doc

/** The values that a property of a frame's name was tried with: another diagram, no diagram, a number and true. */
const VALUES: [string, unknown][] = [
  ['the id of another diagram', 'g_shed'],
  ['a name of no diagram', 'nowhere'],
  ['a number', 7],
  ['true', true],
]

describe('the readings of the phases of a drawing without such a property', () => {
  it('each diagram inside holds its first shape as of the first phase and both as of the second', () => {
    const read = readings(plain())
    expect(read.exported).toEqual([
      [['gate'], ['bench']],
      [
        ['gate', 'scale'],
        ['bench', 'lathe'],
      ],
    ])
    expect(read.shedOpen).toEqual([['bench'], ['bench', 'lathe']])
    expect(read.several).toBe(true)
    expect(read.deleted).toEqual({ stay: { nodes: ['bench'], edges: [] }, go: { nodes: [], edges: [] } })
  })
})

describe('a diagram inside that bears a property under a name of a frame, laid in memory', () => {
  for (const name of ['diagramId', 'viaNodeId']) {
    for (const [said, value] of VALUES) {
      it(`${name} as ${said}: every reading of the phases is that of the drawing without it`, () => {
        const doc = plain()
        ;(doc.diagrams!.g_yard as unknown as Raw)[name] = value
        expect(readings(doc)).toEqual(readings(plain()))
      })
    }
  }

  it('on every diagram inside at once: the same readings', () => {
    const doc = plain()
    for (const id of INSIDE) Object.assign(doc.diagrams![id], { diagramId: 'nowhere', viaNodeId: 'yard' })
    expect(readings(doc)).toEqual(readings(plain()))
  })

  it('the frame of the trail is still read as the diagram that it says', () => {
    const shed = opened(plain(), 'g_shed', 'shed')
    expect(thereIn(shed, 'p_1', null).shapes).toEqual(['yard', 'shed'])
    expect(thereIn(shed, 'p_1', 'g_shed').shapes).toEqual(['bench'])
  })
})

describe('a diagram inside keeps no property under a name of a frame', () => {
  const written = serializeDocument(plain())
  /** What the reading of this drawing says that the reading of the drawing by hand does not. */
  const saidMore = (warnings: readonly string[]): string[] => {
    const standing = parseDocument(depot()).warnings
    expect(warnings).toHaveLength(standing.length + warnings.filter((sentence) => !standing.includes(sentence)).length)
    return warnings.filter((sentence) => !standing.includes(sentence))
  }

  for (const name of ['diagramId', 'viaNodeId']) {
    for (const [said, value] of VALUES) {
      it(`${name} as ${said} in a file: said ignored, not kept, the drawing reads and is written as without it`, () => {
        const raw = depot()
        at(raw, 'diagrams', 'g_yard')[name] = value
        const read = parseDocument(raw)
        expect(saidMore(read.warnings)).toEqual([`Ignored the unknown property "${name}" on a diagram inside a shape.`])
        expect(read.kept).toEqual([])
        expect(Object.hasOwn(read.doc.diagrams!.g_yard, name)).toBe(false)
        expect(read.doc).toEqual(plain())
        expect(readings(read.doc)).toEqual(readings(plain()))
        expect(serializeDocument(read.doc)).toBe(written)
      })

      it(`${name} as ${said} in memory: not written`, () => {
        const doc = plain()
        ;(doc.diagrams!.g_shed as unknown as Raw)[name] = value
        expect(serializeDocument(doc)).toBe(written)
      })
    }
  }

  it('a file that holds both after the known properties, beside a property that is kept: the two are said, the third stays', () => {
    const text = JSON.parse(written) as Raw
    Object.assign(at(text, 'diagrams', 'g_shed'), { diagramId: 'g_yard', tint: 'warm', viaNodeId: 'yard' })
    const read = parseDocument(JSON.stringify(text))
    expect(read.warnings).toEqual([
      'Ignored the unknown property "diagramId" on a diagram inside a shape.',
      'Ignored the unknown property "viaNodeId" on a diagram inside a shape.',
    ])
    expect(read.repairs).toBe(2)
    expect(read.kept).toEqual(['tint'])
    expect(readings(read.doc)).toEqual(readings(plain()))
    const again = JSON.parse(serializeDocument(read.doc)) as Raw
    expect(Object.keys(at(again, 'diagrams', 'g_shed')).filter((key) => ['diagramId', 'viaNodeId', 'tint'].includes(key))).toEqual(['tint'])
    expect(at(again, 'diagrams', 'g_shed').tint).toBe('warm')
    expect(serializeDocument(parseDocument(again).doc)).toBe(serializeDocument(read.doc))
  })

  it('a saved view of a diagram inside keeps a property of either name, and no reading of the phases asks it', () => {
    const raw = depot()
    at(raw, 'diagrams', 'g_yard').views = [{ id: 'v_1', name: 'Gate', pose: { position: [0, 500, 400], target: [0, 0, 0], projection: 'perspective', zoom: 1 }, diagramId: 'g_shed', viaNodeId: 'shed' }]
    const read = parseDocument(raw)
    const control = depot()
    at(control, 'diagrams', 'g_yard').views = [{ id: 'v_1', name: 'Gate', pose: { position: [0, 500, 400], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }]
    const without = parseDocument(control)
    expect(read.warnings).toEqual(without.warnings)
    expect(read.kept).toEqual(['diagramId', 'viaNodeId'])
    expect(readings(read.doc)).toEqual(readings(without.doc))
  })
})
