import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { drawableConcepts } from '../art/grammar'
import { registerShapeTheme, shapeThemes } from '../art/registry'
import { factoryFamilies } from '../ui/rail/families'
import { cloudMakers } from './cloudMakers'
import { contrast, inkFor, resolveStroke, resolveTextColor } from './colors'
import { BACKGROUNDS, conceptById, conceptLook, CONCEPTS, createDocument, createNode, KINDS, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { kindsFor } from './putIn'
import { restyleNode } from './themes'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Incident response" (builtin/incident). Two are plain: the Incident, what went wrong, in the red of the
 * Threat actor mark, and Evidence, something kept as proof, in a paper grey. In every icon set each is its outline in its own
 * colour. One is a zone, a region in every icon set: the Response phase, a thin whole line in teal with a faint wash of it,
 * never dashed, since dashes are the Trust boundary's. None takes part when a diagram runs.
 */
const SHAPES = [
  { id: 'incident-case', name: 'Incident', kind: 'box', size: { width: 150, depth: 90 }, fill: '#c92a2a' },
  { id: 'incident-evidence', name: 'Evidence', kind: 'box', size: { width: 150, depth: 70 }, fill: '#e9e5dc' },
] as const
const PHASE = { id: 'incident-phase', name: 'Response phase', label: 'Response phase' } as const
const FRAME = { fill: '#0e9488', stroke: '#0e9488', opacity: 0.06, strokeWidth: 1 } as const
const PLAIN: readonly string[] = SHAPES.map((shape) => shape.id)
/** The three in the order of their files: what went wrong, the parts of the response, what is kept. */
const IDS: readonly string[] = ['incident-case', PHASE.id, 'incident-evidence']
const concept = (id: string): ConceptSpec => conceptById(id)!
const pack = () => SHIPPED_PACKS.find((taken) => taken.id === 'incident')
const DRAWING = createDocument()
const placed = (id: string) => createNode({ concept: id, layerId: DRAWING.layers[0].id })
/** What a new shape of a concept does in a run. */
const runOf = (id: string) => resolveNodeFactory(DRAWING, placed(id))
/** A picture as a set would bring it for a concept. */
const PICTURE = '<svg viewBox="0 0 100 100" data-height="20"><rect x="2" y="2" width="96" height="96" fill="#825cf6" data-role="body"/></svg>'
/** A set the app does not have: Icon tiles stands in for whatever such a set would draw. */
const AWAY = 'x-nowhere'
const everySet = () => [...shapeThemes().map((set) => set.id), AWAY]

describe('the shapes of the pack "Incident response"', () => {
  it('are the three files of the pack, in its order: Incident, Response phase, Evidence', () => {
    expect(pack()?.name).toBe('Incident response')
    expect(pack()?.shapes.map((shape) => shape.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('incident-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('bring a small file whose three sentences are held to the letter: about, use and together', () => {
    expect(pack()?.about).toBe('The shapes of an incident response playbook: what went wrong, the parts of the response and the evidence.')
    expect(pack()?.use).toBe('To draw how a team answers a security incident and to walk it in an exercise. The steps, forks, signals and people are shapes of the other packs.')
    expect(pack()?.together).toBe('An Incident stands before the first Response phase, and the phases follow in a row. Evidence is what is kept. A STRIDE mark of Threat modelling, grouped with an Incident, says its kind.')
  })

  it('come in a pack that stays off the left bar and names no maker: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('incident')
  })

  it('stand in Architecture right after the shapes of the pack Threat modelling, the last that came before them, each under its name, which is its label, with the outline, the size and the colour its file says', () => {
    for (const { id, name, kind, size, fill } of SHAPES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, size, style: { fill } })
    expect(concept(PHASE.id)).toMatchObject({ ...PHASE, group: 'Architecture', kind: 'zone', style: FRAME })
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id)
    expect(architecture.slice(architecture.indexOf('threat-step') + 1).slice(0, IDS.length)).toEqual(IDS)
  })

  it('are no shape of a family of the left bar: the pack stays off the bar, and no button of the bar holds one of the three', () => {
    expect(factoryFamilies().flatMap((family) => family.concepts.map((spec) => spec.id)).filter((id) => IDS.includes(id))).toEqual([])
  })

  it('the words on a new Incident and on a new Evidence stand out from its colour by 4.5 to 1 or more, on every one of the five backgrounds of a drawing', () => {
    expect(BACKGROUNDS).toHaveLength(5)
    for (const id of PLAIN) {
      const shape = placed(id)
      for (const { color } of BACKGROUNDS) expect(contrast(resolveTextColor(shape, color), shape.style.fill), `${id} on ${color}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('an Incident wears the red of the Threat actor mark, and Evidence a grey that no shape of Threat modelling wears', () => {
    const ofThreats = CONCEPTS.filter((spec) => spec.id.startsWith('threat-')).map((spec) => spec.style?.fill)
    expect(placed('incident-case').style.fill).toBe(concept('threat-actor').style?.fill)
    expect(ofThreats).not.toContain(placed('incident-evidence').style.fill)
  })

  it('none takes part when a diagram runs: every file says so, and a run gives no work to any of the three', () => {
    expect(pack()?.shapes).toHaveLength(3)
    for (const shape of pack()?.shapes ?? []) expect(shape.run, shape.id).toEqual({ role: 'none' })
    for (const id of IDS) expect(runOf(id), id).toEqual({ ...runOf(IDS[0]), role: 'none' })
  })

  it('say a size or a plain outline in no file of a zone, a picture and a sign in no file at all, and no everyday word', () => {
    const phase = pack()?.shapes.find((shape) => shape.id === PHASE.id)
    expect([phase?.plain, phase?.size, phase?.style]).toEqual([undefined, undefined, FRAME])
    expect(IDS.filter((id) => concept(id).glyph !== undefined || concept(id).words !== undefined)).toEqual([])
  })

  it('are found by an agent that asks the catalogue, each among the first three by its whole name', () => {
    for (const id of IDS) expect(findConcepts(concept(id).name).slice(0, 3).map((one) => one.id), id).toContain(id)
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('A small playbook'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill, bold: node.style.bold, stroke: node.style.stroke, dash: node.style.dash, strokeWidth: node.style.strokeWidth }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(IDS.map((id) => concept(id).label))
  })
})

describe('the Response phase', () => {
  it('is a new zone with a thin whole line in teal and a faint wash of that teal, never dashed, its name bold at its corner in the ink of the canvas', () => {
    const frame = placed(PHASE.id)
    expect(frame).toMatchObject({ kind: 'zone', concept: PHASE.id, label: PHASE.label, size: KINDS.zone.size, style: { ...FRAME, bold: true, textColor: 'auto' } })
    expect(frame.style.dash).toBeUndefined()
    expect(frame.style.strokeWidth).toBeLessThan(KINDS.zone.style.strokeWidth!)
    for (const { color } of BACKGROUNDS) expect(resolveTextColor(frame, color), color).toBe(inkFor(color))
  })

  it('has a line that stands out from each of the five backgrounds of a drawing by 3 to 1 or more', () => {
    const frame = placed(PHASE.id)
    for (const { color } of BACKGROUNDS) expect(contrast(resolveStroke(frame, color), color), color).toBeGreaterThanOrEqual(3)
  })

  it('has a wash so faint that two phases, one inside another, lay less colour than one usual zone', () => {
    expect(1 - (1 - FRAME.opacity) ** 2).toBeLessThan(KINDS.zone.style.opacity!)
  })

  it('is a region in every icon set and in a set the app does not have', () => {
    for (const theme of everySet()) {
      const look = conceptLook(concept(PHASE.id), theme)
      expect({ kind: look.kind, art: look.art }, theme).toEqual({ kind: 'zone', art: undefined })
    }
  })

  it('is offered by "Put in…" among the first kinds for an Incident or an Evidence, and under "more" for a shape of another pack', () => {
    const doc = createDocument()
    const put = (id: string, x: number) => {
      const node = createNode({ concept: id, layerId: doc.layers[0].id, x, z: 0 })
      doc.nodes[node.id] = node
      return node.id
    }
    const labels = (rows: ReadonlyArray<{ kind: { label: string } }>): string[] => rows.map((row) => row.kind.label)
    for (const id of PLAIN) expect(labels(kindsFor(doc, [put(id, 0)]).first), id).toContain(PHASE.label)
    const other = kindsFor(doc, [put('service', 400)])
    expect([labels(other.first).includes(PHASE.label), labels(other.more).includes(PHASE.label)]).toEqual([false, true])
  })
})

describe('a plain shape of an incident response', () => {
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
    const giveBack = registerShapeTheme({ id: 'x-drawn', name: 'Drawn', description: '' }, { 'incident-case': PICTURE, service: PICTURE })
    try {
      expect(conceptLook(concept('service'), 'x-drawn')).toMatchObject({ kind: 'art', art: 'x-drawn/service' })
      expect(conceptLook(concept('incident-case'), 'x-drawn')).toEqual(conceptLook(concept('incident-case'), 'classic'))
    } finally {
      giveBack()
    }
  })

  it('is left as it is when the diagram changes its icon set, and so is the Response phase', () => {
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
    expect(drawableConcepts().filter((spec) => spec.id.startsWith('incident-'))).toEqual([])
  })
})
