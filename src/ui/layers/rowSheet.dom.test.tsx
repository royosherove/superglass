// @vitest-environment jsdom
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LayerRow } from './LayerRow'
import { OUTLINE_POSITION, setSheetRows, SHEETS_OFF, solidOf } from './sheetSolid'
import { setTick, tickNone, useTicks } from './ticks'

/**
 * With several layers ticked, the slider of one of them moves them all: what is set for one ticked layer is
 * set for every ticked layer. The real rows of the layers pane, each
 * with its slider under it ("Sheet sliders" on, the 3D view), the real document and the real ticks, in a DOM
 * without layout: a track is given a width here, so that a pointer on it lands on a number. How it looks, and a
 * real pointer and real keys on a real stage, are seen in the running app.
 */

/** Stack bottom → top: base, mid, top, roof; each sheet at a number of its own. */
function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top'), createLayer('Roof', 3, 'roof')]
  doc.layers[0].solid = 0.2
  doc.layers[2].solid = 0.9
  doc.layers[3].solid = 0.5
  doc.groundLayerId = 'base'
  return doc
}

const STOOD = [0.2, 0, 0.9, 0.5]

/** The rows as the list makes them: one for each layer, ticked as the pane's ticks say. */
function Rows() {
  const layers = useDoc((s) => s.doc.layers)
  const ticked = useTicks((s) => s.ids)
  const active = useUI((s) => s.activeLayerId)
  const list = useRef<HTMLDivElement>(null)
  return (
    <div role="grid" ref={list}>
      {layers.map((layer) => (
        <LayerRow
          key={layer.id}
          layer={layer}
          active={layer.id === active}
          ticked={ticked.includes(layer.id)}
          ground={layer.id === 'base'}
          alone={false}
          focus={null}
          focused={0}
          dive={null}
          cut={null}
          cutRule={false}
          count={0}
          selected={0}
          shown={null}
          renaming={false}
          dragging={false}
          shift={0}
          listRef={list}
          onPointerDown={() => {}}
          onContextMenu={() => {}}
        />
      ))}
    </div>
  )
}

let host: HTMLDivElement
let root: Root

const solidNow = () => useDoc.getState().doc.layers.map((layer) => solidOf(layer))
const past = () => useDoc.getState().past.length
const track = (id: ID) => host.querySelector<HTMLElement>(`[data-sheet-of="${id}"] [role="slider"]`)!
/** The box that ticks a row. */
const box = (id: ID) => host.querySelector<HTMLElement>(`[data-layer-row="${id}"] [data-layers="tick"]`)!
/** What the rows' numbers say, bottom → top. */
const said = () => ['base', 'mid', 'top', 'roof'].map((id) => host.querySelector(`[data-sheet-of="${id}"] [data-layers="sheet-value"]`)?.textContent)
const stands = () => ['base', 'mid', 'top', 'roof'].map((id) => Number(track(id).getAttribute('aria-valuenow')))
const tips = () => [...document.querySelectorAll('[role="tooltip"]')].map((tip) => tip.textContent)

/** The width of a track of 200 px of travel, from the far left (outline only) to solid: a pointer at `at(60)` is at 60 hundredths. */
const at = (percent: number) => 4 + ((percent - OUTLINE_POSITION) / (100 - OUTLINE_POSITION)) * 200

/** Gives a track the box a browser would, and lets it take hold of the pointer (jsdom has neither). */
function layOut(el: HTMLElement): HTMLElement {
  el.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 208, bottom: 20, width: 208, height: 20, toJSON: () => ({}) })
  el.setPointerCapture = () => {}
  return el
}

function pointer(type: 'pointerdown' | 'pointermove' | 'pointerup', el: HTMLElement, percent: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at(percent), button: 0 })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  act(() => void el.dispatchEvent(event))
}

function key(type: 'keydown' | 'keyup', el: HTMLElement, name: string): void {
  act(() => void el.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true })))
}

/**
 * The pointer comes to rest on a thing and stays until the kit has named it. How long the kit waits is the kit's
 * own: the clock here is run until that wait is over, whatever its length (ask for `vi.useFakeTimers()` first).
 */
