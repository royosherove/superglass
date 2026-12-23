import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { fillBox } from '../art/flatten'
import { drawableConcepts } from '../art/grammar'
import { markOf } from '../art/mark'
import { artworkFor, registerShapeTheme, shapeThemes } from '../art/registry'
import { factoryFamilies } from '../ui/rail/families'
import { checkScenario, readFactory, simulate } from '../factory/engine'
import { scenario, story } from '../factory/engine/testkit'
import { cloudMakers } from './cloudMakers'
import { contrast, inkFor, resolveStroke, resolveTextColor } from './colors'
import { BACKGROUNDS, conceptById, conceptLook, CONCEPTS, createDocument, createEdge, createNode, KINDS, nodeLabelPlacement, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { callKind, CONCEPT_DEFAULTS, defaultLinkRole, factsFor, nodeFactoryDefaults, resolveNodeFactory } from './factory'
import { kindsFor } from './putIn'
import { restyleNode } from './themes'
import { parseDocument, serializeDocument } from './validate'

/**
 * The shapes of the pack "Incident response" (builtin/incident). The Incident, what went wrong, is a slab in the red of the
 * Threat actor mark with a broken tile on its face. Evidence, something kept as proof, is a slab in a paper grey with a tag on
 * its face. Each is the pack's own picture of it in every icon set, its name under it. One is a zone, a region in every icon
 * set: the Response phase, a thin whole line in teal with a faint wash of it, never dashed, since dashes are the Trust
 * boundary's. None of these three takes part when a diagram runs. The fourth does: the Response action, a step that changes the
 * system, a rounded slab in a darker teal with a wrench on its face, the pack's own picture likewise. It is like a Human step
 * and says no run of its own, so it runs as a Human step runs and is offered what a Human step is offered.
 */
const SHAPES = [
  { id: 'incident-case', name: 'Incident', kind: 'box', size: { width: 150, depth: 90 }, fill: '#c92a2a' },
  { id: 'incident-evidence', name: 'Evidence', kind: 'box', size: { width: 150, depth: 70 }, fill: '#e9e5dc' },
] as const
const PHASE = { id: 'incident-phase', name: 'Response phase', label: 'Response phase' } as const
const ACTION = { id: 'incident-action', name: 'Response action', label: 'Action', kind: 'roundedBox', fill: '#0f766e', picture: 'incident/incident-action' } as const
/** The shape that a Response action is like. */
const HUMAN = 'human-step'
const FRAME = { fill: '#0e9488', stroke: '#0e9488', opacity: 0.06, strokeWidth: 1 } as const
/** The three whose file says plain: no icon set draws them, and each is the picture of its own pack with one mark on its face. */
const PLAIN: readonly string[] = [...SHAPES.map((shape) => shape.id), ACTION.id]
/** The four in the order of their files: what went wrong, the parts of the response, a step that changes the system, what is kept. */
const IDS: readonly string[] = ['incident-case', PHASE.id, ACTION.id, 'incident-evidence']
/** The three that take no part when a diagram runs. */
const STAND_STILL: readonly string[] = IDS.filter((id) => id !== ACTION.id)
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
  it('are the four files of the pack, in its order: Incident, Response phase, Response action, Evidence', () => {
    expect(pack()?.name).toBe('Incident response')
    expect(pack()?.shapes.map((shape) => shape.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('incident-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('bring a small file whose three sentences are held to the letter: about, use and together', () => {
    expect(pack()?.about).toBe('The shapes of an incident response playbook: what went wrong, the parts of the response, the actions and the evidence.')
    expect(pack()?.use).toBe('To draw how a team answers a security incident and to walk it in an exercise. The steps, forks, signals and people are shapes of the other packs.')
    expect(pack()?.together).toBe('An Incident stands before the first Response phase, and the phases follow in a row. A Response action is a step that changes the system. Evidence is what is kept. A STRIDE mark of Threat modelling, grouped with an Incident, says its kind.')
  })

  it('come in a pack that stays off the left bar and names no maker: it says no notice', () => {
    expect([pack()?.bar, pack()?.notice]).toEqual([false, undefined])
    expect(cloudMakers().map((maker) => maker.id)).not.toContain('incident')
  })

  it('stand in Architecture right after the shapes of the pack Threat modelling, the last that came before them, each under its name, which is its label, with the outline, the size and the colour its file says; the Response action under the label Action', () => {
    for (const { id, name, kind, size, fill } of SHAPES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, size, style: { fill } })
    expect(concept(ACTION.id)).toMatchObject({ name: ACTION.name, label: ACTION.label, group: 'Architecture', kind: ACTION.kind, style: { fill: ACTION.fill } })
    expect(concept(PHASE.id)).toMatchObject({ ...PHASE, group: 'Architecture', kind: 'zone', style: FRAME })
    const architecture = CONCEPTS.filter((spec) => spec.group === 'Architecture').map((spec) => spec.id)
    expect(architecture.slice(architecture.indexOf('threat-step') + 1).slice(0, IDS.length)).toEqual(IDS)
  })

  it('are no shape of a family of the left bar: the pack stays off the bar, and no button of the bar holds one of the four', () => {
    expect(factoryFamilies().flatMap((family) => family.concepts.map((spec) => spec.id)).filter((id) => IDS.includes(id))).toEqual([])
  })

  it('an Incident wears the red of the Threat actor mark, and Evidence a grey that no shape of Threat modelling wears', () => {
    const ofThreats = CONCEPTS.filter((spec) => spec.id.startsWith('threat-')).map((spec) => spec.style?.fill)
    expect(placed('incident-case').style.fill).toBe(concept('threat-actor').style?.fill)
    expect(ofThreats).not.toContain(placed('incident-evidence').style.fill)
  })

  it('three take no part when a diagram runs: the file of each says so, and a run gives no work to any of the three', () => {
    expect(pack()?.shapes).toHaveLength(4)
    for (const shape of pack()?.shapes ?? []) if (shape.id !== ACTION.id) expect(shape.run, shape.id).toEqual({ role: 'none' })
    for (const id of STAND_STILL) expect(runOf(id), id).toEqual({ ...runOf(IDS[0]), role: 'none' })
  })

  it('say a size or a plain outline in no file of a zone, a picture and a sign in no file at all, and no everyday word; the Response action says no size', () => {
    expect(pack()?.shapes.find((shape) => shape.id === ACTION.id)?.size).toBeUndefined()
    const phase = pack()?.shapes.find((shape) => shape.id === PHASE.id)
    expect([phase?.plain, phase?.size, phase?.style]).toEqual([undefined, undefined, FRAME])
    expect(IDS.filter((id) => concept(id).glyph !== undefined || concept(id).words !== undefined)).toEqual([])
  })

  it('are found by an agent that asks the catalogue, each among the first three found by its whole name', () => {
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

  it('is offered by "Put in…" among the first kinds for an Incident, an Evidence or a Response action, and under "more" for a shape of another pack', () => {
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
  it('is what it is in every other set in a set that brings a picture of it: the set draws none of the pack', () => {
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

describe('a slab that the pack draws itself', () => {
  it.each(SHAPES)('$name is the picture of its own pack in every icon set and in a set the app does not have: the box of its file in its colour and its size', ({ id, name, size, fill }) => {
    const look = { kind: 'art', art: `incident/${id}`, fill, size: { ...size, height: KINDS.box.size.height } }
    for (const theme of everySet()) {
      const found = conceptLook(concept(id), theme)
      expect({ kind: found.kind, art: found.art, fill: found.style.fill, size: found.size }, theme).toEqual(look)
    }
    expect(placed(id)).toMatchObject({ kind: 'art', art: look.art, concept: id, label: name, size: look.size, style: { fill } })
  })
})

describe('a picture of the pack', () => {
  it.each(PLAIN)('of %s shows one mark in the middle of its face, no wider than a third of it, that stands out from its colour by 4.5 to 1 or more', (id) => {
    const shape = placed(id)
    const picture = artworkFor(shape)
    expect(picture?.elements.map((element) => element.role)).toEqual(['body', 'mark'])
    const mark = markOf(shape, picture)
    const box = fillBox(mark!.elements[0].tag, mark!.elements[0].geometry)!
    expect([box.x + box.width / 2, box.y + box.height / 2].map(Math.round)).toEqual([shape.size.width / 2, shape.size.depth / 2])
    expect(box.width).toBeLessThanOrEqual(shape.size.width / 3)
    expect(box.height).toBeGreaterThanOrEqual(shape.size.depth / 2)
    expect(contrast(mark!.colour, shape.style.fill)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(PLAIN)('of %s has its name under it, where a Human step has its name, in the ink of the canvas', (id) => {
    expect([nodeLabelPlacement(placed(id)), nodeLabelPlacement(placed(HUMAN))]).toEqual(['below', 'below'])
    expect(BACKGROUNDS).toHaveLength(5)
    for (const { color } of BACKGROUNDS) expect(resolveTextColor(placed(id), color), color).toBe(inkFor(color))
  })

  it('is drawn once: no two shapes of the pack wear the same mark', () => {
    const marks = PLAIN.map((id) => JSON.stringify(markOf(placed(id), artworkFor(placed(id)))?.elements[0].geometry))
    expect(new Set(marks).size).toBe(PLAIN.length)
  })
})

/** A trigger, one step of the concept asked, and a place where the work ends: the same ids whatever the step is. */
function smallDrawing(step: string) {
  const doc = createDocument('One step')
  const layerId = doc.groundLayerId
  const shapes = [createNode({ id: 'start', concept: 'manual-run', layerId, x: 0, z: 0 }), createNode({ id: 'step', concept: step, layerId, x: 300, z: 0 }), createNode({ id: 'after', concept: 'step', layerId, x: 600, z: 0 })]
  for (const shape of shapes) doc.nodes[shape.id] = shape
  for (const [id, source, target] of [['in', 'start', 'step'], ['out', 'step', 'after']]) doc.edges[id] = createEdge({ id, source, target })
  return doc
}

/** What the engine answers for the small drawing: what it says before a run, every piece of work with its end, every span, and what each shape came to. */
function answersOf(step: string, hour: number) {
  const doc = smallDrawing(step)
  const graph = readFactory(doc)
  const asked = scenario({ starts: [{ at: { node: 'start' }, when: 0, count: 3, kind: 'task' }], clock: { hour } })
  const run = simulate(graph, asked)
  return {
    says: checkScenario(graph, asked),
    work: run.items.map((item) => ({ fate: item.fate, born: item.born, ended: item.ended })),
    stories: run.items.map((item) => story(run, item.id)),
    stations: run.stations,
    roles: Object.values(doc.edges).map((edge) => defaultLinkRole(doc, edge)),
  }
}

describe('a Response action', () => {
  it('is the picture of its own pack at the size of a rounded box under the label Action, in a teal darker than the line of the Response phase and in no colour of a Human step', () => {
    const action = placed(ACTION.id)
    expect(action).toMatchObject({ kind: 'art', art: ACTION.picture, concept: ACTION.id, label: ACTION.label, size: KINDS.roundedBox.size, style: { fill: ACTION.fill } })
    expect(contrast(ACTION.fill, '#ffffff')).toBeGreaterThan(contrast(FRAME.stroke, '#ffffff'))
    expect([placed(HUMAN).style.fill, concept(HUMAN).style?.fill]).not.toContain(action.style.fill)
  })

  it('is that picture in its colour and its size in every icon set, and in a set the app does not have', () => {
    for (const theme of everySet()) {
      const look = conceptLook(concept(ACTION.id), theme)
      expect({ kind: look.kind, art: look.art, fill: look.style.fill, size: look.size }, theme).toEqual({ kind: 'art', art: ACTION.picture, fill: ACTION.fill, size: KINDS.roundedBox.size })
    }
  })

  it('says in its file that it is like a Human step and says no run of its own: no row of the table of runs is its', () => {
    const file = pack()?.shapes.find((shape) => shape.id === ACTION.id)
    expect([file?.like, file?.run]).toEqual([HUMAN, undefined])
    expect(concept(ACTION.id).like).toBe(HUMAN)
    expect(Object.hasOwn(CONCEPT_DEFAULTS, ACTION.id)).toBe(false)
  })

  it('takes part in a run exactly as a Human step: a person does it, one at a time, in office hours, with the same call into it', () => {
    expect(runOf(ACTION.id)).toEqual(runOf(HUMAN))
    expect(runOf(ACTION.id)).toMatchObject({ role: 'work', by: 'person', workers: 1, hours: 'office' })
    expect(nodeFactoryDefaults(DRAWING, placed(ACTION.id))).toEqual(nodeFactoryDefaults(DRAWING, placed(HUMAN)))
    expect(callKind(DRAWING, placed(ACTION.id))).toBe(callKind(DRAWING, placed(HUMAN)))
  })

  it.each([['inside office hours, at nine', 9], ['after office hours, at six in the evening', 18]])('gets the same answers of the engine as a Human step for one small drawing with each, begun %s', (_when, hour) => {
    const action = answersOf(ACTION.id, hour)
    expect(action).toEqual(answersOf(HUMAN, hour))
    expect(action.work.map((item) => item.fate)).toEqual(['done', 'done', 'done'])
    expect(action.stories[0]).toContain('work step')
  })

  it('is offered what a Human step is offered, Status and Notes among it', () => {
    const offered = factsFor(placed(ACTION.id))
    expect(offered).toEqual(factsFor(placed(HUMAN)))
    expect(offered.map((fact) => fact.label)).toEqual(expect.arrayContaining(['Status', 'Notes']))
  })
})
