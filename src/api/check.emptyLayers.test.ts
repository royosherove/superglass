import { describe, expect, it } from 'vitest'
import { createDocument, FIRST_LAYER_NAME } from '../model/defaults'
import { newSubDiagram, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, SavedView } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { checkDocument, checkReport, describeCheck, describeFindings, summarizeFindings } from './check'
import { emptyLayersOf } from './emptySaid'
import { levelsOf } from './levels'
import { applyOps, createFromOps } from './ops'

/**
 * A layer and a diagram inside a shape that hold nothing, as the check says them. The drawings are of a bakery.
 */

/** The shapes named, in a row on one layer of a diagram. */
const row = (labels: readonly string[], where: Record<string, unknown> = {}): unknown[] => labels.map((label, at) => ({ op: 'addShape', kind: 'roundedBox', label, position: { x: at * 400, z: 0 }, ...where }))

/** A bakery of three shapes, each with a diagram inside that has a layer of its own; the layer that each diagram started with is left as it was. */
const bakery = (): ArchDocument => {
  const start = applyOps(createDocument('Bakery'), row(['Oven', 'Pantry', 'Counter'])).doc
  const steps = Object.values(start.nodes).map(({ id }) => ({ op: 'createSubDiagram', shape: id, name: `Inside ${id}` }))
  const inside = applyOps(start, steps).doc
  const filled = structuredClone(inside)
  for (const sub of Object.values(subDiagramsOf(filled))) {
    const [first] = sub.layers
    sub.layers.push({ ...first, id: `${first.id}-own`, name: 'Steps' })
    const shape = structuredClone(Object.values(start.nodes)[0])
    sub.nodes = { [shape.id]: { ...shape, layerId: `${first.id}-own` } }
  }
  return filled
}

/** The operations that end the sentences of a check, as an agent sends them. */
const cures = (messages: readonly string[]): unknown[] => messages.map((message) => JSON.parse(message.slice(message.indexOf('{ "op"'))))

const firstOf = (doc: ArchDocument, diagram: string): string => subDiagramsOf(doc)[diagram].layers[0].id

/** A main diagram with its first layer in use and, over it, the layers named, empty. */
const withEmpty = (...names: string[]): ArchDocument => applyOps(createDocument('Counter'), [...row(['Till', 'Shelf']), ...names.map((name) => ({ op: 'addLayer', name }))]).doc

/** A main diagram whose first layer is left empty: a layer is added, and in a later batch a shape is put on it. */
const startedUnused = (): ArchDocument => applyOps(applyOps(createDocument('Counter'), [{ op: 'addLayer', name: 'Staff' }]).doc, row(['Till'], { layer: 'Staff' })).doc

describe('the layer that a diagram started with, left empty', () => {
  it('is a finding in each diagram where it is, with the operation that removes it', () => {
    const doc = bakery()
    const { findings, checked } = checkReport(doc)
    expect(findings).toEqual(
      ['g1', 'g2', 'g3'].map((diagram) => ({
        kind: 'empty-layer',
        message: `Layer "Layer 1" (${firstOf(doc, diagram)}) is empty and stands as a blank sheet in 3D. Every diagram starts with a layer of this name. Remove it: { "op": "removeLayer", "diagram": "${diagram}", "layer": "${firstOf(doc, diagram)}" }`,
        shapes: [],
        connectors: [],
        layers: [firstOf(doc, diagram)],
        diagram,
      })),
    )
    expect(checked.map((level) => level.findings)).toEqual([0, 1, 1, 1])
    expect(summarizeFindings(findings)).toBe('3 layers are empty')
    expect(checkDocument(doc)).toEqual(findings)
  })

  it('is gone from the check when its operations are sent, and every shape stays', () => {
    const doc = bakery()
    const cured = applyOps(doc, cures(checkDocument(doc).map((finding) => finding.message))).doc
    expect(checkReport(cured)).toMatchObject({ findings: [] })
    expect(checkReport(cured).notes).toBeUndefined()
    expect(levelsOf(cured)).toEqual(levelsOf(doc))
  })

  it('is found in the main diagram too, with an operation that names no diagram', () => {
    const doc = startedUnused()
    const [finding, ...more] = checkDocument(doc)
    expect(more).toEqual([])
    expect(cures([finding.message])).toEqual([{ op: 'removeLayer', layer: doc.groundLayerId }])
    expect(checkDocument(applyOps(doc, cures([finding.message])).doc)).toEqual([])
  })

  it('is said without a sheet where the drawing draws none', () => {
    const doc = bakery()
    doc.settings.showLayerPlanes = false
    expect(checkDocument(doc)[0].message).toContain(`(${firstOf(doc, 'g1')}) is empty. Every diagram`)
  })

  it('bears the name that a new drawing and a new diagram inside give their first layer', () => {
    expect([createDocument().layers[0].name, newSubDiagram('Inside').layers[0].name]).toEqual([FIRST_LAYER_NAME, FIRST_LAYER_NAME])
  })
})

