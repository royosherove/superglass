// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { click, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { forgetFolds } from './folds'
import { DASHES, ZONE_DASHES, ZONE_OUTLINES } from './options'

const HARBOUR = 'z_harbour'
const ORCHARD = 'z_orchard'
const QUARRY = 'z_quarry'
const KILN = 'bx_kiln'
const LOOM = 'bx_loom'
const ROPE = 'ln_rope'
const ZONES = [HARBOUR, ORCHARD, QUARRY]

/** Three zones, of which the second is dotted, and two boxes that a connector joins. */
function riverside(): ArchDocument {
  const drawing = createDocument('Riverside')
  const layerId = drawing.layers[0].id
  for (const shape of [
    createNode({ id: HARBOUR, kind: 'zone', layerId, x: -500, z: 0, label: 'Harbour' }),
    createNode({ id: ORCHARD, kind: 'zone', layerId, x: 0, z: 0, label: 'Orchard', style: { dash: 'dotted' } }),
    createNode({ id: QUARRY, kind: 'zone', layerId, x: 500, z: 0, label: 'Quarry' }),
    createNode({ id: KILN, layerId, x: -200, z: 500, label: 'Kiln' }),
    createNode({ id: LOOM, layerId, x: 200, z: 500, label: 'Loom' }),
  ]) {
    drawing.nodes[shape.id] = shape
  }
  drawing.edges[ROPE] = createEdge({ id: ROPE, source: KILN, target: LOOM })
  return drawing
}

let stopSync: () => void
let panel: HTMLElement

const node = (id: ID) => useDoc.getState().doc.nodes[id]
const dashes = (ids: readonly ID[]) => ids.map((id) => node(id).style.dash)
const row = () => panel.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${ZONE_DASHES}"]`)
const choice = (label: string) => row()!.querySelector<HTMLButtonElement>(`[role="radio"][aria-label="${label}"]`)!
const inForce = () => [...row()!.querySelectorAll('[role="radio"][aria-checked="true"]')].map((el) => el.getAttribute('aria-label'))
const fieldOf = (el: Element) => el.closest('.k-field')!
const fieldsNamed = (label: string) => [...panel.querySelectorAll('.k-field')].filter((el) => el.querySelector('.k-field__label')?.textContent === label)

function select(nodeIds: ID[], edgeIds: ID[] = []): void {
  act(() => useUI.getState().select({ nodeIds, edgeIds }))
}

beforeEach(() => {
  prepare()
  forgetFolds()
  useDoc.getState().setDocument(riverside())
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
  panel = mount(<Inspector />)
})
afterEach(() => {
  unmountAll()
  stopSync()
})

describe('the row of the dashes of a zone, among its colours', () => {
  it.each([
    ['one zone', [HARBOUR]],
    ['three zones', ZONES],
  ])('stands for %s, under the stem of the dashes, with the four choices in their order', (_what, ids) => {
    select(ids)
    expect(fieldOf(row()!).querySelector('.k-field__label')?.textContent).toBe(DASHES)
    expect([...row()!.querySelectorAll('[role="radio"]')].map((el) => el.getAttribute('aria-label'))).toEqual(ZONE_OUTLINES.map((each) => each.label))
  })

  it.each([
    ['a box', [KILN], []],
    ['a zone with a box', [HARBOUR, KILN], []],
    ['a connector', [], [ROPE]],
  ])('does not stand for %s', (_what, shapes, connectors) => {
    select(shapes, connectors)
    expect(row()).toBeNull()
  })

  it('shows the choice in force, and Mixed with no choice for zones that differ', () => {
    select([HARBOUR])
    expect(inForce()).toEqual(['Solid'])
    select([ORCHARD])
    expect(inForce()).toEqual(['Dotted'])
    select([HARBOUR, ORCHARD])
    expect(inForce()).toEqual([])
    expect(fieldOf(row()!).textContent).toContain('Mixed')
  })

  it('writes a pressed choice on every zone in one step of Undo, and Solid leaves no word behind', () => {
    select(ZONES)
    const steps = undoSteps()
    const keys = Object.keys(node(HARBOUR).style).length
    click(choice('Dotted'))
    expect(dashes(ZONES)).toEqual(['dotted', 'dotted', 'dotted'])
    expect(undoSteps()).toBe(steps + 1)
    click(choice('Solid'))
    expect(ZONES.map((id) => 'dash' in node(id).style)).toEqual([false, false, false])
    expect(Object.keys(node(HARBOUR).style).length).toBe(keys)
    expect(undoSteps()).toBe(steps + 2)
    act(() => useDoc.getState().undo())
    expect(dashes(ZONES)).toEqual(['dotted', 'dotted', 'dotted'])
  })

  it('reads apart from the row of a connector that is selected with the zone, and writes the zone alone', () => {
    select([HARBOUR], [ROPE])
    expect(fieldsNamed(DASHES)).toHaveLength(2)
    expect(panel.querySelectorAll(`[role="radiogroup"][aria-label="${ZONE_DASHES}"]`)).toHaveLength(1)
    click(choice('Dashed'))
    expect(dashes([HARBOUR])).toEqual(['dashed'])
    expect(useDoc.getState().doc.edges[ROPE].style.dash).toBe('solid')
  })
})
