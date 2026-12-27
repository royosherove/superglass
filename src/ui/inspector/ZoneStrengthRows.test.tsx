// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID, NodeStyle } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { click, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { forgetFolds } from './folds'
import { OPACITY_LEAVES_FLOOR, REMOVE_ZONE_STRENGTHS, ZONE_STRENGTH_ROWS, ZONE_STRENGTHS_FOLD } from './zoneStrengthRowWords'

/** The three rows Floor, Frame and Title that unfold under the row Opacity of the Design tab, there only for zones. */

const PANS = 'z_pans'
const BRINE = 'z_brine'
const STACK = 'z_stack'
const PUMP = 'bx_pump'
const SIEVE = 'bx_sieve'
const SIGN = 'tx_sign'
const PIPE = 'ln_pipe'
type Part = keyof typeof ZONE_STRENGTH_ROWS
const PARTS = [
  ['floor', 'fillOpacity'],
  ['frame', 'strokeOpacity'],
  ['title', 'labelOpacity'],
] as const
/** The strengths that a file may say at the edges of what a number holds. */
const EDGES = [0, 1, 0.004, 0.9999999, 5e-324]

/** A saltworks: a zone that says no word, one that says both, one that says the share of its title; two boxes that a connector joins; a text. */
function saltworks(styles: Record<ID, Partial<NodeStyle>> = {}): ArchDocument {
  const drawing = createDocument('Saltworks')
  const layerId = drawing.layers[0].id
  for (const shape of [
    createNode({ id: PANS, kind: 'zone', layerId, x: -500, z: 0, label: 'Pans', style: styles[PANS] }),
    createNode({ id: BRINE, kind: 'zone', layerId, x: 0, z: 0, label: 'Brine', style: styles[BRINE] ?? { fillOpacity: 0.6, strokeOpacity: 0.3 } }),
    createNode({ id: STACK, kind: 'zone', layerId, x: 500, z: 0, label: 'Stack', style: styles[STACK] ?? { labelOpacity: 0.4 } }),
    createNode({ id: PUMP, layerId, x: -200, z: 500, label: 'Pump', style: styles[PUMP] }),
    createNode({ id: SIEVE, layerId, x: 200, z: 500, label: 'Sieve' }),
    createNode({ id: SIGN, kind: 'text', layerId, x: 0, z: 800, label: 'Salt' }),
  ]) {
    drawing.nodes[shape.id] = shape
  }
  drawing.edges[PIPE] = createEdge({ id: PIPE, source: PUMP, target: SIEVE })
  return drawing
}

let stopSync: () => void
let panel: HTMLElement

const style = (id: ID): NodeStyle => useDoc.getState().doc.nodes[id].style
const written = () => JSON.stringify(useDoc.getState().doc)
const folds = () => [...panel.querySelectorAll<HTMLButtonElement>(`button[aria-label="${ZONE_STRENGTHS_FOLD}"]`)]
const slider = (part: Part) => panel.querySelector<HTMLElement>(`[role="slider"][aria-label="${ZONE_STRENGTH_ROWS[part].heard}"]`)
const readout = (part: Part) => slider(part)!.closest('.k-slider')!.querySelector('.k-slider__value')?.textContent
const removeButton = () => panel.querySelector<HTMLButtonElement>(`button[aria-label="${REMOVE_ZONE_STRENGTHS}"]`)
const labels = () => [...panel.querySelectorAll('.k-field__label')].map((label) => label.textContent)
/** The labels of the rows that stand after the row Opacity of the shapes, which is the first of that label. */
const afterOpacity = () => labels().slice(labels().indexOf('Opacity') + 1)
/** The line under the row Opacity of the shapes, or nothing. */
const underOpacity = () => [...panel.querySelectorAll('.k-field')].find((row) => row.querySelector('.k-field__label')?.textContent === 'Opacity')!.querySelector('.k-field__hint')?.textContent

function open(drawing: ArchDocument = saltworks()): void {
  act(() => useDoc.getState().setDocument(drawing))
}

function select(nodeIds: ID[], edgeIds: ID[] = []): void {
  act(() => useUI.getState().select({ nodeIds, edgeIds }))
}

/** Keys held on a slider one after another, and let go once: one hold. */
function hold(part: Part, keys: Array<[key: string, shift?: boolean]>): void {
  const el = slider(part)!
  for (const [key, shiftKey = false] of keys) act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })))
  act(() => void el.dispatchEvent(new KeyboardEvent('keyup', { key: keys[keys.length - 1][0], bubbles: true, cancelable: true })))
}

