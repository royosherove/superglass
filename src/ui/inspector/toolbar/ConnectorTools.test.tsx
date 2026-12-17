// @vitest-environment jsdom
import { act, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { registerCommands, unregisterCommands } from '../../../commands/registry'
import { EDIT_LABEL } from '../../../commands/renameWords'
import { REVERSE_TITLE } from '../../../commands/reverseConnectors'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { resolveEdgeFactory } from '../../../model/factory'
import type { ArchDocument, ID } from '../../../model/types'
import { loadSample } from '../../../samples'
import { BENT, bentFixture, PILOT, showPhase, TODAY } from '../../../scene/handles/bentTestkit'
import { useDoc } from '../../../store/docStore'
import { useSelectedEdges } from '../../../store/selectors'
import { startStoreSync } from '../../../store/sync'
import { useUI } from '../../../store/uiStore'
import { loopsOf } from '../../connectors/handling/loops'
import { Toolbar } from '../../kit'
import { BOTH_ENDS, CONNECTOR_DASHES, CONNECTOR_PATH } from '../options'
import { ConnectorTools } from './ConnectorTools'

/**
 * What the floating toolbar offers for connectors, wired to the real stores in a DOM without layout (so without
 * the scene that places the bar). No commands are registered unless a test registers one: the buttons then take
 * their fallback path, straight to the stores.
 */

function sample(): ArchDocument {
  const doc = createDocument('Connector toolbar test')
  doc.settings.shapeTheme = 'classic'
  const layerId = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId, kind: 'box', x: 0, z: 0, label: 'Alpha' })
  doc.nodes.b = createNode({ id: 'b', layerId, kind: 'box', x: 400, z: 0, label: 'Beta' })
  doc.nodes.c = createNode({ id: 'c', layerId, kind: 'box', x: 400, z: 300, label: 'Gamma' })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c', routing: 'straight', style: { width: 4, dash: 'dashed' } })
  return doc
}

function Bar() {
  const edges = useSelectedEdges()
  const ids = useMemo(() => edges.map((e) => e.id), [edges])
  if (edges.length === 0) return null
  return (
    <Toolbar aria-label="Selection">
      <ConnectorTools edges={edges} ids={ids} away="top" />
    </Toolbar>
  )
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void
/** Commands a test registered, to be taken back when it is over. */
let registered: string[]

const doc = () => useDoc.getState().doc
const undo = () => act(() => useDoc.getState().undo())
const pastLength = () => useDoc.getState().past.length
const select = (edgeIds: ID[]) => act(() => useUI.getState().select({ edgeIds }))
const barButtons = () => [...host.querySelectorAll<HTMLButtonElement>('button')]
const names = () => barButtons().map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '')
const button = (name: string) => barButtons().find((b) => b.getAttribute('aria-label') === name)
const press = (el: HTMLElement | null | undefined) => {
  if (!el) throw new Error('Nothing to press')
  act(() => el.click())
}
/** The open popover (it is drawn outside the bar, at the end of the page). */
const popover = () => document.querySelector<HTMLElement>('.k-popover')
/** The pictures of the open popover, by name, and which one is marked. */
const pictures = () => [...(popover()?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])]
const picture = (start: string) => pictures().find((p) => (p.getAttribute('aria-label') ?? '').startsWith(start))
const marked = () => pictures().filter((p) => p.getAttribute('aria-checked') === 'true').map((p) => p.getAttribute('aria-label'))
const roleLook = () => popover()?.querySelector<HTMLElement>('[data-testid="connector-role-look"]') ?? null

/** Types into a controlled input the way a browser would, then commits it with Enter. */
function typeNumber(input: HTMLInputElement, text: string): void {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    input.focus()
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
}

function register(id: string, keys: string[], run: () => void = () => {}): void {
  registerCommands([{ id, title: id, group: 'Style', keys, run }])
  registered.push(id)
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView ??= () => {}
  registered = []
  useDoc.getState().setDocument(sample())
  useUI.setState({
    appMode: 'basic',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: doc().layers[0].id,
    editing: null,
    diagramTransition: null,
  })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Bar />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
  unregisterCommands(registered)
})

