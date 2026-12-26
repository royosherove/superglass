// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { BRACKETS, zoneFrame } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { click, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { setZoneDash, zoneDashShown } from './edits'
import { forgetFolds } from './folds'
import { CORNER_BRACKETS, ZONE_DASHES } from './options'

const MEADOW = 'z_meadow'
const MILL = 'z_mill'
const POND = 'z_pond'
const LATER = 'z_later'
const BARN = 'bx_barn'

/** A word under `frame` that this build does not draw. */
const NEWER = 'posts-4'

/** A zone with brackets, a zone that says brackets and a dash, a solid zone, a zone with a word of a newer build, and a box that says brackets. */
function valley(): ArchDocument {
  const drawing = createDocument('Valley')
  const layerId = drawing.layers[0].id
  for (const shape of [
    createNode({ id: MEADOW, kind: 'zone', layerId, x: -900, z: 0, label: 'Meadow', style: { frame: BRACKETS } }),
    createNode({ id: MILL, kind: 'zone', layerId, x: -300, z: 0, label: 'Mill', style: { frame: BRACKETS, dash: 'dotted' } }),
    createNode({ id: POND, kind: 'zone', layerId, x: 300, z: 0, label: 'Pond' }),
    createNode({ id: LATER, kind: 'zone', layerId, x: 900, z: 0, label: 'Later', style: { frame: NEWER } }),
    createNode({ id: BARN, layerId, x: 0, z: 600, label: 'Barn', style: { frame: BRACKETS } }),
  ]) {
    drawing.nodes[shape.id] = shape
  }
  return drawing
}

let stopSync: () => void
let panel: HTMLElement

const node = (id: ID) => useDoc.getState().doc.nodes[id]
const words = (id: ID) => [node(id).style.frame, node(id).style.dash]
const row = () => panel.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${ZONE_DASHES}"]`)
const choice = (label: string) => row()!.querySelector<HTMLButtonElement>(`[role="radio"][aria-label="${label}"]`)!
const inForce = () => [...row()!.querySelectorAll('[role="radio"][aria-checked="true"]')].map((el) => el.getAttribute('aria-label'))
const fieldOf = (el: Element) => el.closest('.k-field')!

function select(nodeIds: ID[]): void {
  act(() => useUI.getState().select({ nodeIds, edgeIds: [] }))
}

beforeEach(() => {
  prepare()
  forgetFolds()
  useDoc.getState().setDocument(valley())
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
  panel = mount(<Inspector />)
})
afterEach(() => {
  unmountAll()
  stopSync()
})

describe('the hand of the row of dashes, on a zone with corner brackets', () => {
  it('Solid takes the brackets off and writes no dash, in one step of Undo', () => {
    const steps = undoSteps()
    const keys = Object.keys(node(POND).style)
    act(() => setZoneDash([MEADOW], 'solid'))
    expect(Object.keys(node(MEADOW).style)).toEqual(keys)
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(words(MEADOW)).toEqual([BRACKETS, undefined])
  })

  it('Dashed lays the dash and takes the brackets off, in one step of Undo', () => {
    const steps = undoSteps()
    act(() => setZoneDash([MEADOW, MILL], 'dashed'))
    expect([MEADOW, MILL].map((id) => ['frame' in node(id).style, node(id).style.dash])).toEqual([
      [false, 'dashed'],
      [false, 'dashed'],
    ])
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect([words(MEADOW), words(MILL)]).toEqual([
      [BRACKETS, undefined],
      [BRACKETS, 'dotted'],
    ])
  })

  it('on a zone that says both words Solid leaves neither, and the dash that it says takes the brackets off', () => {
    act(() => setZoneDash([MILL], 'solid'))
    expect(['frame' in node(MILL).style, 'dash' in node(MILL).style]).toEqual([false, false])
    act(() => useDoc.getState().undo())
    act(() => setZoneDash([MILL], 'dotted'))
    expect(words(MILL)).toEqual([undefined, 'dotted'])
  })

  it('a box, and a zone that draws what is asked already, are left alone, with no step of Undo', () => {
    const steps = undoSteps()
    const before = [BARN, POND, LATER].map((id) => node(id).style)
    act(() => setZoneDash([BARN, POND, LATER], 'solid'))
    expect([BARN, POND, LATER].map((id) => node(id).style)).toEqual(before)
    expect(node(BARN).style.frame).toBe(BRACKETS)
    expect(undoSteps()).toBe(steps)
  })

  it('a word of a newer build: Solid leaves it where the zone says no dash, Dashed and Dotted take it off', () => {
    act(() => setZoneDash([LATER], 'solid'))
    expect(words(LATER)).toEqual([NEWER, undefined])
    act(() => setZoneDash([LATER], 'dashed'))
    expect(['frame' in node(LATER).style, node(LATER).style.dash]).toEqual([false, 'dashed'])
    act(() => useDoc.getState().undo())
    act(() => setZoneDash([LATER], 'dotted'))
    expect(['frame' in node(LATER).style, node(LATER).style.dash]).toEqual([false, 'dotted'])
  })

  it('what the row shows as chosen: corner brackets on a zone that draws them, the dash of every other zone', () => {
    expect([MEADOW, MILL, POND, LATER].map((id) => zoneDashShown(node(id)))).toEqual([BRACKETS, BRACKETS, 'solid', 'solid'])
    expect(zoneFrame(node(MILL).kind, node(MILL).style)).toBe(BRACKETS)
  })
})

describe('the row of the dashes of a zone, on a zone with corner brackets', () => {
  it('shows corner brackets as chosen, and no hint', () => {
    select([MEADOW])
    expect(inForce()).toEqual([CORNER_BRACKETS.label])
    expect(fieldOf(row()!).querySelector('.k-field__hint')).toBeNull()
    expect(fieldOf(row()!).textContent).not.toContain('Mixed')
    select([MEADOW, MILL])
    expect(inForce()).toEqual([CORNER_BRACKETS.label])
    expect(fieldOf(row()!).textContent).not.toContain('Mixed')
  })

  it.each(['Solid', 'Dashed', 'Dotted'])('a press on %s takes the brackets off in one step of Undo, and the row then shows that choice', (label) => {
    select([MEADOW])
    const steps = undoSteps()
    click(choice(label))
    expect('frame' in node(MEADOW).style).toBe(false)
    expect(node(MEADOW).style.dash).toBe(label === 'Solid' ? undefined : label.toLowerCase())
    expect(undoSteps()).toBe(steps + 1)
    expect(inForce()).toEqual([label])
    act(() => useDoc.getState().undo())
    expect(words(MEADOW)).toEqual([BRACKETS, undefined])
    expect(inForce()).toEqual([CORNER_BRACKETS.label])
  })

  it('a zone with brackets beside a solid zone says Mixed', () => {
    select([MEADOW, POND])
    expect(inForce()).toEqual([])
    expect(fieldOf(row()!).textContent).toContain('Mixed')
  })

  it('a zone that says neither word shows Solid as before, and so does a zone with a word of a newer build', () => {
    select([POND])
    expect(inForce()).toEqual(['Solid'])
    select([LATER])
    expect(inForce()).toEqual(['Solid'])
  })
})
