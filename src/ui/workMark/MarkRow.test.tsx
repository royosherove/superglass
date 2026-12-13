// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { twoAbove } from '../../sim/insideKit'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { AUTO_ON_DARK, AUTO_ON_LIGHT } from '../../workMark/auto'
import { MARK_COLOURS } from '../../workMark/colours'
import { AS_IT_COMES, AUTO, AUTO_HINT, autoColourNamed, COLOUR_LABEL, COMES_IN_HINT, FORM_LABEL, FORM_NAMES, ICON_LABEL, KIND_ICON, ONE_COLOUR, ROW_TITLE, rowHint, shapesMarked, USUAL_FORM } from '../../workMark/words'
import { MARK_ROW, MarkRow } from './MarkRow'

/** The row "What leaves here looks like", on three shapes of one diagram, wired to the real stores. */

function sample(): ArchDocument {
  const doc = createDocument('Mark test')
  const layerId = doc.layers[0].id
  for (const id of ['a', 'b', 'c']) doc.nodes[id] = createNode({ id, layerId, kind: 'box', label: id })
  return doc
}

let host: HTMLDivElement
let root: Root

const node = (id: string) => useDoc.getState().doc.nodes[id]
const steps = () => useDoc.getState().past.length
const row = () => host.querySelector<HTMLElement>(`.${MARK_ROW}`)!
const chosen = () => row().querySelector<HTMLElement>('.k-select')!
const hint = () => row().querySelector('.k-field__hint')?.textContent
const colourField = () => row().querySelector<HTMLElement>(`[aria-label^="${COLOUR_LABEL}"]`)

function click(el: Element | null | undefined): void {
  if (!el) throw new Error('nothing to click')
  act(() => (el as HTMLElement).click())
}

/** One of the two lists under the colour, by what it is called. */
const list = (label: string) => row().querySelector<HTMLElement>(`[aria-label="${label}"]`)