describe('the toolbar by a selected connector', () => {
  it('has the colour, the two pickers, the ends, reverse, the text and delete, in that order', () => {
    select(['ab'])
    expect(names()).toEqual(['Line colour: Auto', CONNECTOR_PATH, CONNECTOR_DASHES, 'Arrowheads', BOTH_ENDS, REVERSE_TITLE, EDIT_LABEL, 'Delete'])
    expect([...host.querySelectorAll('[role="group"]')].map((g) => g.getAttribute('aria-label'))).toEqual([
      'Line',
      'Direction',
      'Text and bend points',
      'Actions',
    ])
  })

  it('shows the chord of each command on its control, and none where a command has no key', () => {
    register('style.cycleRouting', ['Shift+E'])
    register('style.cycleDash', ['Shift+D'])
    register('edit.text', ['Shift+Enter', 'F2'])
    register('edge.clearBends', [])
    act(() => useDoc.getState().updateEdge('ab', { waypoints: [{ x: 200, z: 80 }] }))
    select(['ab'])
    expect(button(CONNECTOR_PATH)?.getAttribute('aria-keyshortcuts')).toBe('Shift+E')
    expect(button(CONNECTOR_DASHES)?.getAttribute('aria-keyshortcuts')).toBe('Shift+D')
    expect(button(EDIT_LABEL)?.getAttribute('aria-keyshortcuts')).toBe('Shift+Enter')
    expect(button('Remove all bend points')?.hasAttribute('aria-keyshortcuts')).toBe(false)
  })
})

describe('"Remove all bend points" on the toolbar by a selected connector', () => {
  it('is there while the connector shows bend points, and not while the phase shown draws it without them', () => {
    act(() => useDoc.getState().setDocument(bentFixture()))
    onTestFinished(() => act(() => showPhase(null)))
    select([BENT])
    const offered = () => names().includes('Remove all bend points')
    expect(offered()).toBe(true)
    act(() => showPhase(PILOT))
    expect(offered()).toBe(false)
    act(() => showPhase(TODAY))
    expect(offered()).toBe(true)
  })
})

