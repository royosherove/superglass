import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { resolveUiActions, UiActionError } from './view'

/**
 * A refusal of what an agent asks of a person's view names the things that are there: a diagram inside a shape,
 * a layer, a saved view, a shape, a scenario, a what-if. Each name comes from the drawing's file and is said as
 * a message says any text: sixty units of it at the most, on one line, with every mark that no person sees
 * written out.
 */

/** A name with marks that a file keeps and no person sees: a turn of the line's direction and a mark of no width. */
const HIDDEN = 'Pay\u202ements\u200b'
const HIDDEN_SAID = '"Pay\\u202ements\\u200b"'

/**
 * A drawing with a layer (top), three shapes, a diagram inside c (g1) and one inside b (g2), each with a shape
 * labelled Twin, a saved view (v1) and a scenario (s1) with a what-if (w1). With `name`, each of them but the
 * second inner diagram and the twins is named so, as a file may hold it.
 */
function drawing(name?: string): ArchDocument {
  const doc = applyOps(createDocument('Test'), [
    { op: 'addLayer', id: 'top', name: 'Top' },
    { op: 'addShape', id: 'a', label: 'A' },
    { op: 'addShape', id: 'b', label: 'B' },
    { op: 'addShape', id: 'c', label: 'C' },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
    { op: 'createSubDiagram', shape: 'c', name: 'Inside' },
    { op: 'addShape', id: 't1', label: 'Twin', diagram: 'Inside' },
    { op: 'createSubDiagram', shape: 'b', name: 'Other' },
    { op: 'addShape', id: 't2', label: 'Twin', diagram: 'Other' },
    { op: 'saveView', name: 'Front' },
    { op: 'setScenario', scenario: 'Day', steps: [{ hop: 'ab', say: 'one' }], whatIfs: [{ name: 'First', changes: [] }] },
  ]).doc
  if (name === undefined) return doc
  const inner = doc.diagrams?.g1
  const [scenario] = doc.factory?.scenarios ?? []
  for (const named of [doc.layers.find((layer) => layer.id === 'top'), inner, inner?.layers[0], doc.views[0], scenario, scenario?.whatIfs?.[0]]) if (named) named.name = name
  doc.nodes.a.label = name
  return doc
}

/** The sentence that a request is refused with; `diagram` is the diagram that the person has open. */
function refusal(doc: ArchDocument, action: Record<string, unknown>, diagram?: string): string {
  try {
    resolveUiActions(doc, [action], diagram === undefined ? {} : { diagram })
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

/** Each refusal that names a thing of the drawing, of a drawing whose things are named `name`. */
function refusals(name: string): Record<string, string> {
  const doc = drawing(name)
  return {
    diagrams: refusal(doc, { type: 'select', shapes: ['a'] }, 'Nobody'),
    layersInside: refusal(doc, { type: 'focusLayers', layers: ['Nobody'] }, 'g1'),
    layers: refusal(doc, { type: 'focusLayers', layers: ['Nobody'] }),
    savedViews: refusal(doc, { type: 'view', saved: 'Nobody' }),
    shape: refusal(doc, { type: 'openDiagram', shape: 'a' }),
    scenarios: refusal(doc, { type: 'factory', scenario: 'Nobody' }),
    nearScenario: refusal(doc, { type: 'factory', scenario: name.slice(0, -1) }),
    whatIfs: refusal(doc, { type: 'factory', whatIf: 'Nobody' }),
    elsewhere: refusal(doc, { type: 'playback', do: 'play', pick: 'Twin' }),
    shapes: refusal(doc, { type: 'playback', do: 'play', pick: 'Nobody' }),
  }
}

describe('a name of the drawing in a refusal of a request for the view', () => {
  it('has its unseen marks written out, whichever thing it names', () => {
    const said = refusals(HIDDEN)
    expect(said.diagrams).toBe(`actions[0] (select): "diagram" "Nobody" is not a sub-diagram of this document. Sub-diagrams: ${HIDDEN_SAID} (g1), "Other" (g2).`)
    expect(said.layersInside).toBe(`actions[0] (focusLayers): "layers": "Nobody" is not the id or the name of a layer in sub-diagram ${HIDDEN_SAID} (g1). Layers there, top first: ${HIDDEN_SAID} (l1).`)
    expect(said.layers).toContain(` is not the id or the name of a layer in the diagram. Layers there, top first: ${HIDDEN_SAID} (top), "Layer 1" (`)
    expect(said.savedViews).toBe(`actions[0] (view): "saved": "Nobody" is not the name or the id of a saved view in the diagram. Saved views there: ${HIDDEN_SAID} (v1).`)
    expect(said.shape).toBe(`actions[0] (openDiagram): a ${HIDDEN_SAID} has no sub-diagram to open. Give it one with the operation { "op": "createSubDiagram", "shape": "a" }.`)
    expect(said.scenarios).toBe(`actions[0] (factory): "scenario" "Nobody" is not the id or the name of a scenario of this diagram. Scenarios: ${HIDDEN_SAID} (s1), "A working day" (builtin:day).`)
    expect(said.nearScenario).toContain(` is not the id or the name of a scenario of this diagram. Did you mean ${HIDDEN_SAID}? Scenarios: ${HIDDEN_SAID} (s1), `)
    expect(said.whatIfs).toBe(`actions[0] (factory): "whatIf" "Nobody" is not the name or the id of a what-if of the scenario ${HIDDEN_SAID} (s1). What-ifs there: ${HIDDEN_SAID} (w1); null for none.`)
    expect(said.elsewhere).toContain(`t1 in sub-diagram ${HIDDEN_SAID} (g1), t2 in sub-diagram "Other" (g2)`)
    expect(said.shapes).toContain(` Shapes there: ${HIDDEN_SAID}, "B", "C".`)
  })

  it('says sixty units of a longer name, and no more', () => {
    const long = 'n'.repeat(200)
    for (const sentence of Object.values(refusals(long))) expect(sentence).not.toContain('n'.repeat(61))
  })

  it('reads to the letter where the names are honest ones', () => {
    const said = refusals('Plain')
    expect(said.diagrams).toBe('actions[0] (select): "diagram" "Nobody" is not a sub-diagram of this document. Sub-diagrams: "Plain" (g1), "Other" (g2).')
    expect(said.layersInside).toBe('actions[0] (focusLayers): "layers": "Nobody" is not the id or the name of a layer in sub-diagram "Plain" (g1). Layers there, top first: "Plain" (l1).')
    expect(said.savedViews).toBe('actions[0] (view): "saved": "Nobody" is not the name or the id of a saved view in the diagram. Saved views there: "Plain" (v1).')
    expect(said.shape).toBe('actions[0] (openDiagram): a "Plain" has no sub-diagram to open. Give it one with the operation { "op": "createSubDiagram", "shape": "a" }.')
    expect(said.scenarios).toBe('actions[0] (factory): "scenario" "Nobody" is not the id or the name of a scenario of this diagram. Scenarios: "Plain" (s1), "A working day" (builtin:day).')
    expect(said.nearScenario).toContain(' Did you mean "Plain"? Scenarios: "Plain" (s1), ')
    expect(said.whatIfs).toBe('actions[0] (factory): "whatIf" "Nobody" is not the name or the id of a what-if of the scenario "Plain" (s1). What-ifs there: "Plain" (w1); null for none.')
    expect(said.elsewhere).toContain('t1 in sub-diagram "Plain" (g1), t2 in sub-diagram "Other" (g2)')
    expect(said.shapes).toContain(' Shapes there: "Plain", "B", "C".')
  })
})
