// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, node, resetApp, sampleDocument, select, toasts, ui } from '../../commands/defs/testkit'
import { runCommand, shortcutLabel } from '../../commands/registry'
import { defaultShapeTheme } from '../../art/registry'
import { createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { forgetRecentConcepts, rememberConcept } from '../rail/recent'
import { TURN_INTO } from './commands'
import { DOUBLE_CLICK_MS } from './secondPress'
import { TurnIntoDialog } from './TurnIntoDialog'
import { changedToast, OUTLINES_ONLY, ZONES_TOO } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The real dialog of "Change shape…" as the app mounts it, on the commands' small document (a: a rounded box
 * named Client, b: a diamond, c: a cylinder, m: a rounded box on the layer above) with one shape more: cc, a
 * "Claude Code" named by hand and joined to a and to b.
 */

let host: HTMLDivElement
let root: Root
/** Every element that was brought into view, with how. */
let broughtIntoView: Array<{ el: Element; block: string | undefined }> = []

function withClaudeCode(theme?: string): ArchDocument {
  const drawing = sampleDocument()
  if (theme) drawing.settings.shapeTheme = theme
  drawing.nodes.cc = { ...createNode({ id: 'cc', layerId: 'base', concept: 'claude-code', theme: drawing.settings.shapeTheme, x: 240, z: 300 }), label: 'Our coder' }
  drawing.edges.acc = createEdge({ id: 'acc', source: 'a', target: 'cc' })
  drawing.edges.ccb = createEdge({ id: 'ccb', source: 'cc', target: 'b' })
  return drawing
}

beforeAll(() => {
  Element.prototype.scrollIntoView = function (this: Element, how?: boolean | ScrollIntoViewOptions) {
    broughtIntoView.push({ el: this, block: typeof how === 'object' ? how.block : undefined })
  }
  // jsdom knows no pointer capture, which a row of the list lets go of when the pointer goes down on it.
  Element.prototype.hasPointerCapture = () => false
  registerAllCommands()
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  forgetRecentConcepts()
  resetApp(withClaudeCode())
  broughtIntoView = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<TurnIntoDialog />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
})

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const search = () => $<HTMLInputElement>('[data-wrap-search]')!
const title = () => $('[role="dialog"] h2, [role="dialog"] [id$="-title"]')?.textContent
const now = () => $('[data-turn-into-now]')?.textContent
const sections = () => [...document.querySelectorAll('[data-turn-into] [data-section]')].map((section) => section.getAttribute('data-section'))
/** The row the keyboard is on: the one Enter chooses. */
const lit = () => $('[data-turn-into] [role="option"][aria-selected="true"]')
const litName = () => lit()?.querySelector('.pick__name')?.textContent
/** The rows marked as what the shapes are, by their names. */
const marked = () => [...document.querySelectorAll('[data-turn-into] .pick.is-armed')].map((row) => row.querySelector('.pick__name')?.textContent)
const sectionOf = (row: Element | null) => row?.closest('[data-section]')?.getAttribute('data-section')
const steps = () => useDoc.getState().past.length

/** Selects, runs the command and lets the dialog's body arrive. */
async function open(nodeIds: string[]): Promise<void> {
  select(nodeIds)
  await act(async () => {
    runCommand(TURN_INTO)
    await import('./TurnIntoBody')
    await new Promise((done) => setTimeout(done, 0))
  })
}

function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(search(), text)
    search().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** One press of the pointer's main button on `target`, at a place of the window: its down and its click. */
function press(target: Element, clientX: number, clientY: number): void {
  for (const type of ['pointerdown', 'click']) act(() => void target.dispatchEvent(new MouseEvent(type, { clientX, clientY, bubbles: true, cancelable: true })))
}

/** Holds the page's animation frames back: the waiting ones run when `come()` is called. */
function heldFrames(): { come: () => void } {
  const waiting = new Map<number, FrameRequestCallback>()
  let last = 0
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    waiting.set(++last, run)
    return last
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void waiting.delete(id))
  return {
    come: () =>
      act(() => {
        const runs = [...waiting.values()]
        waiting.clear()
        for (const run of runs) run(performance.now())
      }),
  }
}

function key(k: string, target: Element = search()): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
  act(() => void target.dispatchEvent(event))
  return event
}

