import { describe, expect, it } from 'vitest'
import { scenario as scenarioOf } from '../factory/engine/testkit'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { readScript } from './takeScript'
import { diagramNamed, LONGEST_NAME, resolveUiActions } from './view'

/**
 * A name that a view command looks up holds so many letters at the most, as it is written: twice the longest
 * label that a file holds. A longer one is refused in one sentence that names its field and its length and no
 * letter of it, before it is compared with anything.
 */

/** One letter more than a name may hold. */
const LONG = 'k'.repeat(LONGEST_NAME + 1)
/** What the refusal says after the field. */
const TOO_LONG = 'is 20001 letters long: a name is 20000 at the most.'

/** A lock with two gates, a chamber inside the upper gate, one saved view and one scenario with a what-if; `readings` counts how often a label is read. */
function lock(): { doc: ArchDocument; readings: { count: number } } {
  const doc = createDocument('Lock')
  const readings = { count: 0 }
  for (const [id, label] of [['upper', 'Upper gate'], ['lower', 'Lower gate']]) {
    const shape = createNode({ id, layerId: doc.groundLayerId, x: 0, z: 0, label })
    Object.defineProperty(shape, 'label', { enumerable: true, get: () => (readings.count++, label) })
    doc.nodes[id] = shape
  }
  doc.nodes.upper.explodesTo = 'chamber'
  doc.diagrams = { chamber: { id: 'chamber', name: 'Chamber', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: {}, edges: {}, views: [] } }
  doc.views = [{ id: 'v_1', name: 'From the bank', pose: { position: [0, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }]
  doc.factory = { scenarios: [scenarioOf({ id: 's_barge', name: 'One barge', whatIfs: [{ id: 'w_two', name: 'Two barges', changes: [] }] })], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return { doc, readings }
}

/** The sentence that a piece of work is refused with, or `taken`. */
function thrown(work: () => unknown): string {
  try {
    work()
  } catch (error) {
    return (error as Error).message
  }
  return 'taken'
}

/** The sentence that the reader refuses with, or `taken`. */
const refusal = (actions: unknown, options?: Parameters<typeof resolveUiActions>[2], doc = lock().doc): string => thrown(() => resolveUiActions(doc, actions, options))

describe('the letters of a name that a view command looks up', () => {
  it('are 20,000 at the most: twice the longest label of a file', () => {
    expect(LONGEST_NAME).toBe(2 * LIMITS.label)
    expect(LONGEST_NAME).toBe(20_000)
  })

  it('a name of 20,000 letters, most of them blanks, finds its shape; one letter more is refused', () => {
    const blanks = (count: number): string => `Upper${' '.repeat(count - 9)}gate`
    expect(blanks(LONGEST_NAME).length).toBe(20_000)
    expect(resolveUiActions(lock().doc, { type: 'showOnly', shapes: [blanks(LONGEST_NAME)] })).toEqual([{ type: 'showOnly', shapes: ['upper'] }])
    expect(refusal({ type: 'showOnly', shapes: [blanks(LONGEST_NAME + 1)] })).toBe(`actions[0] (showOnly): "shapes[0]" ${TOO_LONG}`)
  })

  it.each([
    [{ type: 'select', shapes: ['upper', LONG] }, 'actions[0] (select): "shapes[1]" is 20001 letters long: a name is 20000 at the most.'],
    [{ type: 'showOnly', shapes: [LONG] }, `actions[0] (showOnly): "shapes[0]" ${TOO_LONG}`],
    [{ type: 'view', fit: ['lower', 'upper', LONG] }, `actions[0] (view): "fit[2]" ${TOO_LONG}`],
    [{ type: 'view', layers: [LONG] }, `actions[0] (view): "layers[0]" ${TOO_LONG}`],
    [{ type: 'focusLayers', layers: [LONG] }, `actions[0] (focusLayers): "layers[0]" ${TOO_LONG}`],
    [{ type: 'focusLayers', hide: [LONG] }, `actions[0] (focusLayers): "hide[0]" ${TOO_LONG}`],
    [{ type: 'focusLayers', show: [LONG] }, `actions[0] (focusLayers): "show[0]" ${TOO_LONG}`],
    [{ type: 'raiseLayer', do: 'raise', layer: LONG }, `actions[0] (raiseLayer): "layer" ${TOO_LONG}`],
    [{ type: 'view', saved: LONG }, `actions[0] (view): "saved" ${TOO_LONG}`],
    [{ type: 'view', phase: LONG }, `actions[0] (view): "phase" ${TOO_LONG}`],
    [{ type: 'openDiagram', shape: LONG }, `actions[0] (openDiagram): "shape" ${TOO_LONG}`],
    [{ type: 'factory', scenario: LONG }, `actions[0] (factory): "scenario" ${TOO_LONG}`],
    [{ type: 'factory', whatIf: LONG }, `actions[0] (factory): "whatIf" ${TOO_LONG}`],
    [{ type: 'playback', do: 'pause', pick: LONG }, 'actions[0] (playback): "pick" is 20001 letters long: a name is 20000 at the most.'],
    [{ type: 'breakpoint', do: 'set', shape: LONG }, `actions[0] (breakpoint): "shape" ${TOO_LONG}`],
  ])('is refused in one sentence, whatever the field (%#)', (action, sentence) => {
    expect(refusal([{ type: 'showAll' }, action].slice(1))).toBe(sentence)
    expect(refusal([{ type: 'showAll' }, action])).toBe(sentence.replace('actions[0]', 'actions[1]'))
  })

  it('is refused for the diagram that a request names', () => {
    expect(refusal({ type: 'showAll' }, { diagram: LONG })).toBe(`actions[0] (showAll): "diagram" ${TOO_LONG}`)
    expect(thrown(() => diagramNamed(lock().doc, LONG))).toBe(`"diagram" ${TOO_LONG}`)
    expect(diagramNamed(lock().doc, ` CHAMBER${' '.repeat(LONGEST_NAME - 8)}`)).toBe('chamber')
  })

  it('is refused behind the step of a script', () => {
    expect(readScript(lock().doc, [{ at: 0, actions: [{ type: 'showAll' }] }, { at: 1, actions: [{ type: 'showOnly', shapes: ['lower', LONG] }] }], { gif: false })).toEqual({
      refused: 'steps[1]: actions[0] (showOnly): "shapes[1]" is 20001 letters long: a name is 20000 at the most.',
    })
  })

  it('is one line of under 200 letters that holds no letter of the name', () => {
    const said = refusal({ type: 'focusLayers', layers: Array.from({ length: 4000 }, () => LONG) })
    expect(said).toBe(`actions[0] (focusLayers): "layers[0]" ${TOO_LONG}`)
    expect(said.length).toBeLessThan(200)
    expect(said).not.toMatch(/\n|kk/)
  })

  it('is said before a name of its list is looked up: no label is read', () => {
    const { doc, readings } = lock()
    expect(refusal({ type: 'select', shapes: ['No such gate', 'UPPER  gate', LONG] }, undefined, doc)).toBe(`actions[0] (select): "shapes[2]" ${TOO_LONG}`)
    expect(refusal({ type: 'playback', do: 'pause', pick: LONG }, undefined, doc)).toBe(`actions[0] (playback): "pick" ${TOO_LONG}`)
    expect(refusal({ type: 'openDiagram', shape: LONG }, undefined, doc)).toBe(`actions[0] (openDiagram): "shape" ${TOO_LONG}`)
    expect(readings.count).toBe(0)
    // The same list without the long name is refused by its first name that nothing bears, as before.
    expect(refusal({ type: 'select', shapes: ['No such gate', 'UPPER  gate'] }, undefined, doc)).toBe('actions[0] (select): "shapes[0]" "No such gate" is not the id or the label of a shape in the diagram.')
  })

  it('leaves the id of a drawing and the names of a flow their own bounds', () => {
    expect(refusal({ type: 'openDrawing', drawing: LONG })).toBe('actions[0] (openDrawing): "drawing" is 20001 letters long: the id of a diagram is 120 at the most.')
    expect(refusal({ type: 'flow', only: [LONG] })).toBe('actions[0] (flow): "only[0]" is 20001 characters long: a name may be 200 at the most.')
  })
})