function restOn(el: HTMLElement): void {
  act(() => void el.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
  act(() => void vi.runOnlyPendingTimers())
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(sample())
  useUI.setState({ activeLayerId: 'roof', viewMode: '3d' })
  tickNone()
  setSheetRows(true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Rows />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setSheetRows(false)
  vi.useRealTimers()
})

describe('three rows ticked, and the slider of one of them', () => {
  beforeEach(() => {
    for (const id of ['base', 'mid', 'top']) act(() => setTick(id, true))
  })

  it('dragged by the pointer, moves all three together to the one number while it moves; the row that is not ticked stays', () => {
    const before = past()
    const mid = layOut(track('mid'))
    pointer('pointerdown', mid, 30)
    expect(solidNow()).toEqual([0.3, 0.3, 0.3, 0.5])
    expect(said()).toEqual(['30%', '30%', '30%', '50%'])
    expect(stands()).toEqual([30, 30, 30, 50])
    pointer('pointermove', mid, 60)
    expect(solidNow()).toEqual([0.6, 0.6, 0.6, 0.5])
    expect(said()).toEqual(['60%', '60%', '60%', '50%'])
    pointer('pointerup', mid, 60)
    // The whole drag is one undo step, and it puts every layer back where it stood.
    expect(past()).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect(solidNow()).toEqual(STOOD)
    expect(said()).toEqual(['20%', '0%', '90%', '50%'])
    act(() => useDoc.getState().redo())
    expect(solidNow()).toEqual([0.6, 0.6, 0.6, 0.5])
  })

  it('stepped by a held key, moves all three in one undo step', () => {
    const before = past()
    const top = track('top')
    key('keydown', top, 'ArrowLeft')
    expect(solidNow()).toEqual([0.85, 0.85, 0.85, 0.5])
    key('keydown', top, 'ArrowLeft')
    key('keydown', top, 'ArrowLeft')
    expect(solidNow()).toEqual([0.75, 0.75, 0.75, 0.5])
    key('keyup', top, 'ArrowLeft')
    expect(past()).toBe(before + 1)
    key('keydown', top, 'End')
    key('keyup', top, 'End')
    expect(solidNow()).toEqual([1, 1, 1, 0.5])
    expect(past()).toBe(before + 2)
    act(() => useDoc.getState().undo())
    act(() => useDoc.getState().undo())
    expect(solidNow()).toEqual(STOOD)
  })

  it('at its far left, by Home and by the pointer, leaves all three outline only in one undo step; one step right brings their see-through sheets back', () => {
    const before = past()
    const top = layOut(track('top'))
    expect(top.getAttribute('aria-valuemin')).toBe(String(OUTLINE_POSITION))
    key('keydown', top, 'Home')
    key('keyup', top, 'Home')
    expect(said()).toEqual(['outline only', 'outline only', 'outline only', '50%'])
    expect(stands()).toEqual([OUTLINE_POSITION, OUTLINE_POSITION, OUTLINE_POSITION, 50])
    expect(top.getAttribute('aria-valuetext')).toBe('outline only')
    expect(past()).toBe(before + 1)
    key('keydown', top, 'ArrowRight')
    key('keyup', top, 'ArrowRight')
    expect(said()).toEqual(['0%', '0%', '0%', '50%'])
    expect(useDoc.getState().doc.layers.slice(0, 3).some((layer) => 'solid' in layer || 'outlineOnly' in layer)).toBe(false)
    // The pointer, pressed at the track's left end.
    pointer('pointerdown', top, OUTLINE_POSITION)
    pointer('pointerup', top, OUTLINE_POSITION)
    expect(said()).toEqual(['outline only', 'outline only', 'outline only', '50%'])
    expect(solidNow()).toEqual([0, 0, 0, 0.5])
  })

  it('Page Up from the far left lands on the tens, 50% and then 100%, as it does from 0%; a pointer lands where it points', () => {
    const top = layOut(track('top'))
    key('keydown', top, 'Home')
    key('keyup', top, 'Home')
    key('keydown', top, 'PageUp')
    key('keyup', top, 'PageUp')
    expect(said()).toEqual(['50%', '50%', '50%', '50%'])
    key('keydown', top, 'PageUp')
    key('keyup', top, 'PageUp')
    expect(said()).toEqual(['100%', '100%', '100%', '50%'])
    key('keydown', top, 'Home')
    key('keyup', top, 'Home')
    pointer('pointerdown', top, 45)
    pointer('pointerup', top, 45)
    expect(said()).toEqual(['45%', '45%', '45%', '50%'])
  })

  it('the slider of the row that is not ticked moves its own layer alone', () => {
    const roof = track('roof')
    key('keydown', roof, 'Home')
    key('keyup', roof, 'Home')
    expect(solidNow()).toEqual([0.2, 0, 0.9, 0])
  })

  it('a locked layer and a hidden one among the ticked move with the others', () => {
    act(() => useDoc.getState().updateLayer('base', { locked: true }))
    act(() => useDoc.getState().updateLayer('top', { visible: false }))
    key('keydown', track('mid'), 'End')
    key('keyup', track('mid'), 'End')
    expect(solidNow()).toEqual([1, 1, 1, 0.5])
  })

  it('is read out with how many layers it sets; the row that is not ticked is read out as before', () => {
    expect(track('mid').getAttribute('aria-label')).toBe('How solid the sheet of Mid is. Sets all 3 ticked layers together')
    expect(track('roof').getAttribute('aria-label')).toBe('How solid the sheet of Roof is')
    // One more layer ticked: every ticked row says the new count, also the rows whose own tick did not change.
    act(() => setTick('roof', true))
    expect(track('mid').getAttribute('aria-label')).toBe('How solid the sheet of Mid is. Sets all 4 ticked layers together')
  })

  it('says under the pointer that it sets the ticked layers together, and how many, before it moves', () => {
    vi.useFakeTimers()
    restOn(track('mid'))
    expect(tips()).toEqual(['Sets the sheets of all 3 ticked layers together: how solid they are in the 3D view. Untick this layer to set its sheet alone'])
    act(() => void track('mid').dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
    restOn(track('roof'))
    expect(tips()).toEqual(['How solid this layer’s sheet is in the 3D view. Solid hides what lies under it. All the way left leaves only the outline'])
  })

  it('its tooltip is asked for under the line, so that the row it speaks of stays in sight above it', () => {
    vi.useFakeTimers()
    restOn(track('mid'))
    expect(document.querySelector('[role="tooltip"]')?.getAttribute('data-side')).toBe('bottom')
  })

  it('the box that ticks a row says, under the pointer, that ticking is also for setting sheets with one slider', () => {
    vi.useFakeTimers()
    restOn(box('mid'))
    expect(tips()).toEqual(['Tick layers to focus on those, to set their sheets with one slider, or to merge, hide, lock or delete them together'])
  })

  it('in the flat view, which draws no sheet and shows no slider, the box promises none', () => {
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(host.querySelectorAll('[data-layers="row-sheet"]')).toHaveLength(0)
    vi.useFakeTimers()
    restOn(box('mid'))
    expect(tips()).toEqual(['Tick layers to focus on those, or to merge, hide, lock or delete them together'])
  })

  it('is greyed while "Show sheets" is off, and then moves nothing', () => {
    act(() => useDoc.getState().updateSettings({ showLayerPlanes: false }))
    const mid = track('mid')
    expect(mid.getAttribute('aria-disabled')).toBe('true')
    key('keydown', mid, 'End')
    key('keyup', mid, 'End')
    expect(solidNow()).toEqual(STOOD)
    vi.useFakeTimers()
    restOn(mid)
    expect(tips()).toEqual([SHEETS_OFF])
  })
})

describe('one row ticked, or none', () => {
  it('a row that is ticked alone moves its own layer alone, and is read out as before', () => {
    act(() => setTick('mid', true))
    expect(track('mid').getAttribute('aria-label')).toBe('How solid the sheet of Mid is')
    key('keydown', track('mid'), 'End')
    key('keyup', track('mid'), 'End')
    expect(solidNow()).toEqual([0.2, 1, 0.9, 0.5])
  })

  it('a tick that names no layer of the diagram does not make a ticked row one of several', () => {
    act(() => useTicks.setState({ ids: ['mid', 'gone'] }))
    expect(track('mid').getAttribute('aria-label')).toBe('How solid the sheet of Mid is')
    key('keydown', track('mid'), 'End')
    key('keyup', track('mid'), 'End')
    expect(solidNow()).toEqual([0.2, 1, 0.9, 0.5])
  })

  it('with nothing ticked every slider moves its own layer alone', () => {
    key('keydown', track('base'), 'Home')
    key('keyup', track('base'), 'Home')
    expect(solidNow()).toEqual([0, 0, 0.9, 0.5])
  })

  it('"Sheet sliders" off: the one slider, under the layer in hand, moves the ticked layers when its row is one of them', () => {
    act(() => setSheetRows(false))
    expect(host.querySelectorAll('[data-layers="row-sheet"]')).toHaveLength(1)
    key('keydown', track('roof'), 'Home')
    key('keyup', track('roof'), 'Home')
    expect(solidNow()).toEqual([0.2, 0, 0.9, 0])
    for (const id of ['mid', 'roof']) act(() => setTick(id, true))
    key('keydown', track('roof'), 'End')
    key('keyup', track('roof'), 'End')
    expect(solidNow()).toEqual([0.2, 1, 0.9, 1])
    // The ticked row with no slider under it says the number beside its name, as it moves.
    expect(host.querySelector('[data-layer-row="mid"] [data-layers="sheet-tag"]')?.textContent).toBe('solid')
  })
})