describe('the dialog of "Change shape…" opens on what the shape is', () => {
  it('is not on the page until the command runs', () => {
    expect($('[role="dialog"]')).toBeNull()
  })

  it('names the shape, says what it is now, and has its own row lit and marked, the keyboard in the search', async () => {
    await open(['cc'])
    expect(ui().dialog).toBe('turnInto')
    expect(title()).toBe('Change the shape of Our coder')
    expect(now()).toBe('Now: Claude Code')
    expect(litName()).toBe('Claude Code')
    expect(marked()).toEqual(['Claude Code'])
    expect(document.activeElement).toBe(search())
    // AI factory, a ready-made shape: the catalogue first, the basic outlines last.
    expect(sections()[0]).not.toBe('Basic shapes')
    expect(sections().at(-1)).toBe('Basic shapes')
  })

  it('brings the row into view with its section at the head of the list, before any key', async () => {
    await open(['cc'])
    // The section's first row goes to the head of the list: its heading stays over it, the lit row under it.
    const first = lit()!.closest('[data-section]')!.querySelector('[role="option"]')!
    expect(sectionOf(lit())).toBe('Harnesses')
    expect(broughtIntoView.slice(0, 2)).toEqual([
      { el: first, block: 'start' },
      { el: lit(), block: 'nearest' },
    ])
  })

  it('lights the row in its own section where the shape is also among the recently used', async () => {
    rememberConcept('queue')
    rememberConcept('claude-code')
    await open(['cc'])
    expect(sections()[0]).toBe('Recently used')
    expect(marked()).toEqual(['Claude Code', 'Claude Code'])
    expect(sectionOf(lit())).toBe('Harnesses')
  })

  it('for a basic outline has the basic outlines first and opens on that outline', async () => {
    await open(['b'])
    expect(title()).toBe('Change the shape of Route')
    expect(sections()[0]).toBe('Basic shapes')
    expect(litName()).toBe('Diamond')
    expect(marked()).toEqual(['Diamond'])
    expect(now()).toBe('Now: Diamond')
  })

  it('for several shapes of one sort opens on what they all are', async () => {
    await open(['a', 'm'])
    expect(title()).toBe('Change the shape of 2 shapes')
    expect(litName()).toBe('Rounded box')
    expect(marked()).toEqual(['Rounded box'])
  })

  it('for shapes of several sorts marks no row, says so, and frames no row: Enter at once changes nothing and the list stays', async () => {
    await open(['a', 'b', 'cc'])
    expect(title()).toBe('Change the shape of 3 shapes')
    expect(now()).toBe('Now: shapes of several sorts')
    expect(marked()).toEqual([])
    expect(lit()).toBeNull()
    const before = steps()
    expect(key('Enter').defaultPrevented).toBe(true)
    expect(ui().dialog).toBe('turnInto')
    expect(steps()).toBe(before)
    expect(toasts()).toEqual([])
  })

  it('from no row ArrowUp frames the last row of the list', async () => {
    await open(['a', 'b', 'cc'])
    key('ArrowUp')
    expect(lit()).toBe([...document.querySelectorAll('[data-turn-into] [role="option"]')].at(-1))
  })

  it('from no row ArrowDown frames the first row, and Enter then changes every shape in one undo step', async () => {
    await open(['a', 'b', 'cc'])
    key('ArrowDown')
    expect(lit()).toBe($('[data-turn-into] [role="option"]'))
    const before = steps()
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(node('a').concept).toBeDefined()
    expect(new Set(['a', 'b', 'cc'].map((id) => node(id).concept)).size).toBe(1)
    expect(steps()).toBe(before + 1)
    expect(toasts()[0]).toMatch(/^3 shapes changed to .+ turns them back\.$/)
  })

  it('for a picture, which is no row of the list, frames no row: Enter at once leaves it a picture, a search frames its best match, and an emptied search frames none again', async () => {
    act(() => void useDoc.getState().addNode({ id: 'picture', layerId: 'base', kind: 'image', x: 0, z: 600 }))
    await open(['picture'])
    expect(marked()).toEqual([])
    expect(lit()).toBeNull()
    const before = steps()
    key('Enter')
    expect(ui().dialog).toBe('turnInto')
    expect(node('picture').kind).toBe('image')
    expect(steps()).toBe(before)
    type('hexagon')
    expect(litName()).toBe('Hexagon')
    type('')
    expect(lit()).toBeNull()
  })

  it('marks the line "Now: …" with the dot that the row of what the shape is carries in the list', async () => {
    await open(['cc'])
    expect($('[data-turn-into-now]')?.hasAttribute('data-own-mark')).toBe(true)
  })

  it('has no such dot on the line where no row is what the shapes are', async () => {
    await open(['a', 'b', 'cc'])
    expect($('[data-turn-into-now]')?.hasAttribute('data-own-mark')).toBe(false)
  })

  it('in Basic has the basic outlines first for a ready-made shape too, its row lit all the same', async () => {
    act(() => ui().setAppMode('basic'))
    await open(['cc'])
    expect(sections()[0]).toBe('Basic shapes')
    expect(litName()).toBe('Claude Code')
  })

  it('draws the list as tiles in a shape theme with pictures, the own tile lit', async () => {
    act(() => useDoc.getState().setDocument(withClaudeCode(defaultShapeTheme())))
    await open(['cc'])
    expect($('[data-turn-into] .picks--grid')).not.toBeNull()
    expect(litName()).toBe('Claude Code')
  })
})