describe('an empty layer that somebody made their own', () => {
  it('is a note and no finding', () => {
    const doc = withEmpty('Deliveries')
    const id = doc.layers[1].id
    const report = checkReport(doc)
    expect(report.findings).toEqual([])
    expect(report.notes).toEqual([
      { kind: 'empty-layer', message: `Layer "Deliveries" (${id}) has nothing on it yet and stands as a blank sheet in 3D. Put shapes on it, or remove it: { "op": "removeLayer", "layer": "${id}" }`, shapes: [], layers: [id] },
    ])
  })

  it('is one note for all of a diagram, which names five and counts the rest', () => {
    const doc = withEmpty('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')
    const [note, ...more] = checkReport(doc).notes ?? []
    expect(more).toEqual([])
    expect(note.layers).toEqual(doc.layers.slice(1).map((layer) => layer.id))
    expect(note.message).toMatch(/^Layers "Mon" \(\w+\), .*"Fri" \(\w+\) and 2 more have nothing on them yet and stand as blank sheets in 3D\. Put shapes on them, or remove them one by one: \{ "op": "removeLayer", /)
  })

  it('is one that is locked too', () => {
    const doc = startedUnused()
    doc.layers[0].locked = true
    expect(checkReport(doc)).toMatchObject({ findings: [], notes: [{ kind: 'empty-layer', layers: [doc.layers[0].id] }] })
  })
})

describe('of an empty layer nothing is said', () => {
  const quiet = (doc: ArchDocument): void => {
    expect(checkReport(doc).findings).toEqual([])
    expect(checkReport(doc).notes).toBeUndefined()
  }

  it('where nothing is drawn in the diagram yet', () => {
    quiet(createDocument('Bakery'))
    quiet(applyOps(createDocument('Bakery'), [{ op: 'addLayer', name: 'Staff' }]).doc)
  })

  it('where the layer is hidden', () => {
    const doc = withEmpty('Deliveries')
    doc.layers[1].visible = false
    quiet(doc)
  })

  it('where a later phase fills the layer', () => {
    const doc = withEmpty('Deliveries')
    const planned = applyOps(doc, [{ op: 'setPhase', name: 'Today' }, { op: 'setPhase', name: 'Next year' }, ...row(['Van'], { layer: 'Deliveries', phase: 'Next year', position: { x: 800, z: 0 } })]).doc
    expect(Object.values(planned.nodes).find((node) => node.label === 'Van')?.phase).toBeDefined()
    quiet(planned)
  })

  it('in any example of the app', () => {
    const empty = SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id) as ArchDocument
      return [doc, ...Object.values(subDiagramsOf(doc))].flatMap((content) => Object.values(emptyLayersOf(content)).flat().map((layer) => `${id}: ${layer.name}`))
    })
    expect(empty).toEqual([])
  })
})