function choose(text: string, from: HTMLElement | null = chosen()): void {
  click(from)
  const option = [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')].find((each) => each.querySelector('.k-menu__label')?.textContent === text)
  if (!option) throw new Error(`no entry "${text}"`)
  click(option)
}

function show(ids: string[]): void {
  act(() => root.render(<MarkRow nodeIds={ids} />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // jsdom lays nothing out: an open list has nothing to scroll into view.
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(sample())
  useUI.setState({ appMode: 'factory' })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the row "What leaves here looks like"', () => {
  it('starts as "As it comes", with no colour beside it, and says what that means in the interface in hand', () => {
    show(['a'])
    expect(row().querySelector('.k-field__label')?.textContent).toBe(ROW_TITLE)
    expect(chosen().textContent).toContain(AS_IT_COMES)
    expect(colourField()).toBeNull()
    expect(hint()).toBe(rowHint(false, 'work', false))
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(hint()).toBe(rowHint(false, 'data', false))
  })

  it('"One colour all the way" marks the shape in a colour no mark has yet, as one undo step, and shows the colour', () => {
    show(['a'])
    const before = steps()
    choose(ONE_COLOUR)
    expect(node('a').mark).toEqual({ color: MARK_COLOURS[0].color })
    expect(steps()).toBe(before + 1)
    expect(chosen().textContent).toContain(ONE_COLOUR)
    expect(colourField()).not.toBeNull()
    expect(hint()).toBe(rowHint(true, 'work', false))
    show(['b'])
    choose(ONE_COLOUR)
    expect(node('b').mark).toEqual({ color: MARK_COLOURS[1].color })
  })

  it('says, once another shape of the drawing is marked too, that what comes with that shape’s mark keeps it: the first mark stays', () => {
    show(['a'])
    choose(ONE_COLOUR)
    expect(hint()).not.toContain('another shape’s mark')
    show(['b'])
    choose(ONE_COLOUR)
    expect(hint()).toBe(rowHint(true, 'work', true))
    expect(hint()).toContain('Work that comes here with another shape’s mark keeps that mark')
    show(['a'])
    expect(hint()).toBe(rowHint(true, 'work', true))
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(hint()).toBe(rowHint(true, 'data', true))
    expect(hint()).toContain('Data that comes here with another shape’s colour keeps that colour')
    // Both in hand: no other shape of the drawing is marked.
    show(['a', 'b'])
    expect(hint()).toBe(rowHint(null, 'data', false))
  })

  it('"As it comes" takes the mark away whole', () => {
    show(['a'])
    choose(ONE_COLOUR)
    choose(AS_IT_COMES)
    expect('mark' in node('a')).toBe(false)
    expect(colourField()).toBeNull()
  })

  it('offers the icon and the form of the tile once the shape is marked, and in AI factory alone: Basic draws a dot', () => {
    show(['a'])
    expect(list(ICON_LABEL)).toBeNull()
    choose(ONE_COLOUR)
    expect(list(ICON_LABEL)?.textContent).toContain(KIND_ICON)
    expect(list(FORM_LABEL)?.textContent).toContain(USUAL_FORM)
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(list(ICON_LABEL)).toBeNull()
    expect(list(FORM_LABEL)).toBeNull()
  })

  it('sets the icon and the form beside the colour, each as one undo step; "Icon of its kind" and "Usual tile" take them off again', () => {
    show(['a'])
    choose(ONE_COLOUR)
    const before = steps()
    choose('Rocket', list(ICON_LABEL))
    choose(FORM_NAMES.diamond, list(FORM_LABEL))
    expect(node('a').mark).toEqual({ color: MARK_COLOURS[0].color, glyph: 'rocket', form: 'diamond' })
    expect(steps()).toBe(before + 2)
    expect(list(ICON_LABEL)?.textContent).toContain('Rocket')
    expect(list(FORM_LABEL)?.textContent).toContain(FORM_NAMES.diamond)
    choose(KIND_ICON, list(ICON_LABEL))
    choose(USUAL_FORM, list(FORM_LABEL))
    expect(node('a').mark).toEqual({ color: MARK_COLOURS[0].color })
  })

  it('gives several marked shapes one icon and keeps each its colour; a shape with no mark among them stays as it comes', () => {
    show(['a'])
    choose(ONE_COLOUR)
    show(['b'])
    choose(ONE_COLOUR)
    show(['a', 'b', 'c'])
    choose('Bug', list(ICON_LABEL))
    expect(node('a').mark).toEqual({ color: MARK_COLOURS[0].color, glyph: 'bug' })
    expect(node('b').mark).toEqual({ color: MARK_COLOURS[1].color, glyph: 'bug' })
    expect('mark' in node('c')).toBe(false)
  })

  it('says, with several shapes in hand, how many it marked and how many of them take no part in a run or are budgets', () => {
    const said = () => useUI.getState().toasts.map((toast) => toast.message)
    const layerId = useDoc.getState().doc.layers[0].id
    // A note takes no part in a run by what it is, and no work passes through a budget: the panel hands the row the other three.
    act(() => {
      useDoc.getState().addNode({ id: 'n', layerId, kind: 'note' })
      useDoc.getState().addNode({ id: 'k', layerId, concept: 'budget' })
      useUI.getState().select({ nodeIds: ['a', 'b', 'c', 'n', 'k'], edgeIds: [] })
    })
    show(['a', 'b', 'c'])
    choose(ONE_COLOUR)
    expect(said()).toContain(shapesMarked(3, 1, 1))
    expect(shapesMarked(3, 1, 1)).toBe('Marked 3 shapes; 1 takes no part in a run; 1 is a budget, which no work passes through')
    expect(shapesMarked(38, 2, 0)).toBe('Marked 38 shapes; 2 take no part in a run')
    expect(['n', 'k'].map((id) => node(id).mark)).toEqual([undefined, undefined])
  })

  it('says nothing with one shape in hand: the row itself shows what was set', () => {
    const before = useUI.getState().toasts.length
    act(() => useUI.getState().select({ nodeIds: ['a'], edgeIds: [] }))
    show(['a'])
    choose(ONE_COLOUR)
    expect(useUI.getState().toasts).toHaveLength(before)
  })

  it('reads "Mixed" for shapes that do not agree, and what is chosen next is set on all of them', () => {
    show(['a'])
    choose(ONE_COLOUR)
    show(['a', 'b'])
    expect(chosen().textContent).toContain('Mixed')
    expect(hint()).toBe('These shapes are not marked alike. What you choose here is set on all of them.')
    choose(ONE_COLOUR)
    expect(node('a').mark).toEqual(node('b').mark)
    expect(node('b').mark).toBeDefined()
  })
})

describe('the row in Basic, where data starts at two or more shapes', () => {
  // A new diagram has a dark canvas: a and b get the first two colours of Auto's list for it (workMark/auto.ts).
  const [FIRST, SECOND] = AUTO_ON_DARK

  /** a and b each send to h. */
  function twoStarts(): ArchDocument {
    return docOf(
      [
        { id: 'a', kind: 'box', x: 0, z: 0 },
        { id: 'b', kind: 'box', x: 0, z: 200 },
        { id: 'h', kind: 'box', x: 240, z: 0 },
      ],
      [
        { id: 'ah', source: 'a', target: 'h' },
        { id: 'bh', source: 'b', target: 'h' },
      ],
    )
  }

  const autoDot = () => row().querySelector<HTMLElement>('.work-mark-row__auto')
  const dotColour = () => autoDot()?.querySelector('svg > g')?.getAttribute('fill')

  beforeEach(() => {
    useDoc.getState().setDocument(twoStarts())
    useUI.setState({ appMode: 'basic' })
  })

  it('reads "Auto" with a dot of the colour that Auto gives what leaves the shape, named for who cannot see it, and says why', () => {
    show(['a'])
    expect(chosen().textContent).toContain(AUTO)
    expect(dotColour()).toBe(FIRST.color)
    expect(autoDot()?.getAttribute('aria-label')).toBe(autoColourNamed(FIRST.name))
    expect(colourField()).toBeNull()
    expect(hint()).toBe(AUTO_HINT)
    expect(hint()).toContain(ONE_COLOUR)
  })

  it('on a light canvas the dot has the colour of the light list, named by the name that list gives it, and "One colour all the way" writes that colour', () => {
    act(() => useDoc.getState().updateSettings({ background: '#f3f5f9' }))
    show(['a'])
    expect(dotColour()).toBe(AUTO_ON_LIGHT[0].color)
    expect(autoDot()?.getAttribute('aria-label')).toBe(autoColourNamed(AUTO_ON_LIGHT[0].name))
    choose(ONE_COLOUR)
    expect(node('a').mark).toEqual({ color: AUTO_ON_LIGHT[0].color })
    // The mark is the hand's from now on: it stays when the canvas turns dark again.
    act(() => useDoc.getState().updateSettings({ background: '#0f2440' }))
    expect(node('a').mark).toEqual({ color: AUTO_ON_LIGHT[0].color })
  })

  it('reads "Auto" with no dot and the line of every day for a shape that Auto gives no colour', () => {
    show(['h'])
    expect(chosen().textContent).toContain(AUTO)
    expect(autoDot()).toBeNull()
    expect(hint()).toBe(rowHint(false, 'data', false))
  })

  it('shows no dot for two starting points in hand: Auto gives them two colours', () => {
    show(['a', 'b'])
    expect(chosen().textContent).toContain(AUTO)
    expect(autoDot()).toBeNull()
    expect(hint()).toBe(rowHint(false, 'data', false))
  })

  it('"One colour all the way" writes the colour that Auto gave as one undo step, and "Auto" takes the mark away again', () => {
    show(['a'])
    const before = steps()
    choose(ONE_COLOUR)
    expect(node('a').mark).toEqual({ color: FIRST.color })
    expect(steps()).toBe(before + 1)
    expect(autoDot()).toBeNull()
    expect(colourField()).not.toBeNull()
    // The other starting point keeps the colour that Auto gave it.
    show(['b'])
    expect(dotColour()).toBe(SECOND.color)
    show(['a'])
    choose(AUTO)
    expect('mark' in node('a')).toBe(false)
    expect(dotColour()).toBe(FIRST.color)
  })

  it('hears a connector that goes: with one starting point left there is no dot', () => {
    show(['a'])
    expect(dotColour()).toBe(FIRST.color)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, edges: { ah: s.doc.edges.ah } } })))
    expect(autoDot()).toBeNull()
    expect(hint()).toBe(rowHint(false, 'data', false))
  })

  it('in AI factory reads "As it comes" with no dot for the same shape', () => {
    act(() => useUI.setState({ appMode: 'factory' }))
    show(['a'])
    expect(chosen().textContent).toContain(AS_IT_COMES)
    expect(autoDot()).toBeNull()
    expect(hint()).toBe(rowHint(false, 'work', false))
  })
})