describe('choosing in the dialog of "Change shape…"', () => {
  it('Enter on the row that is the shape’s own closes and changes nothing: no undo step, no message', async () => {
    await open(['cc'])
    const before = steps()
    const was = node('cc')
    expect(key('Enter').defaultPrevented).toBe(true)
    expect(ui().dialog).toBeNull()
    expect(node('cc')).toBe(was)
    expect(steps()).toBe(before)
    expect(toasts()).toEqual([])
  })

  it('an Enter that the keyboard repeats (the key that asked, still held) takes nothing, whatever row is framed', async () => {
    const heldEnter = (): void => {
      act(() => void search().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })))
    }
    await open(['cc'])
    // On the shape's own row, where a press closes the list: the list stays.
    heldEnter()
    expect(ui().dialog).toBe('turnInto')
    // On another row, where a press changes the shape: the shape stays what it is.
    type('queue')
    heldEnter()
    expect(ui().dialog).toBe('turnInto')
    expect(node('cc').concept).toBe('claude-code')
    expect(toasts()).toEqual([])
  })

  it('typing narrows the list and Enter makes the shape a queue: in its place, with its connectors and the name that was typed, in one undo step', async () => {
    await open(['cc'])
    const before = steps()
    const was = node('cc')
    type('queue')
    expect(litName()).toBe('Queue')
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(node('cc')).toMatchObject({ concept: 'queue', label: 'Our coder', position: was.position, layerId: was.layerId })
    expect(Object.keys(doc().edges).sort()).toEqual(['ab', 'acc', 'bc', 'ccb'])
    expect(doc().edges.acc.target.nodeId).toBe('cc')
    expect(steps()).toBe(before + 1)
    expect(toasts()).toEqual([changedToast(['Our coder'], 'Queue', shortcutLabel('edit.undo'))])
    expect(toasts()[0]).toMatch(/^Our coder changed to Queue\. .+ turns it back\.$/)
    expect(ui().selection.nodeIds).toEqual(['cc'])
    act(() => useDoc.getState().undo())
    expect(node('cc')).toEqual(was)
  })

  it('a shape whose name was still its sort’s own takes the new sort’s name', async () => {
    act(() => useDoc.getState().updateNodes(['cc'], { label: 'Claude Code' }))
    await open(['cc'])
    type('queue')
    key('Enter')
    expect(node('cc').label).toBe('Queue')
    expect(toasts()[0]).toMatch(/^Claude Code changed to Queue\./)
  })

  it('a click on a row changes and closes: to a basic outline by the window’s own command, the ready-made shape given up', async () => {
    await open(['cc'])
    const before = steps()
    act(() => $('[data-turn-into] [data-pick="kind:diamond"]')!.click())
    expect(ui().dialog).toBeNull()
    expect(node('cc')).toMatchObject({ kind: 'diamond', label: 'Our coder' })
    expect(node('cc').concept).toBeUndefined()
    expect(steps()).toBe(before + 1)
    expect(toasts()[0]).toMatch(/^Our coder changed to Diamond\./)
  })

  it('changes every selected shape in one undo step and says how many', async () => {
    await open(['a', 'b', 'cc'])
    const before = steps()
    type('queue')
    key('Enter')
    expect(['a', 'b', 'cc'].map((id) => node(id).concept)).toEqual(['queue', 'queue', 'queue'])
    expect(node('a').label).toBe('Client')
    expect(steps()).toBe(before + 1)
    expect(toasts()[0]).toMatch(/^3 shapes changed to Queue\. .+ turns them back\.$/)
    expect(ui().selection.nodeIds).toEqual(['a', 'b', 'cc'])
  })

  it('leaves a locked shape of the selection as it is, and counts the ones it changed', async () => {
    act(() => useDoc.getState().updateNodes(['a'], { locked: true }))
    await open(['a', 'b'])
    type('queue')
    key('Enter')
    expect(node('a').concept).toBeUndefined()
    expect(node('b').concept).toBe('queue')
    expect(toasts()[0]).toMatch(/^Route changed to Queue\./)
  })

  it('a shape drawn from a picture of its own becomes a hexagon and gives the picture up, in one undo step', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64"><rect x="4" y="4" width="88" height="56" rx="8" fill="#2fc55e" data-role="body"/></svg>'
    act(() => void useDoc.getState().addNode({ id: 'art', layerId: 'base', artSvg: svg, x: 0, z: 600, label: 'Token' }))
    await open(['art'])
    // What it is now is no row of the list: none is marked.
    expect(marked()).toEqual([])
    const before = steps()
    type('hexagon')
    key('Enter')
    expect(node('art').kind).toBe('hexagon')
    expect('artSvg' in node('art')).toBe(false)
    expect(steps()).toBe(before + 1)
  })

  it('a service of AWS is found by a search and becomes the shape', async () => {
    await open(['cc'])
    type('lambda')
    expect(sections()).toContain('AWS')
    act(() => $('[data-turn-into] [data-pick="aws-lambda"]')!.click())
    expect(node('cc')).toMatchObject({ concept: 'aws-lambda', label: 'Our coder' })
  })

  it('PageDown and PageUp take the frame a page of tiles further and back, each time brought into view; at the head of the list a page up stays there', async () => {
    act(() => useDoc.getState().setDocument(withClaudeCode(defaultShapeTheme())))
    await open(['cc'])
    const own = lit()
    broughtIntoView = []
    expect(key('PageDown').defaultPrevented).toBe(true)
    expect(lit()).not.toBe(own)
    expect(broughtIntoView.at(-1)).toEqual({ el: lit(), block: 'nearest' })
    key('PageUp')
    expect(lit()).toBe(own)
    for (let pages = 0; pages < 40; pages++) key('PageUp')
    const top = lit()
    expect(sectionOf(top)).toBe(sections()[0])
    key('PageUp')
    expect(lit()).toBe(top)
  })

  it('in a list of lines PageDown takes the frame eight lines further', async () => {
    await open(['b'])
    const rows = [...document.querySelectorAll('[data-turn-into] [role="option"]')]
    const from = rows.indexOf(lit()!)
    key('PageDown')
    expect(rows.indexOf(lit()!)).toBe(from + 8)
  })

  it('Esc empties a search first, then closes, and nothing has changed', async () => {
    await open(['cc'])
    const was = node('cc')
    const before = steps()
    type('queue')
    expect(key('Escape').defaultPrevented).toBe(true)
    expect(search().value).toBe('')
    expect(litName()).toBe('Claude Code')
    expect(ui().dialog).toBe('turnInto')
    key('Escape')
    expect(ui().dialog).toBeNull()
    expect(node('cc')).toBe(was)
    expect(steps()).toBe(before)
    expect(toasts()).toEqual([])
  })

  it('closes by itself when a live change takes the shape away', async () => {
    await open(['cc'])
    act(() => useDoc.getState().removeNodes(['cc']))
    expect(ui().dialog).toBeNull()
  })
})