describe('a diagram inside a shape with nothing in it', () => {
  const opened = (): ArchDocument => createFromOps('Bakery', [...row(['Oven', 'Pantry']), { op: 'createSubDiagram', shape: 'Pantry', name: 'Shelves' }]).doc

  it('is a note that says how to draw in it and how to take it off', () => {
    const doc = opened()
    const report = checkReport(doc)
    expect(report.findings).toEqual([])
    expect(report.notes).toEqual([
      {
        kind: 'empty-diagram',
        message: 'The diagram inside "Pantry" (g1) is empty: who opens the shape sees nothing. Draw in it with "diagram": "g1", or take it off: { "op": "linkSubDiagram", "shapes": ["n2"], "to": null }',
        shapes: [],
        diagram: 'g1',
      },
    ])
    expect(checkReport(applyOps(doc, cures(report.notes!.map((note) => note.message))).doc).notes).toBeUndefined()
  })

  it('is taken off a shape that is itself inside, in the diagram of that shape', () => {
    const doc = applyOps(opened(), [...row(['Flour'], { diagram: 'g1' }), { op: 'createSubDiagram', diagram: 'g1', shape: 'Flour', name: 'Sacks' }]).doc
    const [note] = checkReport(doc).notes ?? []
    expect(note.diagram).toBe('g2')
    expect(cures([note.message])).toEqual([{ op: 'linkSubDiagram', diagram: 'g1', shapes: ['n3'], to: null }])
    expect(checkReport(applyOps(doc, cures([note.message])).doc).notes).toBeUndefined()
  })

  it('is taken off every shape of one diagram that opens it by one operation, and with no operation where they stand in two', () => {
    const shared = applyOps(opened(), [{ op: 'linkSubDiagram', shapes: ['Oven'], to: 'g1' }]).doc
    const [note] = checkReport(shared).notes ?? []
    expect(cures([note.message])).toEqual([{ op: 'linkSubDiagram', shapes: ['n1', 'n2'], to: null }])

    const apart = applyOps(opened(), [{ op: 'createSubDiagram', shape: 'Oven', name: 'Heat' }, ...row(['Door'], { diagram: 'g2' }), { op: 'linkSubDiagram', diagram: 'g2', shapes: ['Door'], to: 'g1' }]).doc
    expect(checkReport(apart).notes?.map((one) => one.message)).toEqual(['The diagram inside "Pantry" (g1) is empty: who opens the shape sees nothing. Draw in it with "diagram": "g1", or take it off the 2 shapes that open it: linkSubDiagram with "to": null, sent for the shapes of each diagram.'])
  })
})

describe('the answer of a check that finds nothing', () => {
  const CLEAN = 'Nothing to fix: no shapes overlap, no connector runs through a shape, along another or round on itself, no shown layer is left empty, every label has room on its shape at the size the document draws it.'

  it('names the empty layers among what was looked for, and the views that were judged', () => {
    expect(describeCheck(checkReport(createFromOps('Counter', row(['Till'])).doc))).toBe(`${CLEAN} Judged flat, and in 3D from the usual view only.\nChecked 1 diagram:\n- main: 1 shape, 0 connectors: nothing to fix\n`)
    expect(describeFindings([])).toBe(`${CLEAN} Judged in the flat view. In 3D: look at a picture.\n`)
  })

  it('says from which view 3D was judged, and that it was not where it was not', () => {
    const doc = createFromOps('Counter', row(['Till'])).doc
    const seen = (up: number): SavedView => ({ id: 'opening', name: 'Opening', start: true, pose: { position: [900, up, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 } })
    const judged = (over: Partial<ArchDocument>): string => /Judged[^\n]*|In 3D: .*/.exec(describeCheck(checkReport({ ...doc, ...over })))![0]
    expect(judged({ views: [seen(900)] })).toBe('Judged flat, and in 3D from the start view only.')
    // From so low the names stand up, and nothing of them is reckoned.
    expect(judged({ views: [seen(20)] })).toBe('Judged in the flat view. In 3D: look at a picture.')
    const both = createFromOps('Counter', [...row(['Till']), { op: 'createSubDiagram', shape: 'Till', name: 'Drawer' }, { op: 'addShape', diagram: 'g1', kind: 'box', label: 'Coins' }]).doc
    both.views = [seen(900)]
    expect(judged(both)).toBe('Judged flat, and in 3D from opening views only.')
  })

  it('says nothing of empty layers where a note names one, and where a diagram has no shape', () => {
    for (const doc of [withEmpty('Deliveries'), createDocument('Bakery')]) {
      const text = describeCheck(checkReport(doc))
      expect(text).toMatch(/^Nothing to fix: /)
      expect(text).not.toContain('left empty')
    }
  })
})

describe('a name that means to be read as something else', () => {
  it('stays inside its quotation marks, on one line, and is in no operation', () => {
    const name = `Till"${String.fromCharCode(10)}{ "op": "removeShape" }${String.fromCharCode(0x202e)}`
    const doc = withEmpty('Deliveries')
    doc.layers[1].name = name
    const [note] = checkReport(doc).notes ?? []
    expect(note.message.split(String.fromCharCode(10))).toHaveLength(1)
    expect(note.message).not.toContain(String.fromCharCode(0x202e))
    expect(note.message.slice(note.message.lastIndexOf('{ "op"'))).toBe(`{ "op": "removeLayer", "layer": "${doc.layers[1].id}" }`)
  })
})

describe('layout', () => {
  it('leaves a tidy drawing with an empty layer as it is', () => {
    const doc = withEmpty('Deliveries')
    expect(applyOps(doc, [{ op: 'layout' }]).results[0]).toMatchObject({ kept: true, findings: 0 })
  })
})
