import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { drawableConcepts } from '../art/grammar'
import { registerShapeTheme, shapeThemes } from '../art/registry'
import { factoryFamilies } from '../ui/rail/families'
import { cloudMakers } from './cloudMakers'
import { contrast, resolveTextColor } from './colors'
import { BACKGROUNDS, conceptById, conceptLook, CONCEPTS, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { restyleNode } from './themes'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Threat modelling" (builtin/threat). Six are plain: an external entity, a process, three
 * small marks (an asset, a security control, a threat actor) and an attack step. In every icon set each is its
 * outline in its own colour, so a shape of a threat model holds its words whatever set the diagram uses. The
 * legend holds other shapes: a zone, which is a region in every icon set. None takes part when a diagram runs.
 */
/** A mark is a thin plate: it lies on the shape it marks. */
const MARK = { width: 56, depth: 28, height: 12 }
const SHAPES = [
  { id: 'threat-external-entity', name: 'External entity', label: 'External entity', kind: 'box', size: { width: 150, depth: 70 }, fill: '#667085' },
  { id: 'threat-process', name: 'Threat model process', label: 'Process', kind: 'ellipse', size: { width: 110, depth: 110 }, fill: '#45b6ff' },
  { id: 'threat-asset', name: 'Asset mark', label: 'A01', kind: 'box', size: MARK, fill: '#ffd23f' },
  { id: 'threat-control', name: 'Security control mark', label: 'C01', kind: 'box', size: MARK, fill: '#2fc55e' },
  { id: 'threat-actor', name: 'Threat actor mark', label: 'TA01', kind: 'box', size: MARK, fill: '#c92a2a' },
  { id: 'threat-step', name: 'Attack step', label: 'Step', kind: 'box', size: { width: 150, depth: 90 }, fill: '#dfe5ee' },
] as const
const LEGEND = { id: 'threat-legend', name: 'Threat model legend', label: 'Legend' } as const
const MARKS: readonly string[] = ['threat-asset', 'threat-control', 'threat-actor']
const PLAIN: readonly string[] = SHAPES.map((shape) => shape.id)
/** The seven in the order of their files: the legend stands after the marks it explains, before the attack step. */
const IDS: readonly string[] = [...PLAIN.slice(0, -1), LEGEND.id, ...PLAIN.slice(-1)]
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'threat')
const DRAWING = createDocument()
const placed = (id: string) => createNode({ concept: id, layerId: DRAWING.layers[0].id })
/** What a new shape of a concept does in a run. */
const runOf = (id: string) => resolveNodeFactory(DRAWING, placed(id))
/** A picture as a set would bring it for a concept. */
const PICTURE = '<svg viewBox="0 0 100 100" data-height="20"><rect x="2" y="2" width="96" height="96" fill="#825cf6" data-role="body"/></svg>'
/** A set the app does not have: Icon tiles stands in for whatever such a set would draw. */
const AWAY = 'x-nowhere'
const everySet = () => [...shapeThemes().map((set) => set.id), AWAY]