describe('the dialog of "Change shape…": a hand that double-clicks the door', () => {
  /** The page's clock, set by hand, and its frames, held back: the list's first frame comes when the test says. */
  let clock: MockInstance<Performance['now']>
  let frames: { come: () => void }
  /** The press that asks for the dialog, where its door is in the window; the dialog is up afterwards, its first frame not yet. */
  async function openByPointer(x: number, y: number): Promise<void> {
    act(() => select(['cc']))
    press(document.body, x, y)
    await open(['cc'])
  }
  const row = () => $('[data-turn-into] [data-pick="kind:diamond"]')!
  const backdrop = () => $('[role="dialog"]')!.parentElement!

  beforeEach(() => {
    clock = vi.spyOn(performance, 'now').mockReturnValue(1_000)
    frames = heldFrames()
  })

  afterEach(() => {
    // The dialog goes while the frames are still the test's: its own frame is given back to the same hands.
    act(() => useUI.getState().openDialog(null))
    vi.unstubAllGlobals()
    clock.mockRestore()
  })

  it('its second press chooses no row; a press on another place does', async () => {
    await openByPointer(300, 200)
    const before = steps()
    press(row(), 301, 201)
    expect(ui().dialog).toBe('turnInto')
    expect(node('cc').concept).toBe('claude-code')
    expect(steps()).toBe(before)
    expect(toasts()).toEqual([])
    press(row(), 340, 260)
    expect(ui().dialog).toBeNull()
    expect(node('cc').kind).toBe('diamond')
  })

  it('its second press beside the dialog (the door lay outside the dialog’s box) leaves the list open; a press there later closes it', async () => {
    await openByPointer(1100, 300)
    press(backdrop(), 1101, 300)
    expect(ui().dialog).toBe('turnInto')
    frames.come()
    clock.mockReturnValue(1_000 + DOUBLE_CLICK_MS)
    press(backdrop(), 1101, 300)
    expect(ui().dialog).toBeNull()
  })

  it('its second press reaches nothing on the page for as long as the list is not on the screen, and for the time of a double click after the list’s first frame', async () => {
    await openByPointer(300, 200)
    const heard: string[] = []
    const hear = (e: Event) => heard.push(e.type)
    for (const type of ['pointerdown', 'click']) document.addEventListener(type, hear)
    // Four seconds on the list has still not been drawn: the stage, where the door was, hears nothing.
    clock.mockReturnValue(5_000)
    press(document.body, 300, 200)
    expect(heard).toEqual([])
    frames.come()
    clock.mockReturnValue(5_000 + DOUBLE_CLICK_MS - 1)
    press(document.body, 300, 200)
    expect(heard).toEqual([])
    clock.mockReturnValue(5_000 + DOUBLE_CLICK_MS)
    press(document.body, 300, 200)
    expect(heard).toEqual(['pointerdown', 'click'])
    for (const type of ['pointerdown', 'click']) document.removeEventListener(type, hear)
  })

  it('has no second press where a key asked for the dialog: a press where the pointer last went down chooses at once', async () => {
    act(() => select(['cc']))
    press(document.body, 300, 200)
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', altKey: true })))
    await open(['cc'])
    press(row(), 300, 200)
    expect(ui().dialog).toBeNull()
    expect(node('cc').kind).toBe('diamond')
  })
})