describe('the row in Basic, of a shape at which data comes into the diagram from outside', () => {
  // A and B send to V from above, in the first two colours of Auto's list for a dark canvas; the inside of V is on the stage.
  const [FIRST] = AUTO_ON_DARK
  const autoDot = () => row().querySelector<HTMLElement>('.work-mark-row__auto')

  /** Opens the inside of V; `tied` says the shape inside that the line of B comes in at, where it is not S. */
  function inside(tied?: 't'): void {
    const above = twoAbove()
    if (tied) above.edges.bv.target.inside = tied
    useDoc.getState().setDocument(above)
    useUI.setState({ appMode: 'basic' })
    useDoc.getState().enterDiagram('v')
  }

  it('reads "Auto" with no dot where several colours come in, and says that the data keeps the colours it has outside', () => {
    inside()
    show(['s'])
    expect(chosen().textContent).toContain(AUTO)
    expect(autoDot()).toBeNull()
    expect(hint()).toBe(COMES_IN_HINT)
    expect(hint()).toContain(ONE_COLOUR)
  })

  it('shows a dot of the colour where one colour comes in, and "One colour all the way" writes that colour', () => {
    inside('t')
    show(['s'])
    expect(autoDot()?.querySelector('svg > g')?.getAttribute('fill')).toBe(FIRST.color)
    expect(autoDot()?.getAttribute('aria-label')).toBe(autoColourNamed(FIRST.name))
    expect(hint()).toBe(COMES_IN_HINT)
    choose(ONE_COLOUR)
    expect(node('s').mark).toEqual({ color: FIRST.color })
  })

  it('reads the line of every day at a shape of the inside where nothing comes in', () => {
    inside()
    show(['t'])
    expect(chosen().textContent).toContain(AUTO)
    expect(hint()).toBe(rowHint(false, 'data', false))
  })
})
