import { describe, expect, it } from 'vitest'
import { scenario as scenarioOf } from '../factory/engine/testkit'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, DiagramContent } from '../model/types'
import { diagramNamed, resolveUiActions } from './view'

/**
 * The reader of view commands makes the form of a name that it compares whatever the case and the spacing once
 * for each list that it looks through, not once for each shape, layer, diagram, saved view or what-if of it.
 */

/** How often the form of `name` was made while `work` ran: the form is made by one replace of the name. */
function spelled(name: string, work: () => void): number {
  const replace = String.prototype.replace
  let times = 0
  // Counted for the length of one row, and put back.
  String.prototype.replace = function (this: string, ...args: Parameters<typeof replace>): string {
    if (String(this) === name) times++
    return replace.apply(this, args)
  } as typeof replace
  try {
    work()
  } finally {
    String.prototype.replace = replace
  }
  return times
}

/** What the reader refuses one list of actions with, or the actions that it takes. */
function said(doc: ArchDocument, actions: unknown, options?: Parameters<typeof resolveUiActions>[2]): unknown {
  try {
    return resolveUiActions(doc, actions, options)
  } catch (error) {
    return (error as Error).message
  }
}

/** A harbour with one quay on its stage, and so many inner diagrams, each of so many buoys. */
function harbour(inner: number, buoys: number): ArchDocument {
  const doc = createDocument('Harbour')
  doc.nodes.quay = createNode({ id: 'quay', layerId: doc.groundLayerId, x: 0, z: 0, label: 'Quay' })
  doc.diagrams = {}
  for (let at = 0; at < inner; at++) {
    const nodes: DiagramContent['nodes'] = {}
    for (let buoy = 0; buoy < buoys; buoy++) nodes[`buoy${at}x${buoy}`] = createNode({ id: `buoy${at}x${buoy}`, layerId: doc.groundLayerId, x: buoy * 200, z: 0, label: `Buoy ${at} ${buoy}` })
    doc.diagrams[`basin${at}`] = { id: `basin${at}`, name: `Basin ${at}`, layers: doc.layers, groundLayerId: doc.groundLayerId, nodes, edges: {}, views: [] }
  }
  return doc
}

describe('how often the reader of view commands makes the form of one name', () => {
  it('twice for a name that nothing bears beside 2,000 shapes of another diagram', () => {
    const doc = harbour(1, 2000)
    let answer: unknown
    expect(spelled('Lightship  WEST', () => void (answer = said(doc, { type: 'select', shapes: ['Lightship  WEST'] })))).toBe(2)
    expect(answer).toBe('actions[0] (select): "shapes[0]" "Lightship  WEST" is not the id or the label of a shape in the diagram.')
    // And a name that a shape of the other diagram bears is said to be there, as before.
    expect(said(doc, { type: 'select', shapes: ['BUOY 0  1999'] })).toBe(
      'actions[0] (select): "shapes[0]" "BUOY 0  1999" is not the id or the label of a shape in the diagram. There is one in sub-diagram basin0: open it first (openDiagram), or name it with "diagram".',
    )
  })

  it('once for the name of a diagram among 300 inner diagrams', () => {
    const doc = harbour(300, 1)
    let id: unknown
    expect(spelled('BASIN  299', () => void (id = diagramNamed(doc, 'BASIN  299')))).toBe(1)
    expect(id).toBe('basin299')
    let answer: unknown
    expect(spelled('BASIN  299', () => void (answer = said(doc, { type: 'select', shapes: ['buoy299x0'] }, { diagram: 'BASIN  299' })))).toBe(1)
    expect(answer).toEqual([{ type: 'select', shapes: ['buoy299x0'], connectors: [] }])
  })

  it('twice for the name of a layer to raise among 200 layers', () => {
    const doc = createDocument('Decks')
    doc.layers = Array.from({ length: 200 }, (_, at) => createLayer(`Deck ${at} aft`, at, `deck${at}`))
    doc.groundLayerId = 'deck0'
    let answer: unknown
    expect(spelled('DECK  199 AFT', () => void (answer = said(doc, { type: 'raiseLayer', do: 'raise', layer: 'DECK  199 AFT' })))).toBe(2)
    expect(answer).toEqual([{ type: 'raiseLayer', do: 'raise', layer: 'deck199' }])
  })

  it('once for the name of a saved view among 300', () => {
    const doc = createDocument('Charts')
    doc.views = Array.from({ length: 300 }, (_, at) => ({ id: `chart${at}`, name: `Chart ${at}`, pose: { position: [0, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }))
    let answer: unknown
    expect(spelled('CHART  299', () => void (answer = said(doc, { type: 'view', saved: 'CHART  299' })))).toBe(1)
    expect(answer).toEqual([{ type: 'view', saved: 'chart299' }])
  })

  it('twice for the label of a shape to open among 300 shapes that each open a diagram', () => {
    const doc = harbour(300, 1)
    for (let at = 0; at < 300; at++) doc.nodes[`lock${at}`] = createNode({ id: `lock${at}`, layerId: doc.groundLayerId, x: at * 200, z: 400, label: `Lock ${at}` })
    for (let at = 0; at < 300; at++) doc.nodes[`lock${at}`].explodesTo = `basin${at}`
    let answer: unknown
    expect(spelled('LOCK  299', () => void (answer = said(doc, { type: 'openDiagram', shape: 'LOCK  299' })))).toBe(2)
    expect(answer).toEqual([{ type: 'openDiagram', shape: 'lock299' }])
    // The name of the diagram inside opens it too, as before.
    expect(said(doc, { type: 'openDiagram', shape: 'BASIN  7' })).toEqual([{ type: 'openDiagram', shape: 'lock7' }])
  })

  it('twice for the name of a what-if that none of 100 bears', () => {
    const doc = createDocument('Tides')
    const tide = scenarioOf({ id: 's_tide', name: 'Spring tide', whatIfs: Array.from({ length: 100 }, (_, at) => ({ id: `w_${at}`, name: `Ebb ${at}`, changes: [] })) })
    doc.factory = { scenarios: [tide], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
    let answer: unknown
    expect(spelled(' Neap  TIDE', () => void (answer = said(doc, { type: 'factory', scenario: 's_tide', whatIf: ' Neap  TIDE' })))).toBe(2)
    expect(String(answer)).toMatch(/^actions\[0\] \(factory\): "whatIf" " Neap {2}TIDE" is not the name or the id of a what-if of /)
    expect(said(doc, { type: 'factory', scenario: 's_tide', whatIf: 'EBB  99' })).toEqual([{ type: 'factory', scenario: 's_tide', whatIf: 'w_99' }])
  })
})