describe('the dialog of "Change shape…": the shapes the bar\'s old list of outlines stood for', () => {

  it('opens on a service of AWS as the one row of its own section at the head of the list, lit and marked', async () => {
    act(() => useDoc.getState().becomeShape(['cc'], { concept: 'aws-lambda' }))
    await open(['cc'])
    expect(now()).toBe('Now: AWS Lambda')
    expect(sections()[0]).toBe('AWS')
    expect(lit()?.getAttribute('data-pick')).toBe('aws-lambda')
    expect(sectionOf(lit())).toBe('AWS')
    expect(marked()).toHaveLength(1)
    // Enter on its own row changes nothing; the arrows walk on from it.
    const before = steps()
    key('ArrowDown')
    expect(lit()?.getAttribute('data-pick')).not.toBe('aws-lambda')
    key('ArrowUp')
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(steps()).toBe(before)
    expect(toasts()).toEqual([])
  })

  it('for a zone lists the ready-made zones and then the basic outlines with its own chosen, says so, and makes it a Trust boundary in one undo step: the line to it and the words on that line stay', async () => {
    act(() => void useDoc.getState().addNode({ id: 'zone', layerId: 'base', kind: 'zone', x: 0, z: 600 }))
    const line = { ...createEdge({ id: 'az', source: 'a', target: 'zone' }), label: 'signs in' }
    act(() => useDoc.getState().setDocument({ ...useDoc.getState().doc, edges: { ...useDoc.getState().doc.edges, az: line } }))
    await open(['zone'])
    expect(sections().at(-1)).toBe('Basic shapes')
    expect(sections().length).toBeGreaterThan(1)
    expect(lit()?.getAttribute('data-pick')).toBe('kind:zone')
    expect($('[data-turn-into-only]')?.textContent).toBe(ZONES_TOO)
    // A search stays inside the list: a ready-made shape that is no zone and a service of AWS are not found.
    type('lambda')
    expect(sections()).toEqual([])
    type('')
    const before = steps()
    act(() => $('[data-turn-into] [data-pick="threat-trust-boundary"]')!.click())
    expect(node('zone')).toMatchObject({ kind: 'zone', concept: 'threat-trust-boundary', label: 'Trust boundary', style: { dash: 'dashed', stroke: '#e5383b' } })
    expect(useDoc.getState().doc.edges.az).toEqual(line)
    expect(steps()).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect(node('zone')).toMatchObject({ kind: 'zone', label: 'Zone' })
    expect(node('zone').concept).toBeUndefined()
  })

  it.each(['text', 'note'] as const)('for a %s lists the basic outlines alone with its own chosen, says so, and makes it a box in one undo step', async (kind) => {
    act(() => void useDoc.getState().addNode({ id: kind, layerId: 'base', kind, x: 0, z: 600 }))
    await open([kind])
    expect(sections()).toEqual(['Basic shapes'])
    expect(lit()?.getAttribute('data-pick')).toBe(`kind:${kind}`)
    expect(marked()).toHaveLength(1)
    expect($('[data-turn-into-only]')?.textContent).toBe(OUTLINES_ONLY)
    // A search stays inside the basic outlines: no ready-made shape, none of AWS's services.
    type('lambda')
    expect(sections()).toEqual([])
    type('')
    const before = steps()
    act(() => $('[data-turn-into] [data-pick="kind:box"]')!.click())
    expect(node(kind).kind).toBe('box')
    expect(steps()).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect(node(kind).kind).toBe(kind)
  })

  it('for a shape ends the basic shapes with the sticky note, the text and the zone, and makes it one', async () => {
    await open(['cc'])
    const basics = [...document.querySelectorAll('[data-turn-into] [data-section="Basic shapes"] [role="option"]')].map((row) => row.getAttribute('data-pick'))
    expect(basics.slice(-3)).toEqual(['kind:note', 'kind:text', 'kind:zone'])
    expect($('[data-turn-into-only]')).toBeNull()
    act(() => $('[data-turn-into] [data-pick="kind:note"]')!.click())
    expect(node('cc').kind).toBe('note')
    expect(toasts()[0]).toMatch(/^Our coder changed to Sticky note\./)
  })

  it('counts in its title the shapes that will change: a locked shape of the selection is none of them', async () => {
    act(() => useDoc.getState().updateNodes(['a'], { locked: true }))
    await open(['a', 'b', 'cc'])
    expect(title()).toBe('Change the shape of 2 shapes')
    type('queue')
    key('Enter')
    expect(toasts()[0]).toMatch(/^2 shapes changed to Queue\./)
  })

  it('a turned shape that becomes a service of AWS stands upright, and undo gives the turn back', async () => {
    act(() => useDoc.getState().setDocument(withClaudeCode(defaultShapeTheme())))
    act(() => useDoc.getState().updateNodes(['cc'], { rotation: 30 }))
    await open(['cc'])
    type('lambda')
    act(() => $('[data-turn-into] [data-pick="aws-lambda"]')!.click())
    expect(node('cc')).toMatchObject({ concept: 'aws-lambda', rotation: 0 })
    act(() => useDoc.getState().undo())
    expect(node('cc')).toMatchObject({ concept: 'claude-code', rotation: 30 })
  })

  it('in the classic shape theme a ready-made shape drawn as the outline one chooses becomes that plain outline, and says so', async () => {
    act(() => void useDoc.getState().addNode({ id: 'queue', layerId: 'base', concept: 'queue', x: 0, z: 600, label: 'Orders' }))
    expect(node('queue')).toMatchObject({ kind: 'pipe', concept: 'queue' })
    await open(['queue'])
    const before = steps()
    act(() => $('[data-turn-into] [data-pick="kind:pipe"]')!.click())
    expect(node('queue')).toMatchObject({ kind: 'pipe', label: 'Orders' })
    expect(node('queue').concept).toBeUndefined()
    expect(steps()).toBe(before + 1)
    expect(toasts()[0]).toMatch(/^Orders changed to Pipe\./)
  })
})