/** The slider brought to so many in a hundred: to nothing, up by tens, then by ones. */
function bring(part: Part, percent: number): void {
  const tens: Array<[string, boolean]> = Array.from({ length: Math.floor(percent / 10) }, () => ['ArrowRight', true])
  const ones: Array<[string, boolean]> = Array.from({ length: percent % 10 }, () => ['ArrowRight', false])
  hold(part, [['Home'], ...tens, ...ones])
}

beforeEach(() => {
  prepare()
  forgetFolds()
  useDoc.getState().setDocument(saltworks())
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
  panel = mount(<Inspector />)
})
afterEach(() => {
  unmountAll()
  stopSync()
})

describe('the button of the row Opacity that unfolds the strengths of a zone', () => {
  it('over a zone that says no word: one button, not expanded, and the labels of the group as without it', () => {
    select([PANS])
    expect(folds()).toHaveLength(1)
    expect(folds()[0].getAttribute('aria-expanded')).toBe('false')
    expect(folds()[0].hasAttribute('aria-controls')).toBe(false)
    expect(folds()[0].closest('.k-field')!.querySelector('.k-field__label')?.textContent).toBe('Opacity')
    expect(afterOpacity().filter((label) => label === 'Floor' || label === 'Frame' || label === 'Title')).toEqual([])
    for (const [part] of PARTS) expect(slider(part)).toBeNull()
    expect(removeButton()).toBeNull()
  })

  it.each([
    ['a box', [PUMP]],
    ['a zone beside a box', [PANS, PUMP]],
    ['a zone that says both words beside a box', [BRINE, PUMP]],
    ['a text', [SIGN]],
  ])('over %s there is none, and no row of it', (_what, ids) => {
    select(ids)
    expect(labels()).toContain('Opacity')
    expect(folds()).toEqual([])
    expect(slider('floor')).toBeNull()
    expect(removeButton()).toBeNull()
  })

  it('over a connector alone and over nothing there is none', () => {
    select([], [PIPE])
    expect(folds()).toEqual([])
    select([])
    expect(folds()).toEqual([])
  })

  it('over a zone selected with a connector the shapes have one, and no name of it is a name of the rows of the connector', () => {
    select([BRINE], [PIPE])
    expect(folds()).toHaveLength(1)
    expect(labels().filter((label) => label === 'Opacity')).toHaveLength(2)
    const names = [ZONE_STRENGTHS_FOLD, ...PARTS.map(([part]) => ZONE_STRENGTH_ROWS[part].heard), REMOVE_ZONE_STRENGTHS]
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) {
      expect(panel.querySelectorAll(`[aria-label="${name}"]`)).toHaveLength(1)
      expect(labels()).not.toContain(name)
      expect(name).toContain('zones')
    }
    hold('floor', [['Home']])
    expect(style(BRINE).fillOpacity).toBe(0)
    expect(useDoc.getState().doc.edges[PIPE]).toEqual(saltworks().edges[PIPE])
  })

  it('a press unfolds Floor, Frame and Title right after Opacity, in that order, and a second press folds them away', () => {
    select([PANS])
    click(folds()[0])
    expect(afterOpacity().slice(0, 3)).toEqual(['Floor', 'Frame', 'Title'])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('true')
    const rows = document.getElementById(folds()[0].getAttribute('aria-controls')!)!
    for (const [part] of PARTS) expect(rows.contains(slider(part))).toBe(true)
    click(folds()[0])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('false')
    expect(folds()[0].hasAttribute('aria-controls')).toBe(false)
    expect(slider('floor')).toBeNull()
    expect(afterOpacity()).not.toContain('Floor')
  })

  it('stands open by itself over a zone that says a word, and a press folds it away there too', () => {
    select([BRINE])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('true')
    expect(afterOpacity().slice(0, 3)).toEqual(['Floor', 'Frame', 'Title'])
    click(folds()[0])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('false')
    expect(slider('floor')).toBeNull()
    click(folds()[0])
    expect(slider('floor')).not.toBeNull()
  })

  it('stands open by itself over a zone whose file says the share of its title alone, with Remove', () => {
    select([STACK])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('true')
    expect([readout('floor'), readout('frame'), readout('title')]).toEqual([`${Math.round(style(STACK).opacity * 100)}%`, '100%', '40%'])
    expect(removeButton()).not.toBeNull()
  })

  it('folded away over a zone that says a word, it opens by itself again over another one that says one', () => {
    select([BRINE])
    click(folds()[0])
    select([PANS])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('false')
    open(saltworks({ [PANS]: { strokeOpacity: 0.5 } }))
    select([PANS])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('true')
  })

  it('opened by a person, it stays open over the next zone that says no word, for the session', () => {
    open(saltworks({ [STACK]: {} }))
    select([PANS])
    click(folds()[0])
    select([STACK])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('true')
    select([PUMP])
    select([PANS])
    expect(slider('frame')).not.toBeNull()
  })
})