describe('the shapes of the pack "Threat modelling"', () => {
  it('are the files of the pack, in its order: External entity, Process, the marks of an asset, a security control and a threat actor, the legend, Attack step', () => {
    expect(pack()?.name).toBe('Threat modelling')
    expect(pack()?.shapes.map((shape) => shape.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('threat-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('come with a pack that says what it is, when to use it and how its seven shapes go together', () => {
    expect(pack()?.about).toBe('The shapes of a threat model: data flow diagrams with trust boundaries, process flow diagrams and attack trees.')
    expect(pack()?.use).toBe('To find what can go wrong in a system: where data crosses a trust boundary and how an attacker could reach a goal. For a freer drawing, see Architecture.')
    expect(pack()?.together).toBe('Lines join Processes and External entities and say what data flows. An Asset mark, a Security control mark and a Threat actor mark stand on the shape they mark; the Legend says what each means. An Attack step is one thing an attacker does.')
  })

  it('come in a pack that stays off the left bar and names no maker: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('threat')
  })

  it('stand in Architecture right after the shapes of the pack Data platforms, the last that came before them, each under its name and its label with the outline, the size and the colour its file says', () => {
    for (const { id, name, label, kind, size, fill } of SHAPES) expect(concept(id), id).toMatchObject({ name, label, group: 'Architecture', kind, size, style: { fill } })
    expect(concept(LEGEND.id)).toMatchObject({ ...LEGEND, group: 'Architecture', kind: 'zone' })
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id)
    expect(architecture.slice(architecture.indexOf('edelbyte-lake-table') + 1).slice(0, IDS.length)).toEqual(IDS)
  })

  it('are no shape of a family of the left bar: the pack stays off the bar, and no button of the bar holds one of the seven', () => {
    expect(factoryFamilies().flatMap((family) => family.concepts.map((spec) => spec.id)).filter((id) => IDS.includes(id))).toEqual([])
  })

  it('the words on a new plain shape stand out from its colour by 4.5 to 1 or more, on every one of the five backgrounds of a drawing', () => {
    expect(BACKGROUNDS).toHaveLength(5)
    for (const id of PLAIN) {
      const shape = placed(id)
      for (const { color } of BACKGROUNDS) expect(contrast(resolveTextColor(shape, color), shape.style.fill), `${id} on ${color}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('a new mark is a small chip that carries an id to be typed over: A01 an asset, C01 a security control, TA01 a threat actor, in yellow, green and red', () => {
    expect(MARKS.map((id) => placed(id).label)).toEqual(['A01', 'C01', 'TA01'])
    expect(MARKS.map((id) => placed(id).style.fill)).toEqual(['#ffd23f', '#2fc55e', '#c92a2a'])
    expect(MARKS.map((id) => concept(id).size)).toEqual(MARKS.map(() => expect.objectContaining(MARK)))
  })

  it('none takes part when a diagram runs: every file says so, and a run gives no work to any of the seven', () => {
    for (const shape of pack()?.shapes ?? []) expect(shape.run, shape.id).toEqual({ role: 'none' })
    for (const id of IDS) expect(runOf(id), id).toEqual({ ...runOf(IDS[0]), role: 'none' })
  })

  it('say a sign, a size or a plain outline in no file of a zone, and a sign in no file at all', () => {
    const legend = pack()?.shapes.find((shape) => shape.id === LEGEND.id)
    expect([legend?.plain, legend?.size, legend?.style]).toEqual([undefined, undefined, undefined])
    expect(IDS.filter((id) => concept(id).glyph !== undefined)).toEqual([])
  })

  it('are found by an agent that asks the catalogue, each among the first three by its whole name', () => {
    for (const id of IDS) expect(findConcepts(concept(id).name).slice(0, 3).map((one) => one.id), id).toContain(id)
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('A small threat model'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill, bold: node.style.bold }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(IDS.map((id) => concept(id).label))
  })
})

describe('the legend of a threat model', () => {
  it('is a region in every icon set and in a set the app does not have', () => {
    for (const theme of everySet()) {
      const look = conceptLook(concept(LEGEND.id), theme)
      expect({ kind: look.kind, art: look.art }, theme).toEqual({ kind: 'zone', art: undefined })
    }
  })
})

describe('a plain shape of a threat model', () => {
  it('is its outline in its colour and its size in every icon set, and in a set the app does not have', () => {
    for (const theme of everySet()) {
      for (const { id, kind, size, fill } of SHAPES) {
        const look = conceptLook(concept(id), theme)
        expect({ kind: look.kind, art: look.art, fill: look.style.fill }, `${id} in ${theme}`).toEqual({ kind, art: undefined, fill })
        expect(look.size, `${id} in ${theme}`).toMatchObject(size)
      }
    }
  })

  it('is its outline in a set that brings a picture of it', () => {
    const giveBack = registerShapeTheme({ id: 'x-drawn', name: 'Drawn', description: '' }, { 'threat-process': PICTURE, service: PICTURE })
    try {
      expect(conceptLook(concept('service'), 'x-drawn')).toMatchObject({ kind: 'art', art: 'x-drawn/service' })
      expect(conceptLook(concept('threat-process'), 'x-drawn')).toEqual(conceptLook(concept('threat-process'), 'classic'))
    } finally {
      giveBack()
    }
  })

  it('is left as it is when the diagram changes its icon set, and so is the legend', () => {
    const sets = shapeThemes().map((set) => set.id)
    for (const id of IDS) {
      for (const from of sets) {
        const node = createNode({ id: 'n', layerId: 'l', concept: id, theme: from })
        for (const to of sets) expect(restyleNode(node, from, to), `${id} from ${from} to ${to}`).toBe(node)
      }
    }
  })

  it('is none of the concepts that a set can draw', () => {
    expect(PLAIN.map((id) => concept(id).plain)).toEqual(PLAIN.map(() => true))
    expect(drawableConcepts().filter((spec) => spec.id.startsWith('threat-'))).toEqual([])
  })
})
