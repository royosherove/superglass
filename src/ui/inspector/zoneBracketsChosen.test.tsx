// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DASH_CYCLE, ZONE_DASH_CYCLE } from '../../commands/styleOps'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { BRACKETS, zoneFrame } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { click, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { SelectionToolbar } from '../SelectionToolbar'
import { DASH_OPTIONS, ZONE_DASH_OPTIONS } from './dashChoices'
import { setZoneDash } from './edits'
import { forgetFolds } from './folds'
import { CONNECTOR_DASHES, CORNER_BRACKETS, DASH_STYLES, ZONE_DASHES, ZONE_OUTLINES } from './options'

const QUAY = 'z_quay'
const VINEYARD = 'z_vineyard'
const LOCK = 'z_lock'
const WEIR = 'z_weir'
const FERRY = 'z_ferry'
const FORGE = 'bx_forge'
const DAIRY = 'bx_dairy'
const TOWPATH = 'ln_towpath'

/** A word under `frame` that this build does not draw. */
const NEWER = 'pegs-6'

const FOURTH = CORNER_BRACKETS.label

/**
 * A plain zone, a dashed zone, a zone with brackets, a zone that says brackets and a dash, a zone with a word of
 * a newer build, and two boxes that a connector joins; the first box says brackets and draws none.
 */
function canal(): ArchDocument {
  const drawing = createDocument('Canal')
  const layerId = drawing.layers[0].id
  for (const shape of [
    createNode({ id: QUAY, kind: 'zone', layerId, x: -1200, z: 0, label: 'Quay' }),
    createNode({ id: VINEYARD, kind: 'zone', layerId, x: -600, z: 0, label: 'Vineyard', style: { dash: 'dashed' } }),
    createNode({ id: LOCK, kind: 'zone', layerId, x: 0, z: 0, label: 'Lock', style: { frame: BRACKETS } }),
    createNode({ id: WEIR, kind: 'zone', layerId, x: 600, z: 0, label: 'Weir', style: { frame: BRACKETS, dash: 'dotted' } }),
    createNode({ id: FERRY, kind: 'zone', layerId, x: 1200, z: 0, label: 'Ferry', style: { frame: NEWER } }),
    createNode({ id: FORGE, layerId, x: -200, z: 600, label: 'Forge', style: { frame: BRACKETS } }),
    createNode({ id: DAIRY, layerId, x: 200, z: 600, label: 'Dairy' }),
  ]) {
    drawing.nodes[shape.id] = shape
  }
  drawing.edges[TOWPATH] = createEdge({ id: TOWPATH, source: FORGE, target: DAIRY })
  return drawing
}

let stopSync: () => void
let panel: HTMLElement

const node = (id: ID) => useDoc.getState().doc.nodes[id]
const styles = (ids: readonly ID[]) => ids.map((id) => JSON.stringify(node(id).style))
const words = (id: ID) => [node(id).style.frame, node(id).style.dash]
const draws = (id: ID) => zoneFrame(node(id).kind, node(id).style)
const rowNamed = (name: string) => panel.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${name}"]`)
const row = () => rowNamed(ZONE_DASHES)
const labelsOf = (group: Element) => [...group.querySelectorAll('[role="radio"]')].map((el) => el.getAttribute('aria-label'))
const choice = (label: string) => row()!.querySelector<HTMLButtonElement>(`[role="radio"][aria-label="${label}"]`)!
const inForce = () => [...row()!.querySelectorAll('[role="radio"][aria-checked="true"]')].map((el) => el.getAttribute('aria-label'))
const hint = () => row()!.closest('.k-field')!.querySelector('.k-field__hint')?.textContent

function select(nodeIds: ID[], edgeIds: ID[] = []): void {
  act(() => useUI.getState().select({ nodeIds, edgeIds }))
}

beforeEach(() => {
  prepare()
  forgetFolds()
  useDoc.getState().setDocument(canal())
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
  panel = mount(<Inspector />)
})
afterEach(() => {
  unmountAll()
  stopSync()
})