describe('what Floor, Frame and Title show', () => {
  it('over a zone with no word: the opacity of the zone, and the whole twice', () => {
    open(saltworks({ [PANS]: { opacity: 0.45 } }))
    select([PANS])
    click(folds()[0])
    expect([readout('floor'), readout('frame'), readout('title')]).toEqual(['45%', '100%', '100%'])
    expect(removeButton()).toBeNull()
  })

  it('over a zone with words: those words, the whole for the word that it does not say, and the button Remove', () => {
    select([BRINE])
    expect([readout('floor'), readout('frame'), readout('title')]).toEqual(['60%', '30%', '100%'])
    expect(removeButton()).not.toBeNull()
  })

  it.each(PARTS)('a number in memory outside the bounds under %s (%s) is shown held to them', (part, word) => {
    for (const [value, shows] of [
      [7, '100%'],
      [-3, '0%'],
    ] as const) {
      const outside = saltworks()
      ;(outside.nodes[PANS].style as unknown as Record<string, unknown>)[word] = value
      open(outside)
      select([])
      select([PANS])
      expect(readout(part)).toBe(shows)
    }
  })

  it('Mixed over two zones that differ, each row by itself', () => {
    open(saltworks({ [PANS]: { fillOpacity: 0.6 } }))
    select([PANS, BRINE])
    expect([readout('floor'), readout('frame')]).toEqual(['60%', 'Mixed'])
  })

  it.each(PARTS)('a value in memory that is no number under %s (%s) is shown as the zone without the word, and the hand lays a number alone', (part, word) => {
    for (const value of ['quarter', Number.NaN, Number.POSITIVE_INFINITY, true, { toString: null }]) {
      const bad = saltworks({ [PANS]: { opacity: 0.45 } })
      ;(bad.nodes[PANS].style as unknown as Record<string, unknown>)[word] = value
      open(bad)
      select([])
      select([PANS])
      expect(readout(part)).toBe(part === 'floor' ? '45%' : '100%')
      hold(part, [['ArrowLeft']])
      expect(typeof style(PANS)[word]).toBe('number')
      expect(Number.isFinite(style(PANS)[word])).toBe(true)
    }
  })
})