describe('the dialog of "Change shape…": Enter takes what is framed and in sight, and nothing else', () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>('[data-turn-into] [role="option"]')]
  const named = (name: string) => rows().find((row) => row.querySelector('.pick__name')?.textContent === name)!
  /** The list's window on a page with a layout: 400 px high, every row in it but the ones a test takes out. */
  const windowOf400 = () => vi.spyOn($('.wrap-kinds__list')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 500, 400))
  /** Where the wheel has a row: `top` px down the page, 84 px high. */
  const at = (row: Element, top: number) => vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 96, 84))
  const pointerOver = (row: Element) => act(() => void row.dispatchEvent(new MouseEvent('pointermove', { bubbles: true })))

  it('after the wheel took the framed row out of sight, Enter brings it back and takes nothing; the next Enter takes it', async () => {
    await open(['cc'])
    key('ArrowDown')
    const framed = lit()!
    expect(framed).not.toBe(named('Claude Code'))
    windowOf400()
    const wheeled = at(framed, 900)
    broughtIntoView = []
    const before = steps()
    expect(key('Enter').defaultPrevented).toBe(true)
    expect(ui().dialog).toBe('turnInto')
    expect(steps()).toBe(before)
    expect(node('cc').concept).toBe('claude-code')
    expect(broughtIntoView).toEqual([{ el: framed, block: 'nearest' }])
    // It is back in the window: now it is what Enter takes.
    wheeled.mockReturnValue(new DOMRect(0, 120, 96, 84))
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(node('cc').concept).not.toBe('claude-code')
    expect(steps()).toBe(before + 1)
  })

  it('a key that leaves the frame where it is (a page up at the head of the list) brings the framed row back all the same', async () => {
    await open(['a', 'b', 'cc'])
    key('ArrowDown')
    const first = lit()!
    windowOf400()
    at(first, -600)
    broughtIntoView = []
    key('PageUp')
    expect(lit()).toBe(first)
    expect(broughtIntoView).toEqual([{ el: first, block: 'nearest' }])
  })

  it('a search that frames the row at the same place of its new list has that row in view', async () => {
    await open(['cc'])
    type('queue')
    const place = rows().indexOf(lit()!)
    broughtIntoView = []
    type('queue ')
    expect(rows().indexOf(lit()!)).toBe(place)
    expect(broughtIntoView).toEqual([{ el: lit(), block: 'nearest' }])
  })

  it('the pointer over a row frames it: the one frame, and Enter takes that row', async () => {
    await open(['cc'])
    const queue = named('Queue')
    pointerOver(queue)
    expect(lit()).toBe(queue)
    // The rail’s sheet frames the highlighted row of a list that says the keys drive it: the pointer’s row is framed as an arrow’s is.
    expect(queue.closest('.picks')!.hasAttribute('data-keyboard')).toBe(true)
    expect(rows().filter((row) => row.hasAttribute('data-active'))).toEqual([queue])
    key('Enter')
    expect(ui().dialog).toBeNull()
    expect(node('cc')).toMatchObject({ concept: 'queue', label: 'Our coder' })
  })

  it('an arrow after the pointer walks on from the pointer’s row', async () => {
    await open(['cc'])
    const all = rows()
    const queue = named('Queue')
    pointerOver(queue)
    key('ArrowDown')
    expect(all.indexOf(lit()!)).toBe(all.indexOf(queue) + 1)
  })

  it('where no row is the shapes’ own the pointer’s row is the first that is framed, and Enter takes it for every shape', async () => {
    await open(['a', 'b', 'cc'])
    expect(lit()).toBeNull()
    pointerOver(named('Queue'))
    expect(litName()).toBe('Queue')
    key('Enter')
    expect(['a', 'b', 'cc'].map((id) => node(id).concept)).toEqual(['queue', 'queue', 'queue'])
  })
})