describe('the choices of the frame of a zone', () => {
  it('are the three dashes of a connector, the same entries, and corner brackets as the fourth', () => {
    expect(DASH_STYLES).toHaveLength(3)
    expect(ZONE_OUTLINES).toHaveLength(4)
    DASH_STYLES.forEach((entry, at) => expect(ZONE_OUTLINES[at]).toBe(entry))
    expect(ZONE_OUTLINES[3]).toBe(CORNER_BRACKETS)
    expect(CORNER_BRACKETS).toEqual({ value: BRACKETS, label: 'Corner brackets' })
  })

  it('are drawn by the three pictures of a connector, the same entries, and a fourth of four right angles', () => {
    expect(DASH_OPTIONS).toHaveLength(3)
    expect(ZONE_DASH_OPTIONS).toHaveLength(4)
    DASH_OPTIONS.forEach((entry, at) => expect(ZONE_DASH_OPTIONS[at]).toBe(entry))
    expect([ZONE_DASH_OPTIONS[3].value, ZONE_DASH_OPTIONS[3].title]).toEqual([BRACKETS, FOURTH])
    select([QUAY])
    const picture = choice(FOURTH).querySelector('svg')!
    expect(picture.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(picture.querySelectorAll('path')).toHaveLength(4)
  })

  it('go round in the order of the row, behind the round of a connector, which keeps three', () => {
    expect(DASH_CYCLE).toEqual(DASH_STYLES.map((each) => each.value))
    expect(ZONE_DASH_CYCLE).toEqual(ZONE_OUTLINES.map((each) => each.value))
    expect(ZONE_DASH_CYCLE.slice(0, DASH_CYCLE.length)).toEqual(DASH_CYCLE)
  })
})

describe('a press on the fourth picture of the row of the dashes of a zone', () => {
  it('lays corner brackets on every selected zone and leaves no dash, in one step of Undo that gives every style back', () => {
    const zones = [QUAY, VINEYARD, FERRY]
    const before = styles(zones)
    select(zones)
    const steps = undoSteps()
    click(choice(FOURTH))
    expect(zones.map(words)).toEqual([
      [BRACKETS, undefined],
      [BRACKETS, undefined],
      [BRACKETS, undefined],
    ])
    expect(zones.map((id) => 'dash' in node(id).style)).toEqual([false, false, false])
    expect(undoSteps()).toBe(steps + 1)
    expect(inForce()).toEqual([FOURTH])
    click(choice(FOURTH))
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(styles(zones)).toEqual(before)
  })

  it('with a zone that says both words beside a plain one, takes its dash off and lays brackets on the other, in one step of Undo', () => {
    select([WEIR, QUAY])
    const steps = undoSteps()
    expect([draws(WEIR), inForce()]).toEqual([BRACKETS, []])
    click(choice(FOURTH))
    expect([words(WEIR), words(QUAY)]).toEqual([
      [BRACKETS, undefined],
      [BRACKETS, undefined],
    ])
    expect('dash' in node(WEIR).style).toBe(false)
    expect([draws(WEIR), inForce(), undoSteps()]).toEqual([BRACKETS, [FOURTH], steps + 1])
    act(() => useDoc.getState().undo())
    expect([words(WEIR), words(QUAY)]).toEqual([
      [BRACKETS, 'dotted'],
      [undefined, undefined],
    ])
  })
})

describe('the writer of the row, handed corner brackets', () => {
  it('takes the dash off a zone that says both words, in one step of Undo, and the zone draws brackets before and after', () => {
    const steps = undoSteps()
    expect(draws(WEIR)).toBe(BRACKETS)
    act(() => setZoneDash([WEIR], BRACKETS))
    expect(['frame' in node(WEIR).style, 'dash' in node(WEIR).style]).toEqual([true, false])
    expect([draws(WEIR), undoSteps()]).toEqual([BRACKETS, steps + 1])
    act(() => setZoneDash([WEIR], BRACKETS))
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(words(WEIR)).toEqual([BRACKETS, 'dotted'])
  })

  it('makes no step of Undo on a zone that says brackets and no dash, and keeps its style as the same object', () => {
    const steps = undoSteps()
    const style = node(LOCK).style
    act(() => setZoneDash([LOCK], BRACKETS))
    expect(node(LOCK).style).toBe(style)
    expect(undoSteps()).toBe(steps)
  })

  it('writes a zone alone: a box that is handed to the writer keeps its style, and a box alone makes no step', () => {
    const steps = undoSteps()
    const box = node(DAIRY).style
    act(() => setZoneDash([DAIRY, FORGE], BRACKETS))
    expect([node(DAIRY).style, undoSteps()]).toEqual([box, steps])
    act(() => setZoneDash([DAIRY, QUAY], BRACKETS))
    expect([node(DAIRY).style, words(QUAY), undoSteps()]).toEqual([box, [BRACKETS, undefined], steps + 1])
  })

  it('leaves the same style as each of the three dashes laid on brackets and brackets laid again', () => {
    const plain = JSON.stringify(node(QUAY).style)
    for (const dash of DASH_CYCLE) {
      act(() => setZoneDash([QUAY], BRACKETS))
      act(() => setZoneDash([QUAY], dash))
      expect(words(QUAY)).toEqual([undefined, dash === 'solid' ? undefined : dash])
    }
    act(() => setZoneDash([QUAY], 'solid'))
    expect(JSON.stringify(node(QUAY).style)).toBe(plain)
  })
})

describe('what the row of the dashes of a zone shows as chosen', () => {
  it.each([
    ['a zone with brackets', [LOCK], [FOURTH]],
    ['a zone that says brackets and a dash', [WEIR], [FOURTH]],
    ['the two together', [LOCK, WEIR], [FOURTH]],
    ['a dashed zone', [VINEYARD], ['Dashed']],
    ['a plain zone', [QUAY], ['Solid']],
    ['a zone with a word of a newer build', [FERRY], ['Solid']],
  ])('%s: its one choice, and no hint', (_what, ids, chosen) => {
    select(ids)
    expect(inForce()).toEqual(chosen)
    expect(hint()).toBeUndefined()
  })

  it.each([
    ['brackets beside solid', [LOCK, QUAY]],
    ['brackets beside dashed', [WEIR, VINEYARD]],
    ['solid beside dashed', [QUAY, VINEYARD]],
  ])('%s: no choice, and the hint Mixed', (_what, ids) => {
    select(ids)
    expect(inForce()).toEqual([])
    expect(hint()).toBe('Mixed')
  })
})

describe('the dashes of a connector, beside the four of a zone', () => {
  it('keep three choices in the row of the right bar, none of them corner brackets', () => {
    select([], [TOWPATH])
    expect(row()).toBeNull()
    const groups = [...panel.querySelectorAll('[role="radiogroup"]')].filter((group) => labelsOf(group).includes('Dashed'))
    expect(groups.map(labelsOf)).toEqual([DASH_STYLES.map((each) => each.label)])
    expect(panel.querySelector(`[role="radio"][aria-label="${FOURTH}"]`)).toBeNull()
  })

  it('keep three choices in the bar over the connector, none of them corner brackets', () => {
    const bar = mount(<SelectionToolbar />)
    act(() => useUI.setState({ showUI: true, exporting: false, gesture: null, tool: 'select' }))
    select([], [TOWPATH])
    click(bar.querySelector(`button[aria-label="${CONNECTOR_DASHES}"]`)!)
    const groups = [...document.body.querySelectorAll('[role="radiogroup"]')].filter((group) => !panel.contains(group) && labelsOf(group).includes('Dashed'))
    expect(groups.map(labelsOf)).toEqual([DASH_STYLES.map((each) => each.label)])
    expect(document.body.querySelector(`[role="radio"][aria-label="${FOURTH}"]`)).toBeNull()
  })
})