describe('a move of Floor, of Frame or of Title', () => {
  it.each(PARTS)('%s lays %s on each selected zone and leaves the other words as they were', (part, word) => {
    select([PANS, BRINE, STACK])
    const before = [PANS, BRINE, STACK].map((id) => ({ ...style(id) }))
    expect(before.map((said) => PARTS.filter(([, other]) => other in said).length)).toEqual([0, 2, 1])
    bring(part, 42)
    ;[PANS, BRINE, STACK].forEach((id, at) => expect(style(id)).toEqual({ ...before[at], [word]: 0.42 }))
  })

  it.each(PARTS)('a hold of %s through several values is ONE step: Undo gives the drawing of before to the letter and Redo that of after', (part) => {
    select([PANS, BRINE])
    click(folds()[0])
    click(folds()[0])
    const [steps, before] = [undoSteps(), written()]
    hold(part, [['Home'], ['ArrowRight', true], ['ArrowRight'], ['ArrowRight'], ['ArrowLeft']])
    const after = written()
    expect(after).not.toBe(before)
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(written()).toBe(before)
    act(() => useDoc.getState().redo())
    expect(written()).toBe(after)
  })

  it('a hold that ends where the zone stood adds no step', () => {
    select([BRINE])
    const [steps, before] = [undoSteps(), written()]
    hold('floor', [['ArrowRight'], ['ArrowLeft']])
    expect(written()).toBe(before)
    expect(undoSteps()).toBe(steps)
  })

  it('a hold of Title that ends where the zone stood adds no step', () => {
    select([STACK])
    const [steps, before] = [undoSteps(), written()]
    hold('title', [['ArrowRight'], ['ArrowLeft']])
    expect(written()).toBe(before)
    expect(undoSteps()).toBe(steps)
  })

  it('a slider lays the number that it says: nothing as a nought that is kept as a key, the whole as 1', () => {
    select([PANS])
    click(folds()[0])
    hold('floor', [['Home']])
    hold('frame', [['Home']])
    expect(Object.keys(style(PANS))).toEqual(expect.arrayContaining(['fillOpacity', 'strokeOpacity']))
    expect([style(PANS).fillOpacity, style(PANS).strokeOpacity]).toEqual([0, 0])
    expect([readout('floor'), readout('frame')]).toEqual(['0%', '0%'])
    hold('floor', [['End']])
    hold('frame', [['End']])
    expect([style(PANS).fillOpacity, style(PANS).strokeOpacity]).toEqual([1, 1])
  })

  it('all three at nought by the hand: the zone keeps its name, stays selected, and the rows stand', () => {
    select([PANS])
    click(folds()[0])
    for (const [part] of PARTS) hold(part, [['Home']])
    expect(PARTS.map(([, word]) => style(PANS)[word])).toEqual([0, 0, 0])
    expect(useDoc.getState().doc.nodes[PANS].label).toBe('Pans')
    expect(useUI.getState().selection.nodeIds).toEqual([PANS])
    expect(folds()[0].getAttribute('aria-expanded')).toBe('true')
    expect(removeButton()).not.toBeNull()
  })

  it('the row Opacity writes the opacity as before, over a zone that says both words too', () => {
    select([BRINE])
    const opacity = panel.querySelector<HTMLElement>('[role="slider"]:not([aria-label])')!
    expect(opacity.closest('.k-field')!.querySelector('.k-field__label')?.textContent).toBe('Opacity')
    act(() => void opacity.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })))
    act(() => void opacity.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true, cancelable: true })))
    expect(style(BRINE)).toMatchObject({ opacity: 1, fillOpacity: 0.6, strokeOpacity: 0.3 })
  })
})

describe('a move that is cut short', () => {
  /** A key goes down on the slider and is not let go. */
  const down = (part: Part, key: string) => act(() => void slider(part)!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))

  it('because other shapes are selected under it: the step is closed, and one Undo takes it back', () => {
    select([PANS])
    click(folds()[0])
    const [steps, before] = [undoSteps(), written()]
    down('floor', 'Home')
    select([STACK])
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(written()).toBe(before)
  })

  it('because the zone is made another kind under it: the rows go, the step is closed, and the next change is a step of its own', () => {
    select([PANS])
    click(folds()[0])
    const steps = undoSteps()
    down('frame', 'Home')
    act(() => useDoc.getState().updateNodes([PANS], { kind: 'box' }))
    expect(slider('frame')).toBeNull()
    expect(folds()).toEqual([])
    expect(undoSteps()).toBeGreaterThan(steps)
    const closed = undoSteps()
    act(() => useDoc.getState().updateNodes([PANS], { label: 'Pans of salt' }))
    expect(undoSteps()).toBe(closed + 1)
  })
})

describe('Remove', () => {
  it('leaves none of the three keys behind on any selected zone, in one step, and is gone after it', () => {
    open(saltworks({ [STACK]: { labelOpacity: 0.4, strokeOpacity: 0 } }))
    select([PANS, BRINE, STACK])
    const [steps, before] = [undoSteps(), written()]
    click(removeButton()!)
    for (const id of [PANS, BRINE, STACK]) expect(PARTS.filter(([, word]) => word in style(id))).toEqual([])
    expect([style(BRINE), style(STACK)]).toEqual([style(PANS), style(PANS)])
    expect(undoSteps()).toBe(steps + 1)
    expect(removeButton()).toBeNull()
    // The fold stood open by itself: with the last word gone it folds away, and Undo brings the words and the rows back.
    expect(folds()[0].getAttribute('aria-expanded')).toBe('false')
    act(() => useDoc.getState().undo())
    expect(written()).toBe(before)
    expect(removeButton()).not.toBeNull()
  })

  it('in a fold that a person opened the rows stay after it and show the zone without the words', () => {
    open(saltworks({ [PANS]: { opacity: 0.45 } }))
    select([PANS])
    click(folds()[0])
    bring('floor', 60)
    bring('frame', 30)
    bring('title', 40)
    click(removeButton()!)
    expect([readout('floor'), readout('frame'), readout('title')]).toEqual(['45%', '100%', '100%'])
    expect(removeButton()).toBeNull()
  })

  it('pressed by a key it hands the keyboard to the button of the fold', () => {
    select([BRINE])
    act(() => removeButton()!.focus())
    act(() => void removeButton()!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 })))
    expect(document.activeElement).toBe(folds()[0])
    expect(Object.keys(style(BRINE))).not.toContain('fillOpacity')
  })
})

