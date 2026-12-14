// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { homeLoopsOf, putHomeLoop } from '../../model/homeLoop'
import type { HomeLoop } from '../../model/types'
import { useDoc } from '../../store/docStore'
import type { EditingTarget } from '../../store/uiStore'
import { pinnedLayers } from '../layerDive'
import { sameTarget, targetKey } from './editorSession'
import { commitLabel, currentLabel, keepLabel, wouldRemove } from './labelCommit'
import { edgeLabelFrame, lineLabelFrame } from './labelFrame'

/** The text of a trip of a loop, typed in the field that types the text of a connector. */

const s = () => useDoc.getState()
const steps = () => s().past.length
let id = ''
const loop = (): HomeLoop => homeLoopsOf(s().doc).find((one) => one.id === id) as HomeLoop
const out = (): EditingTarget => ({ type: 'loop', id, trip: 'out' })
const back = (): EditingTarget => ({ type: 'loop', id, trip: 'back' })

beforeEach(() => {
  s().newDocument('Test')
  const layer = s().doc.layers[0].id
  const a = s().addNode({ layerId: layer, label: 'A' })
  const b = s().addNode({ layerId: layer, label: 'B', x: 400 })
  id = s().addHomeLoop({ home: a, end: b }) as string
})

describe('the text of a trip of a loop in the field in place', () => {
  it('the field opens on the text that stands on its trip, empty where the trip says none; a loop that is gone has none', () => {
    expect([currentLabel(out()), currentLabel(back())]).toEqual(['', ''])
    expect(commitLabel(out(), ' asks ')).toBe('changed')
    expect([currentLabel(out()), currentLabel(back())]).toEqual(['asks', ''])
    expect(currentLabel({ type: 'loop', id: 'h_gone', trip: 'out' })).toBeNull()
    expect(commitLabel({ type: 'loop', id: 'h_gone', trip: 'out' }, 'asks')).toBe('missing')
  })

  it('each text is written on its own trip, in one step of Undo each', () => {
    const before = steps()
    commitLabel(out(), 'asks')
    commitLabel(back(), 'answers\nlate')
    expect(steps()).toBe(before + 2)
    expect(loop()).toMatchObject({ outLabel: 'asks', backLabel: 'answers\nlate' })
    s().undo()
    expect([loop().outLabel, 'backLabel' in loop()]).toEqual(['asks', false])
  })

  it('one edit is one step of Undo however often the typing was kept on the way, and a second way out leaves no second step', () => {
    const before = steps()
    expect(keepLabel(out(), 'as')).toBe(true)
    expect(keepLabel(out(), 'asks')).toBe(true)
    expect([steps(), loop().outLabel]).toEqual([before, 'asks'])
    expect(commitLabel(out(), 'asks', { from: '' })).toBe('changed')
    expect(steps()).toBe(before + 1)
    expect(commitLabel(out(), 'asks', { from: 'asks' })).toBe('unchanged')
    expect(steps()).toBe(before + 1)
    s().undo()
    expect('outLabel' in loop()).toBe(false)
  })

  it('an emptied text takes the property away in one step, and an edit that changed nothing leaves no step', () => {
    commitLabel(out(), 'asks')
    const before = steps()
    expect(commitLabel(out(), 'asks')).toBe('unchanged')
    expect(wouldRemove(out(), '')).toBe(false)
    expect(commitLabel(out(), '  \n ')).toBe('changed')
    expect([steps(), 'outLabel' in loop()]).toEqual([before + 1, false])
    expect(commitLabel(out(), '')).toBe('unchanged')
    expect(steps()).toBe(before + 1)
  })

  it('the two texts of one loop are two things to type, and a loop is not the connector of its id', () => {
    expect(sameTarget(out(), back())).toBe(false)
    expect(sameTarget(out(), out())).toBe(true)
    expect(sameTarget({ type: 'edge', id }, out())).toBe(false)
    expect([targetKey(out()), targetKey(back()), targetKey({ type: 'node', id: 'n1' })]).toEqual([`loop:${id}:out`, `loop:${id}:back`, 'node:n1'])
  })

  it('the field of a text on a line is one frame, for a connector and for a loop: centred on its place, on a plate', () => {
    const at = { x: 10, y: 20, z: 30 }
    const frame = lineLabelFrame(at, 13)
    expect(frame).toMatchObject({ anchor: at, alignX: 0.5, alignY: 0.5, fontSize: 13, textAlign: 'center', backed: true, hug: true })
    expect(edgeLabelFrame({ labelAt: at } as Parameters<typeof edgeLabelFrame>[0], 13)).toEqual(frame)
  })
})

describe('the layers held while the text of a loop is typed', () => {
  it('are the layers of its two shapes', () => {
    const doc = createDocument('Pins')
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    doc.nodes.a = createNode({ id: 'a', layerId: doc.layers[0].id, x: 0, z: 0, label: 'a' })
    doc.nodes.b = createNode({ id: 'b', layerId: upper.id, x: 300, z: 0, label: 'b' })
    putHomeLoop(doc, { id: 'h1', home: 'a', end: 'b', color: '#41e0ff' })
    const ui = { selection: { nodeIds: [], edgeIds: [] }, gesture: null, focusLayerIds: [], tool: 'select', placing: null, activeLayerId: 'elsewhere', pinnedLayerId: null }
    expect([...pinnedLayers(doc, { ...ui, editing: { type: 'loop', id: 'h1' } })].sort()).toEqual([doc.layers[0].id, upper.id].sort())
    expect([...pinnedLayers(doc, { ...ui, editing: { type: 'loop', id: 'h_gone' } })]).toEqual([])
  })
})