describe('"Reverse" on the toolbar by a selected connector', () => {
  /** The element that holds the word, as the kit's button draws it. */
  const word = () => button(REVERSE_TITLE)?.querySelector('.k-btn__label')

  it('says its word beside its picture, and has the command’s whole name for a screen reader', () => {
    select(['ab'])
    expect(word()?.textContent).toBe('Reverse')
    expect(button(REVERSE_TITLE)?.querySelector('svg')).not.toBeNull()
  })

  it('runs the command, and says its key to a screen reader', () => {
    const run = vi.fn()
    register('style.reverse', ['Shift+X'], run)
    select(['ab', 'bc'])
    expect(button(REVERSE_TITLE)?.getAttribute('aria-keyshortcuts')).toBe('Shift+X')
    press(button(REVERSE_TITLE))
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('wears the class and holds its word in the element that the stylesheet names (ReverseButton.css.test.ts)', () => {
    select(['ab'])
    expect(button(REVERSE_TITLE)?.classList.contains('seltool__reverse')).toBe(true)
    expect(word()).not.toBeNull()
  })
})

describe('the kind of line', () => {
  it('opens three pictures in the order Shift+E goes round, with the one in force marked', () => {
    select(['ab'])
    press(button(CONNECTOR_PATH))
    expect(popover()?.getAttribute('aria-label')).toBe(CONNECTOR_PATH)
    expect(pictures().map((p) => p.getAttribute('aria-label'))).toEqual([
      'Right-angled',
      'Straight',
      'Curved: one bow where the two ends face each other, rounded corners elsewhere',
    ])
    expect(marked()).toEqual(['Right-angled'])
  })

  it('sets the kind with one click, each an undo step of its own, and files nothing for the kind in force', () => {
    select(['ab'])
    press(button(CONNECTOR_PATH))
    press(picture('Curved'))
    expect(doc().edges.ab.routing).toBe('curved')
    expect(marked()).toEqual(['Curved: one bow where the two ends face each other, rounded corners elsewhere'])
    press(picture('Straight'))
    expect(doc().edges.ab.routing).toBe('straight')
    press(picture('Right-angled'))
    expect(doc().edges.ab.routing).toBe('orthogonal')
    expect(pastLength()).toBe(3)
    press(picture('Right-angled'))
    expect(pastLength()).toBe(3)
    undo()
    expect(doc().edges.ab.routing).toBe('straight')
  })

  it('marks no picture for connectors of different kinds, sets all with one click and brings all back with one undo', () => {
    const before = doc()
    select(['ab', 'bc'])
    press(button(CONNECTOR_PATH))
    expect(marked()).toEqual([])
    press(picture('Curved'))
    expect([doc().edges.ab.routing, doc().edges.bc.routing]).toEqual(['curved', 'curved'])
    expect(marked()).toHaveLength(1)
    expect(pastLength()).toBe(1)
    undo()
    expect(doc()).toBe(before)
  })

  it('wears the kind in force on its button', () => {
    select(['bc'])
    const worn = () => button(CONNECTOR_PATH)?.querySelector('path')?.getAttribute('d')
    const straight = worn()
    press(button(CONNECTOR_PATH))
    press(picture('Right-angled'))
    expect(worn()).not.toBe(straight)
  })

  it('gives back, with a change to right-angled, the bend point that would make the line loop: one undo step', () => {
    // A straight connector that was pulled once holds one bend point, here a little off the line and near its end.
    act(() => useDoc.getState().updateEdge('ab', { routing: 'straight', waypoints: [{ x: 300, z: 10 }] }))
    const before = doc()
    // Right-angled through that one point the line would turn back on itself.
    const through = { ...before, edges: { ...before.edges, ab: { ...before.edges.ab, routing: 'orthogonal' as const } } }
    expect(loopsOf(through, 'ab')).toBeGreaterThan(0)

    select(['ab'])
    const steps = pastLength()
    press(button(CONNECTOR_PATH))
    press(picture('Right-angled'))
    expect(doc().edges.ab.routing).toBe('orthogonal')
    expect(doc().edges.ab.waypoints).toBeUndefined()
    expect(loopsOf(doc(), 'ab')).toBe(0)
    expect(pastLength()).toBe(steps + 1)
    undo()
    expect(doc()).toBe(before)
  })

  it('keeps the bend points through every other change of kind, and those of a right-angled line that does not loop', () => {
    // Two corners of a right-angled detour: the line goes out, along and back in without turning on itself.
    const detour = [
      { x: 200, z: -120 },
      { x: 200, z: 0 },
    ]
    act(() => useDoc.getState().updateEdge('ab', { waypoints: detour }))
    select(['ab'])
    press(button(CONNECTOR_PATH))
    press(picture('Curved'))
    expect(doc().edges.ab.waypoints).toEqual(detour)
    press(picture('Straight'))
    expect(doc().edges.ab.waypoints).toEqual(detour)
    const loops = loopsOf({ ...doc(), edges: { ...doc().edges, ab: { ...doc().edges.ab, routing: 'orthogonal' } } }, 'ab')
    press(picture('Right-angled'))
    if (loops === 0) expect(doc().edges.ab.waypoints).toEqual(detour)
    expect(loopsOf(doc(), 'ab')).toBe(0)
  })
})

describe('the line style', () => {
  it('sets the dashes with one click and marks the ones in force', () => {
    select(['ab'])
    press(button(CONNECTOR_DASHES))
    expect(popover()?.getAttribute('aria-label')).toBe(CONNECTOR_DASHES)
    expect([...popover()!.querySelectorAll('.k-field__label')].map((el) => el.textContent)).toEqual(['Dashes', 'Width'])
    expect(marked()).toEqual(['Solid', 'Width 2.5'])
    press(picture('Dashed'))
    expect(doc().edges.ab.style.dash).toBe('dashed')
    press(picture('Dotted'))
    expect(doc().edges.ab.style.dash).toBe('dotted')
    press(picture('Solid'))
    expect(doc().edges.ab.style.dash).toBe('solid')
    expect(pastLength()).toBe(3)
  })

  it('offers four widths as pictures and any other as a number, each one undo step', () => {
    select(['ab'])
    press(button(CONNECTOR_DASHES))
    const widths: number[] = []
    for (const name of ['Width 1.5', 'Width 2.5', 'Width 4', 'Width 6']) {
      press(picture(name))
      widths.push(doc().edges.ab.style.width)
    }
    expect(widths).toEqual([1.5, 2.5, 4, 6])
    expect(pastLength()).toBe(4)
    // The width in force files nothing when its picture is pressed again.
    press(picture('Width 6'))
    expect(pastLength()).toBe(4)

    const field = popover()!.querySelector<HTMLInputElement>('input[aria-label="Line width"]')!
    expect(field.value).toBe('6')
    typeNumber(field, '3.5')
    expect(doc().edges.ab.style.width).toBe(3.5)
    expect(pastLength()).toBe(5)
    // A width that is none of the four marks no picture; the dashes stay marked.
    expect(marked()).toEqual(['Solid'])
    typeNumber(field, '90')
    expect(doc().edges.ab.style.width).toBe(40)
    undo()
    undo()
    expect(doc().edges.ab.style.width).toBe(6)
  })

  it('marks nothing where the selected connectors differ, and one click sets them all', () => {
    const before = doc()
    select(['ab', 'bc'])
    press(button(CONNECTOR_DASHES))
    expect(marked()).toEqual([])
    expect(popover()!.querySelector<HTMLInputElement>('input[aria-label="Line width"]')!.value).toBe('')
    press(picture('Width 4'))
    expect([doc().edges.ab.style.width, doc().edges.bc.style.width]).toEqual([4, 4])
    expect(marked()).toEqual(['Width 4'])
    press(picture('Dotted'))
    expect([doc().edges.ab.style.dash, doc().edges.bc.style.dash]).toEqual(['dotted', 'dotted'])
    expect(pastLength()).toBe(2)
    undo()
    undo()
    expect(doc()).toBe(before)
  })

  it('marks a width picture only for exactly its width: a line a hair off marks none and takes the picture with one click', () => {
    act(() => useDoc.getState().updateEdge('ab', { style: { width: 2.47 } }))
    select(['ab'])
    press(button(CONNECTOR_DASHES))
    // The number reads to two decimals, as the panel's does; the picture is not claimed.
    expect(popover()!.querySelector<HTMLInputElement>('input[aria-label="Line width"]')!.value).toBe('2.47')
    expect(marked()).toEqual(['Solid'])
    press(picture('Width 2.5'))
    expect(doc().edges.ab.style.width).toBe(2.5)
    expect(marked()).toEqual(['Solid', 'Width 2.5'])
  })

  it('shows a width of 1.75 as it is, and one step up and one step down lead back to it', () => {
    // 1.75 is the width the look of a call has: read as 1.8 it stepped to 2.3 and back to 1.8, a look of one's own.
    act(() => useDoc.getState().updateEdge('ab', { style: { width: 1.75 } }))
    select(['ab'])
    press(button(CONNECTOR_DASHES))
    const field = popover()!.querySelector<HTMLInputElement>('input[aria-label="Line width"]')!
    expect(field.value).toBe('1.75')
    const key = (name: string) => act(() => void field.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
    act(() => field.focus())
    key('ArrowUp')
    expect(doc().edges.ab.style.width).toBe(2.25)
    expect(field.value).toBe('2.25')
    key('ArrowDown')
    expect(doc().edges.ab.style.width).toBe(1.75)
    expect(field.value).toBe('1.75')
    // A width with one decimal or none reads as before.
    typeNumber(field, '3.5')
    expect(field.value).toBe('3.5')
    press(picture('Width 4'))
    expect(field.value).toBe('4')
  })

  it('draws a dotted line as dots that can be seen: thicker than the line, with room between them', () => {
    select(['ab'])
    press(button(CONNECTOR_DASHES))
    const dots = picture('Dotted')!.querySelector('path')!
    const [dot, pitch] = dots.getAttribute('stroke-dasharray')!.split(' ').map(Number)
    const across = Number(dots.getAttribute('stroke-width'))
    // At 16 px a picture is two thirds of its 24 units: each dot at least 2 px across, and as much room between two.
    expect((across * 16) / 24).toBeGreaterThanOrEqual(2)
    expect(((pitch + dot - across) * 16) / 24).toBeGreaterThanOrEqual(2)
    // Four dots fit the picture: the fourth begins before the line ends.
    const length = Number(/h([\d.]+)$/.exec(dots.getAttribute('d')!)![1])
    expect(Math.floor(length / (dot + pitch)) + 1).toBe(4)
    // The dashed and the solid pictures keep the stroke every picture has.
    expect(picture('Dashed')!.querySelector('path')!.hasAttribute('stroke-width')).toBe(false)
    expect(picture('Solid')!.querySelector('path')!.hasAttribute('stroke-dasharray')).toBe(false)
    // The button wears the dots too.
    press(picture('Dotted'))
    expect(button(CONNECTOR_DASHES)!.querySelector('path')!.getAttribute('stroke-width')).toBe(String(across))
  })

  it('wears the dashes in force on its button', () => {
    select(['ab'])
    const worn = () => button(CONNECTOR_DASHES)?.querySelector('path')?.getAttribute('stroke-dasharray')
    expect(worn()).toBeNull()
    press(button(CONNECTOR_DASHES))
    press(picture('Dashed'))
    expect(worn()).not.toBeNull()
  })
})

describe('the ends', () => {
  it('are Start and End, each None, Arrow, Dot or Bar', () => {
    select(['ab'])
    press(button('Arrowheads'))
    expect(pictures().map((p) => p.getAttribute('aria-label'))).toEqual(['None', 'Arrow', 'Dot', 'Bar', 'None', 'Arrow', 'Dot', 'Bar'])
    press(pictures()[2])
    expect(doc().edges.ab.style.arrowStart).toBe('dot')
    press(pictures()[4])
    expect(doc().edges.ab.style.arrowEnd).toBe('none')
    expect(pastLength()).toBe(2)
  })

  it('give an end a bar in one click and one undo step, at either end, and mark it as the end in force', () => {
    select(['ab'])
    press(button('Arrowheads'))
    const before = JSON.parse(JSON.stringify(doc().edges.ab))
    press(pictures()[3])
    expect(doc().edges.ab.style).toMatchObject({ arrowStart: 'bar', arrowEnd: before.style.arrowEnd })
    expect(pastLength()).toBe(1)
    press(pictures()[7])
    expect(doc().edges.ab.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar' })
    expect(pastLength()).toBe(2)
    // The picture of the end in force is the one that is marked, at each end.
    expect(marked()).toEqual(['Bar', 'Bar'])
    // Nothing but the two ends changed, which the connector now says were picked, and each step is taken back alone.
    expect({ ...doc().edges.ab, style: { ...doc().edges.ab.style, arrowStart: before.style.arrowStart, arrowEnd: before.style.arrowEnd } }).toEqual({ ...before, headsSaid: 'both' })
    undo()
    expect(doc().edges.ab.style).toMatchObject({ arrowStart: 'bar', arrowEnd: before.style.arrowEnd })
    undo()
    expect(doc().edges.ab).toEqual(before)
  })

  it('give several connectors a bar in one click and one undo step, and mark no picture while their ends differ', () => {
    act(() => useDoc.getState().updateEdge('bc', { style: { arrowEnd: 'dot' } }))
    const steps = pastLength()
    select(['ab', 'bc'])
    press(button('Arrowheads'))
    // Their near ends are both none; their far ends are an arrow and a dot: no picture of End is marked.
    expect(marked()).toEqual(['None'])
    press(pictures()[7])
    expect([doc().edges.ab.style.arrowEnd, doc().edges.bc.style.arrowEnd]).toEqual(['bar', 'bar'])
    expect(pastLength()).toBe(steps + 1)
    expect(marked()).toEqual(['None', 'Bar'])
    undo()
    expect([doc().edges.ab.style.arrowEnd, doc().edges.bc.style.arrowEnd]).toEqual(['arrow', 'dot'])
  })
})

describe('"Arrow at both ends"', () => {
  const both = () => button(BOTH_ENDS)
  const pressed = () => both()?.getAttribute('aria-pressed')
  const heads = (id: ID) => [doc().edges[id].style.arrowStart, doc().edges[id].style.arrowEnd]

  it('stands right after "Arrowheads" under its one name, with no key, and is not pressed on a new connector', () => {
    select(['ab'])
    expect(names().indexOf(BOTH_ENDS)).toBe(names().indexOf('Arrowheads') + 1)
    expect(BOTH_ENDS).toBe('Arrow at both ends')
    expect(both()?.getAttribute('aria-keyshortcuts')).toBeNull()
    expect(pressed()).toBe('false')
  })

  it('gives a new connector an arrow at both ends in one click and one undo step, and then stands pressed', () => {
    select(['ab'])
    const before = doc().edges
    press(both())
    expect(heads('ab')).toEqual(['arrow', 'arrow'])
    expect(pastLength()).toBe(1)
    expect(pressed()).toBe('true')
    // Nothing but the head at the start changed, both heads are said by the button, and no other connector changed.
    expect({ ...doc().edges.ab, style: { ...doc().edges.ab.style, arrowStart: 'none' } }).toEqual({ ...before.ab, headsSaid: 'both' })
    expect(doc().edges.bc).toBe(before.bc)
  })

  it('pressed again, takes the arrow at the start away and keeps the one at the end: one undo step more', () => {
    select(['ab'])
    const before = doc().edges.ab
    press(both())
    press(both())
    expect(doc().edges.ab).toEqual({ ...before, headsSaid: 'both' })
    expect(pastLength()).toBe(2)
    expect(pressed()).toBe('false')
  })

  it('turns a dot at the start into an arrow, and a second press leaves no head at the start', () => {
    act(() => useDoc.getState().updateEdge('ab', { style: { arrowStart: 'dot' } }))
    select(['ab'])
    expect(pressed()).toBe('false')
    press(both())
    expect(heads('ab')).toEqual(['arrow', 'arrow'])
    press(both())
    expect(heads('ab')).toEqual(['none', 'arrow'])
  })

  it('stands pressed on a connector that has an arrow at both ends already, and a press leaves the one at the end', () => {
    act(() => useDoc.getState().updateEdge('ab', { style: { arrowStart: 'arrow' } }))
    select(['ab'])
    expect(pressed()).toBe('true')
    press(both())
    expect(heads('ab')).toEqual(['none', 'arrow'])
    expect(pressed()).toBe('false')
  })

  it('stands pressed over several connectors only while each has both arrows, and one click sets them all in one undo step', () => {
    act(() => useDoc.getState().updateEdge('ab', { style: { arrowStart: 'arrow' } }))
    act(() => useDoc.getState().updateEdge('bc', { style: { arrowStart: 'bar', arrowEnd: 'dot' } }))
    const steps = pastLength()
    select(['ab', 'bc'])
    expect(pressed()).toBe('false')
    press(both())
    expect([heads('ab'), heads('bc')]).toEqual([['arrow', 'arrow'], ['arrow', 'arrow']])
    expect(pastLength()).toBe(steps + 1)
    expect(pressed()).toBe('true')
    press(both())
    expect([heads('ab'), heads('bc')]).toEqual([['none', 'arrow'], ['none', 'arrow']])
    expect(pastLength()).toBe(steps + 2)
    expect(pressed()).toBe('false')
  })

  it('follows the diagram: Undo lifts it, and so does an end set in "Arrowheads"', () => {
    select(['ab'])
    press(both())
    undo()
    expect(heads('ab')).toEqual(['none', 'arrow'])
    expect(pressed()).toBe('false')
    press(both())
    press(button('Arrowheads'))
    press(pictures()[2])
    expect(heads('ab')).toEqual(['dot', 'arrow'])
    expect(pressed()).toBe('false')
  })

  it('wears the class that the stylesheet names (BothEndsButton.css.test.ts)', () => {
    select(['ab'])
    expect(both()?.classList.contains('seltool__bothends')).toBe(true)
  })
})

describe('the text', () => {
  it('opens the editor on the line for the one selected connector', () => {
    select(['ab'])
    press(button(EDIT_LABEL))
    expect(useUI.getState().editing).toEqual({ type: 'edge', id: 'ab' })
  })

  it('rests with several connectors selected, and says why', () => {
    select(['ab', 'bc'])
    expect(button(EDIT_LABEL)).toBeUndefined()
    const resting = button('Select one connector to type its text')
    expect(resting?.getAttribute('aria-disabled')).toBe('true')
    press(resting)
    expect(useUI.getState().editing).toBeNull()
  })

  it('runs the command for it when there is one', () => {
    const ran = vi.fn()
    register('edit.text', ['Shift+Enter'], ran)
    select(['ab'])
    press(button(EDIT_LABEL))
    expect(ran).toHaveBeenCalledTimes(1)
    expect(useUI.getState().editing).toBeNull()
  })
})

describe('the bend points', () => {
  it('offers to remove them only while a selected connector has one, and removes all in one undo step', () => {
    select(['ab', 'bc'])
    expect(button('Remove all bend points')).toBeUndefined()
    act(() => useDoc.getState().updateEdge('ab', { waypoints: [{ x: 200, z: 80 }, { x: 260, z: 80 }] }))
    act(() => useDoc.getState().updateEdge('bc', { waypoints: [{ x: 520, z: 150 }] }))
    const before = doc()
    expect(names()).toContain('Remove all bend points')
    const steps = pastLength()
    press(button('Remove all bend points'))
    expect(doc().edges.ab.waypoints).toBeUndefined()
    expect(doc().edges.bc.waypoints).toBeUndefined()
    // The ends stay where they are attached.
    expect(doc().edges.ab.source).toEqual(before.edges.ab.source)
    expect(pastLength()).toBe(steps + 1)
    expect(button('Remove all bend points')).toBeUndefined()
    undo()
    expect(doc()).toBe(before)
  })

  it('runs the command for it when there is one', () => {
    const ran = vi.fn()
    register('edge.clearBends', [], ran)
    act(() => useDoc.getState().updateEdge('ab', { waypoints: [{ x: 200, z: 80 }] }))
    select(['ab'])
    press(button('Remove all bend points'))
    expect(ran).toHaveBeenCalledTimes(1)
    expect(doc().edges.ab.waypoints).toHaveLength(1)
  })
})

describe('in AI factory, a look that follows a role', () => {
  const HAND_OFF = 'e_new_ticket_to_agent'
  const FOLLOWS = 'Dashes, width and ends follow what this connector is in a run until you change one here.'
  const KEPT = 'This connector keeps the look you gave it.'
  const END_STAYS =
    'The end you chose stays. Dashes, width and the other end follow what this connector is in a run. Look of its role makes that end follow again.'
  const ENDS_STAY = 'The ends you chose stay. Dashes and width follow what this connector is in a run. Look of its role makes the ends follow again.'
  const sentence = () => roleLook()?.querySelector('p')?.textContent
  const back = () => roleLook()?.querySelector('button') ?? null

  beforeEach(() => {
    act(() => {
      useDoc.getState().setDocument(loadSample('ticket-to-pull-request') as ArchDocument)
      useUI.setState({ appMode: 'factory', selection: { nodeIds: [], edgeIds: [] } })
    })
  })

  it('says in the popover of the dashes that the look follows the role, until one of the three is changed there', () => {
    select([HAND_OFF])
    press(button(CONNECTOR_DASHES))
    expect(sentence()).toBe(FOLLOWS)
    expect(back()).toBeNull()

    const role = resolveEdgeFactory(doc(), doc().edges[HAND_OFF]).role
    press(picture('Width 6'))
    expect(doc().edges[HAND_OFF].style.width).toBe(6)
    expect(sentence()).toBe(KEPT)
    expect(back()?.textContent).toBe('Look of its role')
    // A changed look never changes what the connector is in a run.
    expect(resolveEdgeFactory(doc(), doc().edges[HAND_OFF]).role).toBe(role)
  })

  it('gives the look of its role back in one undo step: solid, 2.5 wide, an arrow at the far end, none at the near one', () => {
    const asMade = doc().edges[HAND_OFF].style
    act(() => useDoc.getState().updateEdge(HAND_OFF, { style: { width: 6, dash: 'dotted', arrowStart: 'dot', color: '#ff6b63' } }))
    const styled = doc()
    select([HAND_OFF])
    press(button(CONNECTOR_DASHES))
    expect(sentence()).toBe(KEPT)
    const steps = pastLength()
    press(back())
    expect(doc().edges[HAND_OFF].style).toEqual({ ...asMade, color: '#ff6b63' })
    expect(doc().edges[HAND_OFF].style).toMatchObject({ dash: 'solid', width: 2.5, arrowStart: 'none', arrowEnd: 'arrow' })
    expect(sentence()).toBe(FOLLOWS)
    expect(back()).toBeNull()
    expect(pastLength()).toBe(steps + 1)
    // The button is gone, and the keyboard is still in the popover: the next Esc closes it, not the selection.
    expect(popover()?.contains(document.activeElement)).toBe(true)
    act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(popover()).toBeNull()
    expect(useUI.getState().selection.edgeIds).toEqual([HAND_OFF])
    undo()
    expect(doc()).toBe(styled)
  })

  it('says the same in the Arrowheads popover, and that an end chosen there stays while the rest follows', () => {
    select([HAND_OFF])
    press(button('Arrowheads'))
    expect(sentence()).toBe(FOLLOWS)
    press(pictures()[2])
    expect(doc().edges[HAND_OFF].style.arrowStart).toBe('dot')
    expect(sentence()).toBe(END_STAYS)
    press(back())
    expect(doc().edges[HAND_OFF].style.arrowStart).toBe('none')
    expect(sentence()).toBe(FOLLOWS)
  })

  it('says that both ends stay after a click on "Arrow at both ends" and after the second click, until the look of its role is taken', () => {
    select([HAND_OFF])
    press(button('Arrowheads'))
    expect(sentence()).toBe(FOLLOWS)
    press(button(BOTH_ENDS))
    expect(doc().edges[HAND_OFF].style).toMatchObject({ arrowStart: 'arrow', arrowEnd: 'arrow' })
    expect(sentence()).toBe(ENDS_STAY)
    // The second click lays the ends a hand-off is made with, and they are chosen still: they stay until the button gives them back.
    press(button(BOTH_ENDS))
    expect(doc().edges[HAND_OFF]).toMatchObject({ style: { arrowStart: 'none', arrowEnd: 'arrow' }, headsSaid: 'both' })
    expect(sentence()).toBe(ENDS_STAY)
    press(back())
    expect('headsSaid' in doc().edges[HAND_OFF]).toBe(false)
    expect(sentence()).toBe(FOLLOWS)
    expect(back()).toBeNull()
  })

  it('goes on following through a change of kind and of colour', () => {
    select([HAND_OFF])
    press(button(CONNECTOR_PATH))
    press(picture('Curved'))
    act(() => useDoc.getState().updateEdge(HAND_OFF, { style: { color: '#4f8cff' } }))
    press(button(CONNECTOR_PATH))
    press(button(CONNECTOR_DASHES))
    expect(sentence()).toBe(FOLLOWS)
  })

  it('counts the connectors that keep a look of their own among several, and gives all of them their role’s look', () => {
    const others = ['e_agent_to_pull_request', 'e_agent_to_llm_gateway']
    select([HAND_OFF, ...others])
    press(button(CONNECTOR_DASHES))
    expect(sentence()).toBe('Dashes, width and ends follow what these connectors are in a run until you change one here.')
    act(() => useDoc.getState().updateEdge(HAND_OFF, { style: { dash: 'dashed' } }))
    expect(sentence()).toBe('1 of these 3 connectors keeps the look you gave it.')
    expect(back()?.textContent).toBe('Look of their roles')
    act(() => useDoc.getState().updateEdges(others, { style: { width: 6 } }))
    expect(sentence()).toBe('These connectors keep the look you gave them.')
    const steps = pastLength()
    press(back())
    // Each takes the look of its own role: a hand-off's width and a call's.
    expect([HAND_OFF, ...others].map((id) => [doc().edges[id].style.dash, doc().edges[id].style.width])).toEqual([
      ['solid', 2.5],
      ['solid', 2.5],
      ['solid', 1.75],
    ])
    expect(pastLength()).toBe(steps + 1)
  })

  it('says nothing of it in Basic', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    select([HAND_OFF])
    press(button(CONNECTOR_DASHES))
    expect(popover()).not.toBeNull()
    expect(roleLook()).toBeNull()
    press(picture('Width 6'))
    expect(roleLook()).toBeNull()
    press(button(CONNECTOR_DASHES))
    press(button('Arrowheads'))
    expect(popover()).not.toBeNull()
    expect(roleLook()).toBeNull()
  })
})