describe('what a file says is left as it is', () => {
  it.each(PARTS)('selecting and unfolding writes nothing over a zone whose file says an edge under %s (%s)', (_part, word) => {
    for (const edge of EDGES) {
      for (const beside of [{}, { labelOpacity: 0.4 }]) {
        open(saltworks({ [PANS]: { ...beside, [word]: edge } }))
        const [steps, before] = [undoSteps(), written()]
        select([])
        select([PANS])
        expect(folds()[0].getAttribute('aria-expanded')).toBe('true')
        click(folds()[0])
        click(folds()[0])
        expect(slider('floor')).not.toBeNull()
        expect(written()).toBe(before)
        expect(undoSteps()).toBe(steps)
        expect(style(PANS)[word]).toBe(edge)
      }
    }
  })

  it('a box that keeps all three words from a copied style gets no button and keeps the words', () => {
    const copied = { fillOpacity: 0.6, labelOpacity: 0.8, strokeOpacity: 0.3 }
    open(saltworks({ [PUMP]: copied }))
    const [steps, before] = [undoSteps(), written()]
    select([PUMP])
    expect(folds()).toEqual([])
    expect(slider('floor')).toBeNull()
    expect(style(PUMP)).toMatchObject(copied)
    expect(written()).toBe(before)
    expect(undoSteps()).toBe(steps)
  })

  it('what the hand wrote is written as a file and read again: the same numbers under the same keys, no sentence, the same text twice', () => {
    select([PANS])
    click(folds()[0])
    bring('floor', 60)
    bring('frame', 30)
    bring('title', 40)
    select([STACK])
    bring('floor', 29)
    bring('frame', 0)
    bring('title', 7)
    const text = serializeDocument(useDoc.getState().doc)
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(read.doc.nodes[PANS].style).toMatchObject({ fillOpacity: 0.6, strokeOpacity: 0.3, labelOpacity: 0.4 })
    expect(read.doc.nodes[STACK].style).toMatchObject({ fillOpacity: 0.29, strokeOpacity: 0, labelOpacity: 0.07 })
    expect(JSON.parse(text).nodes[STACK].style.fillOpacity).toBe(0.29)
    expect(serializeDocument(read.doc)).toBe(text)
  })
})

describe('the line under the row Opacity', () => {
  it('stands while every selected zone says the strength of its floor, and has room in the column of the controls', () => {
    select([BRINE])
    expect(underOpacity()).toBe(OPACITY_LEAVES_FLOOR)
    expect(OPACITY_LEAVES_FLOOR.length).toBeLessThanOrEqual(41)
    expect(OPACITY_LEAVES_FLOOR).toContain(ZONE_STRENGTH_ROWS.floor.label)
    click(folds()[0])
    expect(underOpacity()).toBe(OPACITY_LEAVES_FLOOR)
  })

  it.each([
    ['a zone that says no word', [PANS]],
    ['a zone that says the share of its title alone', [STACK]],
    ['a zone that says it beside one that does not', [BRINE, PANS]],
    ['a zone that says it beside a box', [BRINE, PUMP]],
    ['a box', [PUMP]],
  ])('does not stand over %s', (_what, ids) => {
    select(ids)
    expect(underOpacity()).toBeUndefined()
  })

  it('does not stand over a zone that says the share of its frame alone, nor over a box that keeps the word', () => {
    open(saltworks({ [PANS]: { strokeOpacity: 0.5 }, [PUMP]: { fillOpacity: 0.6 } }))
    select([PANS])
    expect(underOpacity()).toBeUndefined()
    select([PUMP])
    expect(underOpacity()).toBeUndefined()
  })

  it('comes with a move of Floor and goes with Remove', () => {
    select([PANS])
    click(folds()[0])
    hold('frame', [['Home']])
    expect(underOpacity()).toBeUndefined()
    hold('floor', [['Home']])
    expect(underOpacity()).toBe(OPACITY_LEAVES_FLOOR)
    click(removeButton()!)
    expect(underOpacity()).toBeUndefined()
  })
})