describe('the dialog of "Change shape…": keys typed while its body is on its way', () => {
  let openings = 0
  /**
   * Mounts the dialog as a page's first opening finds it, its body not fetched yet. A fetched body is kept for
   * good, so each such test takes the mount's module afresh (by a query of its own; what the module imports is
   * what this file has).
   */
  async function freshMount(): Promise<void> {
    const fresh = (await import(/* @vite-ignore */ `./TurnIntoDialog?opening=${++openings}`)) as typeof import('./TurnIntoDialog')
    act(() => root.render(<fresh.TurnIntoDialog />))
  }

  /** A first opening for the "Claude Code": selecting asks for the body, and the command runs before it has come. */
  async function firstOpening(): Promise<void> {
    await freshMount()
    select(['cc'])
    act(() => void runCommand(TURN_INTO))
  }

  /** Lets the body arrive. */
  async function bodyComes(): Promise<void> {
    await act(async () => {
      await import('./TurnIntoBody')
      await new Promise((done) => setTimeout(done, 0))
    })
  }

  /** Presses a key on the page; answers whether the key was taken (its letter is then typed nowhere else). */
  function typeKey(k: string): boolean {
    const event = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
    act(() => void window.dispatchEvent(event))
    return event.defaultPrevented
  }

  it('begins its search with every letter typed meanwhile, in order, with the keyboard in the search', async () => {
    await firstOpening()
    expect($('[role="dialog"]')).toBeNull()
    const typed = [...'work quex', 'Backspace', 'u', 'e']
    expect(typed.map(typeKey)).toEqual(typed.map(() => true))
    await bodyComes()
    expect(search().value).toBe('work queue')
    expect(litName()).toBe('Work queue')
    expect(document.activeElement).toBe(search())
    expect(node('cc').concept).toBe('claude-code')
  })

  it('presses the Enter typed after the letters once the list is made: the shape is the one the letters found, in one undo step', async () => {
    await firstOpening()
    const before = steps()
    for (const k of [...'work queue', 'Enter']) typeKey(k)
    await bodyComes()
    expect(ui().dialog).toBeNull()
    expect(node('cc')).toMatchObject({ concept: 'work-queue', label: 'Our coder' })
    expect(steps()).toBe(before + 1)
  })

  it('takes no row the typed letters did not find: letters that name no shape and Enter leave the dialog open on them, the shape as it was', async () => {
    await firstOpening()
    const before = steps()
    for (const k of [...'zzqx', 'Enter']) typeKey(k)
    await bodyComes()
    expect(ui().dialog).toBe('turnInto')
    expect(search().value).toBe('zzqx')
    expect(lit()).toBeNull()
    expect(node('cc').concept).toBe('claude-code')
    expect(steps()).toBe(before)
  })

  it('takes an Enter that follows no letters for no answer: the dialog comes, open on what the shape is', async () => {
    await firstOpening()
    const before = steps()
    expect(typeKey('Enter')).toBe(true)
    await bodyComes()
    expect(ui().dialog).toBe('turnInto')
    expect(search().value).toBe('')
    expect(litName()).toBe('Claude Code')
    expect(steps()).toBe(before)
  })

  it('closes on Esc meanwhile, with nothing changed', async () => {
    await firstOpening()
    expect(typeKey('Escape')).toBe(true)
    expect(ui().dialog).toBeNull()
    await bodyComes()
    expect($('[role="dialog"]')).toBeNull()
    expect(node('cc').concept).toBe('claude-code')
  })

  it('has the keyboard in its search within the press that asks, once the body has come: nothing stands in for it', async () => {
    await freshMount()
    // Selecting asks for the body; here it has come before the dialog is asked for.
    select(['cc'])
    await bodyComes()
    act(() => void runCommand(TURN_INTO))
    expect(document.activeElement).toBe(search())
    expect(litName()).toBe('Claude Code')
  })
})
