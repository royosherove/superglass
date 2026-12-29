// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { registerShapeTheme } from '../../art'
import { HEIGHT_ROW } from '../../commands/heightSays'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { IS_MAC, installHotkeys, registerCommands, unregisterCommands } from '../../commands/registry'
import { conceptById, createDocument, createEdge, createLayer, createNode, layCopiedConcepts } from '../../model/defaults'
import { group } from '../../model/group'
import type { ArchDocument, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { loopsOf } from '../connectors/handling/loops'
import { followsRole } from '../connectors/look/follows'
import { Inspector } from '../Inspector'
import { keepListedPacks } from '../myShapes/packsListed'
import { TURN_INTO, turnIntoCommands } from '../turnInto/commands'
import { TITLE } from '../turnInto/words'
import { TEXT_COLOURS } from './connectorBodies'
import { DASHES, PATH } from './options'

/**
 * The panel wired to the real stores, in a DOM without layout. What needs a real browser (dragging a slider,
 * where the toolbar sits) is checked against the running app instead.
 *
 * This is the panel of the Basic interface, "Data flow" and all. What the AI factory interface shows in place
 * of "Data flow" is in RunSections.test.tsx.
 */

/** Artwork that is wider than it is deep, with a green body. */
const TOKEN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" data-height="20">' +
  '<rect x="4" y="4" width="88" height="56" rx="8" fill="#2fc55e" data-role="body"/>' +
  '<circle cx="48" cy="32" r="10" fill="#ffd23f"/></svg>'

registerShapeTheme({ id: 'panel-test', name: 'Panel pictures', description: 'A token for Slack.' }, { slack: TOKEN })
// A stand-in of the shipped sets: Panel pictures says that its lines are drawn by hand. No set of the build says it yet.
vi.mock('../../art/shippedSets', async (original) => ({ ...(await original<typeof import('../../art/shippedSets')>()), FREEHAND_SETS: new Set(['panel-test']) }))

function sample(): ArchDocument {
  const doc = createDocument('Panel test')
  // New documents start in the first theme that has pictures; this one starts from the basic shapes.
  doc.settings.shapeTheme = 'classic'
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', layerId: layer, kind: 'box', x: 0, z: 0, label: 'Alpha', style: { fill: '#ff6b63' } })
  doc.nodes.b = createNode({ id: 'b', layerId: layer, kind: 'diamond', x: 300, z: 0, label: 'Beta', style: { fill: '#2fc55e' } })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'calls' })
  return doc
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const doc = () => useDoc.getState().doc
const select = (selection: Partial<Selection>) => act(() => useUI.getState().select(selection))
const panel = () => host.querySelector<HTMLElement>('[data-testid="inspector"]')!
const title = () => panel().querySelector('.insp__title')?.textContent
const detail = () => panel().querySelector('.insp__detail')?.textContent ?? ''

/** The number input that follows a one-letter label such as "W". */
function numberField(letter: string): HTMLInputElement {
  const label = [...panel().querySelectorAll('.k-num__label')].find((el) => el.textContent === letter)
  const input = label?.parentElement?.querySelector('input')
  if (!input) throw new Error(`No number field labelled ${letter}`)
  return input
}

/** Types into a controlled input the way a browser would: through the native setter, then an input event. */
function type(input: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setValue = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  act(() => {
    input.focus()
    setValue?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The panel measures its scrollbar gutter; a DOM without layout has no ResizeObserver.
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // An open list scrolls its current entry into view; a DOM without layout cannot scroll.
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(sample())
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, activeLayerId: doc().layers[0].id, editing: null })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Inspector />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

describe('Inspector', () => {
  it('gives the explanation of a number field to the input itself, where a screen reader reads it', () => {
    vi.useFakeTimers()
    try {
      select({ nodeIds: ['a'] })
      const input = numberField('W')
      expect(input.getAttribute('aria-label')).toBe('Width')
      expect(input.getAttribute('aria-describedby')).toBeNull()
      // Pointing at the field brings its tooltip up…
      const over = new MouseEvent('pointerover', { bubbles: true })
      Object.defineProperty(over, 'pointerType', { value: 'mouse' })
      act(() => void input.dispatchEvent(over))
      act(() => void vi.advanceTimersByTime(600))
      // …and the input, not the wrapper around it, names the tooltip as its description.
      const tip = document.getElementById(input.getAttribute('aria-describedby') ?? '')
      expect(tip?.getAttribute('role')).toBe('tooltip')
      expect(tip?.textContent).toContain('Width: left to right')
      expect(input.closest('.insp-tip')?.hasAttribute('aria-describedby')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says which shape, and which two shapes a connector joins, by the names of the phase and of the step shown', () => {
    onTestFinished(() => act(drawnAsFile))
    select({ nodeIds: ['a'] })
    act(() => showLaterNames({ a: 'Aleph' }))
    expect(detail()).toBe('Aleph')
    act(() => wearNames({ a: 'Aleph at noon' }))
    expect(detail()).toBe('Aleph at noon')
    select({ edgeIds: ['ab'] })
    expect(detail()).toBe('Aleph at noon to Beta')
    act(drawnAsFile)
    expect(detail()).toBe('Alpha to Beta')
  })

  it('says what is selected', () => {
    expect(title()).toBe('Diagram')
    expect(detail()).toBe('Panel test')
    select({ nodeIds: ['a'] })
    expect(title()).toBe('Shape')
    expect(detail()).toBe('Alpha')
    select({ nodeIds: ['a', 'b'] })
    expect(title()).toBe('2 shapes')
    expect(detail()).toBe('')
    select({ edgeIds: ['ab'] })
    expect(title()).toBe('Connector')
    expect(detail()).toBe('Alpha to Beta')
    select({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    expect(title()).toBe('2 shapes, 1 connector')
    // The two shapes as a group: the title says the group, with the connector beside it too; one of them is a shape.
    act(() => useDoc.getState().apply((draft) => void group(draft, ['a', 'b'], 'u_test')))
    expect(title()).toBe('Group of 2 shapes, 1 connector')
    select({ nodeIds: ['a', 'b'] })
    expect(title()).toBe('Group of 2 shapes')
    expect(detail()).toBe('')
    select({ nodeIds: ['a'] })
    expect(title()).toBe('Shape')
    expect(detail()).toBe('Alpha')
  })

  it('shows the sections that fit the selection and hides the rest', () => {
    const visible = () =>
      [...panel().querySelectorAll('.k-section:not(.insp-off) .k-section__title')].map((el) => el.textContent)
    expect(visible()).toEqual(['Data flow', 'Saved views'])
    select({ nodeIds: ['a'] })
    // Whatever is selected, its explanation stands first: the panel reads as the card does.
    expect(visible()).toEqual(['Explanation', 'Diagram inside', 'Position and size', 'Layer', 'Data flow'])
    // A diagram of its own is a matter for one shape.
    select({ nodeIds: ['a', 'b'] })
    expect(visible()).toEqual(['Explanation', 'Position and size', 'Layer', 'Data flow'])
    select({ edgeIds: ['ab'] })
    expect(visible()).toEqual(['Explanation', 'Where it attaches', 'Data flow'])
    select({ nodeIds: ['a'], edgeIds: ['ab'] })
    expect(visible()).toEqual(['Explanation', 'Shapes', 'Connectors'])
  })

  it('shows "Mixed" where the selected shapes differ and the value where they agree', () => {
    select({ nodeIds: ['a', 'b'] })
    expect(panel().querySelector('[aria-label="Fill: Mixed"]')).not.toBeNull()
    expect(numberField('W').placeholder).toBe('Mixed')
    expect(numberField('W').value).toBe('')
    expect(heightField().value).toBe('28')
    const text = panel().querySelector('textarea')!
    expect(text.value).toBe('')
    expect(text.placeholder).toBe('Mixed')
  })

  /** The height's input, by the word a screen reader hears: it has a line of its own, with no letter. */
  const heightField = () => panel().querySelector<HTMLInputElement>('input[aria-label="Height"]')!
  const hintOf = (input: HTMLElement) => input.closest('.k-field')?.querySelector('.k-field__hint')?.textContent

  it('has the field "Height" on a line of its own, directly under W and D and above "Rotation"', () => {
    select({ nodeIds: ['a'] })
    const words = [...panel().querySelectorAll('.k-num__label, .k-field__label')].map((el) => el.textContent)
    const from = words.indexOf('W')
    expect(words.slice(from, from + 4)).toEqual(['W', 'D', 'Height', 'Rotation'])
    expect(heightField().closest('.k-field')?.querySelector('.k-field__label')?.textContent).toBe('Height')
  })

  it('names the line of "Height" by a class of its own, by which a double click on the handle finds it', () => {
    select({ nodeIds: ['a'] })
    expect([...panel().querySelectorAll(`.${HEIGHT_ROW}`)]).toEqual([heightField().closest('.k-field')])
  })

  it('takes a height between the least and the greatest a hand gives', () => {
    select({ nodeIds: ['a'] })
    for (const [typed, held] of [['64', 64], ['0', 2], ['250000', 100_000], ['2.5', 2.5]] as const) {
      type(heightField(), typed)
      act(() => heightField().blur())
      expect(doc().nodes.a.size.height, typed).toBe(held)
    }
  })

  it('shows the height of the shapes that have one, "Mixed" where those differ, and writes to them alone', () => {
    act(() => void useDoc.getState().addNode({ id: 'words', layerId: doc().layers[0].id, kind: 'text', x: 0, z: 300 }))
    const flat = doc().nodes.words.size.height
    select({ nodeIds: ['a', 'words'] })
    expect(heightField().value).toBe('28')
    type(heightField(), '60')
    act(() => heightField().blur())
    expect(doc().nodes.a.size.height).toBe(60)
    expect(doc().nodes.words.size.height).toBe(flat)
    select({ nodeIds: ['a', 'b'] })
    expect(heightField().value).toBe('')
    expect(heightField().placeholder).toBe('Mixed')
  })

  it('is greyed with only text selected, and says under it why', () => {
    act(() => void useDoc.getState().addNode({ id: 'words', layerId: doc().layers[0].id, kind: 'text', x: 0, z: 300 }))
    select({ nodeIds: ['words'] })
    expect(heightField().disabled).toBe(true)
    expect(heightField().placeholder).toBe('None')
    expect(hintOf(heightField())).toBe('Text lies flat: it has no height to change.')
  })

  it('is greyed where no selected shape that has a height may be changed, though a text beside it may, and says under it why', () => {
    act(() => void useDoc.getState().addNode({ id: 'words', layerId: doc().layers[0].id, kind: 'text', x: 0, z: 300 }))
    act(() => useDoc.getState().updateNodes(['a'], { locked: true }))
    select({ nodeIds: ['a', 'words'] })
    expect(heightField().disabled).toBe(true)
    expect(heightField().value).toBe('28')
    expect(hintOf(heightField())).toBe('Locked. Unlock to move or resize.')
    // The text may still be moved and resized: the other fields are its own.
    expect(numberField('W').disabled).toBe(false)
    // One shape that has a height and may be changed beside them: the field is that shape's again.
    select({ nodeIds: ['a', 'words', 'b'] })
    expect(heightField().disabled).toBe(false)
    expect(hintOf(heightField())).toBeUndefined()
  })

  it('says under the field which layer the one selected shape stands through', () => {
    // Closer than 80 apart: from 80 up the layer above moves up for a tall shape, and nothing stands through it.
    act(() => useDoc.getState().updateSettings({ layerSpacing: 40 }))
    act(() => void useDoc.getState().addLayer({ name: 'Experience' }))
    select({ nodeIds: ['a'] })
    expect(hintOf(heightField())).toBeUndefined()
    type(heightField(), String(doc().settings.layerSpacing + 10))
    act(() => heightField().blur())
    expect(hintOf(heightField())).toBe('It stands through “Experience”.')
  })

  it('applies an edit of a mixed field to every selected shape, as one undo step', () => {
    select({ nodeIds: ['a', 'b'] })
    const width = numberField('W')
    type(width, '210')
    act(() => width.blur())
    expect(doc().nodes.a.size.width).toBe(210)
    expect(doc().nodes.b.size.width).toBe(210)
    expect(useDoc.getState().past).toHaveLength(1)
    act(() => useDoc.getState().undo())
    expect(doc().nodes.a.size.width).toBe(160)
    expect(doc().nodes.b.size.width).toBe(150)
  })

  it('commits a field to the shape it was showing when a press elsewhere changes the selection', () => {
    select({ nodeIds: ['a'] })
    type(numberField('W'), '222')
    // What happens when another shape is clicked on the stage: pointer-down first (where the stage changes the
    // selection), and the browser only blurs the field afterwards.
    act(() => {
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      useUI.getState().select({ nodeIds: ['b'] })
    })
    expect(doc().nodes.a.size.width).toBe(222)
    expect(doc().nodes.b.size.width).toBe(150)
    expect(numberField('W').value).toBe('150')
  })

  /**
   * Things outside the panel that a press acts on nothing through, as their own modules draw them: known to the
   * panel by what they are to the browser (their role), not by a class name.
   */
  const pressedForNothing: Record<string, () => { outer: HTMLElement; pressed: HTMLElement }> = {
    'the edge of the side panel, which only makes the panel wider': () => {
      const edge = document.createElement('div')
      edge.setAttribute('role', 'separator')
      edge.setAttribute('aria-valuenow', '296')
      edge.tabIndex = 0
      return { outer: edge, pressed: edge }
    },
    'a message, which only dismisses it': () => {
      const messages = document.createElement('div')
      messages.setAttribute('role', 'log')
      const message = messages.appendChild(document.createElement('button'))
      message.textContent = 'Copied 1 shape.'
      return { outer: messages, pressed: message }
    },
  }

  it.each(Object.entries(pressedForNothing))('goes on with a field through a press on %s', (_what, build) => {
    const { outer, pressed } = build()
    host.after(outer)
    try {
      select({ nodeIds: ['a'] })
      const text = panel().querySelector('textarea')!
      type(text, 'Alpha servic')
      act(() => void pressed.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
      // The cursor is still in the box, and half a name was not given to the shape.
      expect(document.activeElement).toBe(text)
      expect(doc().nodes.a.label).toBe('Alpha')
      expect(useDoc.getState().past).toHaveLength(0)
      // The edit goes on, and is committed once, when the field is left.
      type(text, 'Alpha service')
      act(() => text.blur())
      expect(doc().nodes.a.label).toBe('Alpha service')
      expect(useDoc.getState().past).toHaveLength(1)
    } finally {
      outer.remove()
    }
  })

  it('commits the text when the field is left, and not before', () => {
    select({ nodeIds: ['a'] })
    const text = panel().querySelector('textarea')!
    type(text, 'Alpha\nservice')
    expect(doc().nodes.a.label).toBe('Alpha')
    act(() => text.blur())
    expect(doc().nodes.a.label).toBe('Alpha\nservice')
    expect(useDoc.getState().past).toHaveLength(1)
  })

  /** A key press on a control, as the browser sends it. */
  const press = (target: Element, key: string, init: KeyboardEventInit = {}) =>
    act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })))

  it('applies the text on Enter, as the editor on the stage does, and stores it tidied', () => {
    select({ nodeIds: ['a'] })
    const text = panel().querySelector('textarea')!
    type(text, 'Order service  ')
    press(text, 'Enter')
    expect(doc().nodes.a.label).toBe('Order service')
    expect(text.value).toBe('Order service')
    expect(useDoc.getState().past).toHaveLength(1)
    // Leaving the field afterwards has nothing left to commit.
    act(() => text.blur())
    expect(doc().nodes.a.label).toBe('Order service')
    expect(useDoc.getState().past).toHaveLength(1)
  })

  it('leaves Shift+Enter to start a new line, and Enter to the input method while it is composing', () => {
    select({ nodeIds: ['a'] })
    const text = panel().querySelector('textarea')!
    type(text, 'Order')
    press(text, 'Enter', { shiftKey: true })
    press(text, 'Enter', { isComposing: true })
    expect(doc().nodes.a.label).toBe('Alpha')
  })

  it('says which key applies the text while the box is being typed in, and takes no more than a file can hold', () => {
    select({ nodeIds: ['a'] })
    const text = panel().querySelector('textarea')!
    expect(panel().textContent).not.toContain('Enter applies')
    act(() => text.focus())
    expect(panel().textContent).toContain('Enter applies. Shift+Enter starts a new line.')
    expect(text.maxLength).toBe(10_000)
    type(text, 'x'.repeat(10_000))
    expect(panel().textContent).toContain('That is as long as a text can be: 10,000 characters.')
    act(() => text.blur())
    expect(panel().textContent).not.toContain('Enter applies')
  })

  it('applies the text of a connector on Enter as well', () => {
    select({ edgeIds: ['ab'] })
    const text = panel().querySelector('textarea')!
    type(text, 'reads\n')
    press(text, 'Enter')
    expect(doc().edges.ab.label).toBe('reads')
  })

  it('changes nothing on Enter in the Text box of shapes whose texts differ until something is typed', () => {
    select({ nodeIds: ['a', 'b'] })
    const text = panel().querySelector('textarea')!
    act(() => text.focus())
    expect(text.value).toBe('')
    press(text, 'Enter')
    press(text, 'Enter', { metaKey: true })
    press(text, 'Enter', { ctrlKey: true })
    expect(doc().nodes.a.label).toBe('Alpha')
    expect(doc().nodes.b.label).toBe('Beta')
    expect(useDoc.getState().past).toHaveLength(0)
    // Typed and taken out again is nothing typed either.
    type(text, 'x')
    type(text, '')
    press(text, 'Enter')
    expect(doc().nodes.a.label).toBe('Alpha')
    expect(doc().nodes.b.label).toBe('Beta')
    expect(useDoc.getState().past).toHaveLength(0)
    // A text that was typed still goes to all of them, as one undo step.
    type(text, 'Same')
    press(text, 'Enter')
    expect(doc().nodes.a.label).toBe('Same')
    expect(doc().nodes.b.label).toBe('Same')
    expect(useDoc.getState().past).toHaveLength(1)
  })

  it('changes nothing on Enter in the Text box of connectors whose texts differ until something is typed', () => {
    act(() => {
      const layerId = doc().layers[0].id
      useDoc.getState().addNode({ id: 'c', layerId, kind: 'box', x: 600, z: 0, label: 'Gamma' })
      useDoc.getState().addEdge({ id: 'bc', source: 'b', target: 'c', label: 'writes' })
    })
    const past = useDoc.getState().past.length
    select({ edgeIds: ['ab', 'bc'] })
    const text = panel().querySelector('textarea')!
    act(() => text.focus())
    expect(text.placeholder).toBe('Mixed')
    press(text, 'Enter')
    press(text, 'Enter', { metaKey: true })
    expect(doc().edges.ab.label).toBe('calls')
    expect(doc().edges.bc.label).toBe('writes')
    expect(useDoc.getState().past).toHaveLength(past)
    type(text, 'sends')
    press(text, 'Enter')
    expect(doc().edges.ab.label).toBe('sends')
    expect(doc().edges.bc.label).toBe('sends')
    expect(useDoc.getState().past).toHaveLength(past + 1)
  })

  it('leaves a text alone on Enter when nothing was typed, however it is stored', () => {
    // A text from an older file or another editor may not be tidy; looking at it is not an edit.
    act(() => useDoc.getState().updateNodes(['a'], { label: 'Alpha  ' }))
    const past = useDoc.getState().past.length
    select({ nodeIds: ['a'] })
    const text = panel().querySelector('textarea')!
    act(() => text.focus())
    press(text, 'Enter')
    expect(doc().nodes.a.label).toBe('Alpha  ')
    expect(useDoc.getState().past).toHaveLength(past)
  })

  it('keeps what is typed after an Enter when the field is left, even the text the field started with', () => {
    select({ nodeIds: ['a'] })
    const text = panel().querySelector('textarea')!
    type(text, 'Gateway')
    press(text, 'Enter')
    expect(doc().nodes.a.label).toBe('Gateway')
    type(text, 'Alpha')
    act(() => text.blur())
    expect(doc().nodes.a.label).toBe('Alpha')
    expect(useDoc.getState().past).toHaveLength(2)
    // The same for a selection whose texts differed: emptied after an Enter, then left.
    select({ nodeIds: ['a', 'b'] })
    const shared = panel().querySelector('textarea')!
    type(shared, 'Same')
    press(shared, 'Enter')
    type(shared, '')
    act(() => shared.blur())
    expect(doc().nodes.a.label).toBe('')
    expect(doc().nodes.b.label).toBe('')
  })

  it('writes the field being typed in to the document before a command runs from the keyboard', () => {
    const seen: string[] = []
    registerCommands([
      {
        id: 'test.panel.save',
        title: 'Save (test)',
        group: 'File',
        keys: ['Alt+Mod+F9'],
        allowInInputs: true,
        run: () => void seen.push(`${doc().nodes.a.label} / ${doc().nodes.a.size.width}`),
      },
    ])
    const uninstall = installHotkeys()
    const chord: KeyboardEventInit = { code: 'F9', altKey: true, ctrlKey: !IS_MAC, metaKey: IS_MAC }
    try {
      select({ nodeIds: ['a'] })
      const text = panel().querySelector('textarea')!
      type(text, 'Gateway (typed in the panel)')
      press(text, 'F9', chord)
      expect(seen).toEqual(['Gateway (typed in the panel) / 160'])
      expect(doc().nodes.a.label).toBe('Gateway (typed in the panel)')
      // The keyboard stays in the field the user was typing in (the kit's fields hand their draft over in place).
      expect(document.activeElement).toBe(text)
      const width = numberField('W')
      type(width, '300')
      press(width, 'F9', chord)
      expect(seen[1]).toBe('Gateway (typed in the panel) / 300')
      // A key that runs no command leaves the draft alone.
      type(width, '555')
      press(width, 'F8', { code: 'F8' })
      expect(doc().nodes.a.size.width).toBe(300)
    } finally {
      uninstall()
    }
  })

  describe('the look of a connector', () => {
    /** The panel as it is displayed: without the sections that do not apply. */
    const shown = (): HTMLElement => {
      const copy = panel().cloneNode(true) as HTMLElement
      for (const off of copy.querySelectorAll('.insp-off')) off.remove()
      return copy
    }
    const labels = () => [...shown().querySelectorAll('.k-field__label')].map((el) => el.textContent)
    const field = (label: string) =>
      [...panel().querySelectorAll<HTMLElement>('.k-field')].find((el) => el.querySelector('.k-field__label')?.textContent === label)!
    const kinds = () => [...field(PATH).querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    const kind = (start: string) => kinds().find((el) => (el.getAttribute('aria-label') ?? '').startsWith(start))!
    const buttonNamed = (text: string) =>
      [...panel().querySelectorAll<HTMLButtonElement>('button')].find((b) => b.querySelector('.k-btn__label')?.textContent === text)
    const roleLook = () => panel().querySelector<HTMLElement>('[data-testid="connector-role-look"]')

    beforeEach(() => {
      act(() => {
        const layerId = doc().layers[0].id
        useDoc.getState().addNode({ id: 'c', layerId, kind: 'box', x: 600, z: 0, label: 'Gamma' })
        useDoc.getState().addEdge({ id: 'bc', source: 'b', target: 'c', routing: 'straight' })
      })
    })

    it('calls a connector’s path and its dashes by the names the bar and the commands say, with the three paths in the order the key goes round', () => {
      select({ edgeIds: ['ab'] })
      expect(labels()).toEqual(['Text', PATH, 'Line', DASHES, 'Trusts', 'Start head', 'End head', 'Text size', TEXT_COLOURS, 'Opacity', 'Starts at', 'Side', 'Ends at', 'Side', 'Carries data', 'Speed', 'Weight', 'Packet colour', 'Packet size'])
      expect(kinds().map((el) => el.getAttribute('aria-label'))).toEqual([
        'Right-angled',
        'Straight',
        'Curved: one bow where the two ends face each other, rounded corners elsewhere',
      ])
      expect(kind('Right-angled').getAttribute('aria-checked')).toBe('true')
      const said = `${shown().textContent} ${[...shown().querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label')).join(' ')}`
      expect(said).not.toMatch(/Routing|Elbow|Clear bends/)
    })

    it('lays a head picked under "Start head" or "End head" and keeps that it was picked, on the selected connector alone', () => {
      select({ edgeIds: ['ab'] })
      const pick = (label: string, option: string) => {
        act(() => field(label).querySelector<HTMLButtonElement>('.k-select')!.click())
        const entry = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.trim() === option)!
        act(() => entry.click())
      }
      const picked = () => [doc().edges.ab.style.arrowStart, doc().edges.ab.style.arrowEnd, doc().edges.ab.headsSaid]
      pick('End head', 'Dot')
      expect(picked()).toEqual(['none', 'dot', 'end'])
      pick('Start head', 'Bar')
      expect(picked()).toEqual(['bar', 'dot', 'both'])
      expect('headsSaid' in doc().edges.bc).toBe(false)
    })

    it('gives the chosen kind to every selected connector in one undo step, and marks none while they differ', () => {
      const before = doc()
      const past = useDoc.getState().past.length
      select({ edgeIds: ['ab', 'bc'] })
      expect(kinds().filter((el) => el.getAttribute('aria-checked') === 'true')).toHaveLength(0)
      act(() => kind('Curved').click())
      expect([doc().edges.ab.routing, doc().edges.bc.routing]).toEqual(['curved', 'curved'])
      expect(useDoc.getState().past).toHaveLength(past + 1)
      act(() => useDoc.getState().undo())
      expect(doc()).toBe(before)
    })

    it('gives back, as the bar does, the bend point that would make a right-angled line loop', () => {
      // A straight connector that was pulled once, a little off its line and near its end.
      act(() => useDoc.getState().updateEdge('bc', { waypoints: [{ x: 500, z: 10 }] }))
      const before = doc()
      const through = { ...before, edges: { ...before.edges, bc: { ...before.edges.bc, routing: 'orthogonal' as const } } }
      expect(loopsOf(through, 'bc')).toBeGreaterThan(0)
      const past = useDoc.getState().past.length
      select({ edgeIds: ['bc'] })
      act(() => kind('Right-angled').click())
      expect(doc().edges.bc.routing).toBe('orthogonal')
      expect(doc().edges.bc.waypoints).toBeUndefined()
      expect(loopsOf(doc(), 'bc')).toBe(0)
      expect(useDoc.getState().past).toHaveLength(past + 1)
      act(() => useDoc.getState().undo())
      expect(doc()).toBe(before)
    })

    it('reads a line width to two decimals, as the bar does: 1.75 is 1.75, and a step up and a step down lead back to it', () => {
      act(() => useDoc.getState().updateEdge('ab', { style: { width: 1.75 } }))
      select({ edgeIds: ['ab'] })
      const width = () => panel().querySelector<HTMLInputElement>('input[aria-label="Line width"]')!
      expect(width().value).toBe('1.75')
      const key = (name: string) => act(() => void width().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
      act(() => width().focus())
      key('ArrowUp')
      expect(doc().edges.ab.style.width).toBe(2.25)
      key('ArrowDown')
      expect(doc().edges.ab.style.width).toBe(1.75)
      expect(width().value).toBe('1.75')
      // A width as it was written before reads as before; five characters take the room the padding has.
      act(() => useDoc.getState().updateEdge('ab', { style: { width: 2.5 } }))
      expect(width().value).toBe('2.5')
      expect(width().closest('.insp-narrow')!.classList.contains('insp-narrow--long')).toBe(false)
      act(() => useDoc.getState().updateEdge('ab', { style: { width: 39.75 } }))
      expect(width().value).toBe('39.75')
      expect(width().closest('.insp-narrow')!.classList.contains('insp-narrow--long')).toBe(true)
      // Connectors of different widths read "Mixed", in the room that word needs.
      select({ edgeIds: ['ab', 'bc'] })
      expect(width().value).toBe('')
      expect(width().closest('.insp-narrow')!.classList.contains('insp-narrow--long')).toBe(false)
    })

    it('removes all bend points with a button of that name, there only while there is one', () => {
      select({ edgeIds: ['ab'] })
      expect(buttonNamed('Remove all bend points')).toBeUndefined()
      act(() => useDoc.getState().updateEdge('ab', { waypoints: [{ x: 100, z: 80 }, { x: 180, z: 80 }] }))
      const before = doc()
      const past = useDoc.getState().past.length
      act(() => buttonNamed('Remove all bend points')!.click())
      expect(doc().edges.ab.waypoints).toBeUndefined()
      expect(useDoc.getState().past).toHaveLength(past + 1)
      expect(buttonNamed('Remove all bend points')).toBeUndefined()
      act(() => useDoc.getState().undo())
      expect(doc()).toBe(before)

      // The command does it once it is registered, and the button shows its chord.
      const ran = vi.fn()
      registerCommands([{ id: 'edge.clearBends', title: 'Remove all bend points', group: 'Style', keys: ['Alt+B'], run: ran }])
      try {
        select({ edgeIds: [] })
        select({ edgeIds: ['ab'] })
        act(() => buttonNamed('Remove all bend points')!.click())
        expect(ran).toHaveBeenCalledTimes(1)
        expect(doc().edges.ab.waypoints).toHaveLength(2)
        expect(buttonNamed('Remove all bend points')!.getAttribute('aria-keyshortcuts')).toBe('Alt+B')
      } finally {
        unregisterCommands(['edge.clearBends'])
      }
    })

    it('says in AI factory whether the look still follows the role, with the way back; in Basic nothing', () => {
      // No role's look has a dot at the near end: this connector keeps a look of its own, whatever it is in a run.
      act(() => useDoc.getState().updateEdge('ab', { style: { arrowStart: 'dot', width: 6 } }))
      select({ edgeIds: ['ab'] })
      expect(roleLook()).toBeNull()

      act(() => useUI.setState({ appMode: 'factory' }))
      expect(followsRole(doc(), doc().edges.ab)).toBe(false)
      expect(roleLook()?.querySelector('p')?.textContent).toBe('This connector keeps the look you gave it.')
      const past = useDoc.getState().past.length
      act(() => roleLook()!.querySelector('button')!.click())
      expect(followsRole(doc(), doc().edges.ab)).toBe(true)
      expect(doc().edges.ab.style.arrowStart).toBe('none')
      expect(useDoc.getState().past).toHaveLength(past + 1)
      expect(roleLook()?.querySelector('p')?.textContent).toBe('Dashes, width and ends follow what this connector is in a run until you change one here.')
      expect(roleLook()?.querySelector('button')).toBeNull()
    })
  })

  describe('where a connector attaches', () => {
    const section = () =>
      [...panel().querySelectorAll<HTMLElement>('.k-section')].find(
        (el) => el.querySelector('.k-section__title')?.textContent === 'Where it attaches',
      )!
    const ends = () => [...section().querySelectorAll<HTMLElement>('.insp-end')]
    const sideSelect = (label: string) => section().querySelector<HTMLButtonElement>(`.k-select[aria-label="${label}"]`)!
    const slider = (label: string) => section().querySelector<HTMLElement>(`[role="slider"][aria-label="${label}"]`)!
    const readout = (end: HTMLElement) => end.querySelector('.k-slider__value')?.textContent
    const choose = (label: string, option: string) => {
      act(() => sideSelect(label).click())
      const entry = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.trim() === option)!
      act(() => entry.click())
    }
    const START = 'Side of the shape the connector starts at'
    const END = 'Side of the shape the connector ends at'
    const START_POSITION = 'Position of the start along that side'
    const button = () =>
      [...section().querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('Attach ends automatically'))!

    it('shows, for each end, the shape it is on, its side and its place along that side', () => {
      select({ edgeIds: ['ab'] })
      expect(ends()).toHaveLength(2)
      expect(ends()[0].textContent).toContain('Starts at')
      expect(ends()[0].querySelector('.insp-end__shape')?.textContent).toBe('Alpha')
      expect(ends()[1].textContent).toContain('Ends at')
      expect(ends()[1].querySelector('.insp-end__shape')?.textContent).toBe('Beta')
      expect(sideSelect(START).textContent).toContain('Automatic')
      // Nowhere to move along until a side is chosen.
      expect(slider(START_POSITION).getAttribute('aria-disabled')).toBe('true')
      expect(readout(ends()[0])).toBe('Automatic')
    })

    it('calls the shape at each end as the stage draws it, under a phase that renames it, and as the file does with none in hand', () => {
      const names = () => ends().map((end) => [end.querySelector('.insp-end__shape')?.textContent, end.getAttribute('aria-label')])
      act(() =>
        useDoc.getState().apply((doc) => {
          doc.phases = [{ id: 'p1', name: 'First' }, { id: 'p2', name: 'Later' }]
          doc.nodes.b.later = [{ from: 'p2', label: 'Mail slot' }]
        }),
      )
      select({ edgeIds: ['ab'] })
      const show = (phase: string | null) => act(() => useUI.getState().holdPhase(phase === null ? null : { phase, shapes: Object.keys(useDoc.getState().doc.nodes), gone: [] }))
      onTestFinished(() => show(null))
      const file = [['Alpha', 'Starts at Alpha'], ['Beta', 'Ends at Beta']]
      expect(names()).toEqual(file)
      show('p2')
      expect(names()).toEqual([file[0], ['Mail slot', 'Ends at Mail slot']])
      show('p1')
      expect(names()).toEqual(file)
    })

    it('names the sides so that none can be taken for a face, in the same words in both views', () => {
      select({ edgeIds: ['ab'] })
      const names = () => {
        act(() => sideSelect(START).click())
        const list = [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((o) => o.textContent?.trim())
        act(() => sideSelect(START).click())
        return list
      }
      const words = ['Automatic', 'North side', 'East side', 'South side', 'West side', 'Top face', 'Underside']
      act(() => useUI.setState({ viewMode: '2d' }))
      expect(names()).toEqual(words)
      act(() => useUI.setState({ viewMode: '3d' }))
      expect(names()).toEqual(words)
    })

    it('attaches an end to the chosen side and lets it be moved along it from the keyboard', () => {
      select({ edgeIds: ['ab'] })
      choose(START, 'North side')
      expect(doc().edges.ab.source).toEqual({ nodeId: 'a', side: 'n' })
      expect(slider(START_POSITION).getAttribute('aria-disabled')).toBeNull()
      expect(readout(ends()[0])).toBe('Middle')
      const past = useDoc.getState().past.length
      // Two presses of a held key and its release: one undo step.
      press(slider(START_POSITION), 'ArrowRight')
      press(slider(START_POSITION), 'ArrowRight')
      act(() => void slider(START_POSITION).dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })))
      expect(doc().edges.ab.source.offset).toBeCloseTo(0.1, 6)
      expect(readout(ends()[0])).toBe('10% east')
      expect(useDoc.getState().past).toHaveLength(past + 1)
      press(slider(START_POSITION), 'Home')
      act(() => void slider(START_POSITION).dispatchEvent(new KeyboardEvent('keyup', { key: 'Home', bubbles: true })))
      expect(doc().edges.ab.source.offset).toBe(-1)
      expect(readout(ends()[0])).toBe('West end')
      act(() => useDoc.getState().undo())
      expect(doc().edges.ab.source.offset).toBeCloseTo(0.1, 6)
      // Another side starts in its middle; "Automatic" clears the place and switches the slider off again.
      choose(START, 'East side')
      expect(doc().edges.ab.source).toEqual({ nodeId: 'a', side: 'e' })
      choose(START, 'Automatic')
      expect(doc().edges.ab.source).toEqual({ nodeId: 'a', side: 'auto' })
      expect(slider(START_POSITION).getAttribute('aria-disabled')).toBe('true')
    })

    it('has one place on a face, says where the face leads and claims no position along it', () => {
      select({ edgeIds: ['ab'] })
      choose(END, 'Top face')
      expect(doc().edges.ab.target).toEqual({ nodeId: 'b', side: 'up' })
      expect(ends()[1].textContent).toContain('towards the layer above')
      const position = () => ends()[1].querySelector('[role="slider"]')
      expect(position()?.getAttribute('aria-disabled')).toBe('true')
      expect(readout(ends()[1])).toBe('None')
      expect(position()?.getAttribute('aria-valuetext')).toBe('None')
      choose(END, 'Underside')
      expect(doc().edges.ab.target).toEqual({ nodeId: 'b', side: 'down' })
      expect(position()?.getAttribute('aria-disabled')).toBe('true')
      expect(readout(ends()[1])).toBe('None')
      expect(position()?.getAttribute('aria-valuetext')).toBe('None')
      // The start is still automatic, and says so.
      expect(readout(ends()[0])).toBe('Automatic')
    })

    it('gives the chosen side to every selected connector, and shows "Mixed" where they differ', () => {
      act(() => {
        const layerId = doc().layers[0].id
        useDoc.getState().addNode({ id: 'c', layerId, kind: 'box', x: 600, z: 0, label: 'Gamma' })
        useDoc.getState().addEdge({ id: 'bc', source: 'b', target: 'c', sourceSide: 'e' })
      })
      select({ edgeIds: ['ab', 'bc'] })
      // Several connectors: the two sides only.
      expect(ends()).toHaveLength(0)
      expect(sideSelect(START).textContent).toContain('Mixed')
      expect(sideSelect(END).textContent).toContain('Automatic')
      const past = useDoc.getState().past.length
      choose(END, 'West side')
      expect(doc().edges.ab.target.side).toBe('w')
      expect(doc().edges.bc.target.side).toBe('w')
      expect(useDoc.getState().past).toHaveLength(past + 1)
    })

    it('attaches both ends automatically again with one button, which rests when there is nothing to reset', () => {
      select({ edgeIds: ['ab'] })
      expect(button().disabled).toBe(true)
      choose(START, 'South side')
      choose(END, 'North side')
      expect(button().disabled).toBe(false)
      const past = useDoc.getState().past.length
      act(() => button().click())
      expect(doc().edges.ab.source).toEqual({ nodeId: 'a', side: 'auto' })
      expect(doc().edges.ab.target).toEqual({ nodeId: 'b', side: 'auto' })
      expect(useDoc.getState().past).toHaveLength(past + 1)
      expect(button().disabled).toBe(true)
    })
  })

  describe('On layer', () => {
    const field = () =>
      [...panel().querySelectorAll<HTMLElement>('.k-field')].find((el) => el.querySelector('.k-field__label')?.textContent === 'On layer')!
    const options = () => {
      act(() => field().querySelector<HTMLButtonElement>('.k-select')!.click())
      return [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    }
    const addLayer = (patch: { locked?: boolean; visible?: boolean }) =>
      act(() => {
        const upper = { ...createLayer('People', 1, 'l_people'), ...patch }
        useDoc.getState().apply((draft) => void draft.layers.push(upper))
      })

    it('does not offer a locked layer as a place to move shapes to', () => {
      addLayer({ locked: true })
      select({ nodeIds: ['a'] })
      const locked = options().find((o) => o.textContent?.trim() === 'People (locked)')!
      expect(locked.getAttribute('aria-disabled')).toBe('true')
      act(() => locked.click())
      expect(doc().nodes.a.layerId).toBe(doc().layers[0].id)
    })

    it('shows a hidden layer when shapes are moved onto it, so they stay in reach', () => {
      addLayer({ visible: false })
      select({ nodeIds: ['a'] })
      const hidden = options().find((o) => o.textContent?.trim() === 'People (hidden)')!
      act(() => hidden.click())
      expect(doc().nodes.a.layerId).toBe('l_people')
      expect(doc().layers.find((l) => l.id === 'l_people')?.visible).toBe(true)
      // The shape can still be moved from where it landed.
      expect(field().querySelector<HTMLButtonElement>('.k-select')!.disabled).toBe(false)
    })
  })

  it('says, inside the diagram of a shape, that its settings are those of the whole document', () => {
    const noteElement = () => panel().querySelector('[data-testid="whole-document-note"]')
    const note = () => noteElement()?.textContent
    expect(note()).toBeUndefined()
    act(() => {
      const id = useDoc.getState().createSubDiagram('a')
      if (id) useDoc.getState().enterDiagram('a')
    })
    expect(doc().openDiagramId).toBeTruthy()
    expect(note()).toContain('These settings are for the whole document, “Panel test”')
    // It stays put under the header that names the open diagram: it is not part of what scrolls.
    expect(noteElement()?.closest('.insp__scroll')).toBeNull()
    expect(noteElement()?.previousElementSibling?.classList.contains('insp__head')).toBe(true)
    // It is about the diagram's settings, so it goes when the panel shows a shape of that diagram instead.
    act(() => void useDoc.getState().addNode({ id: 'inner', layerId: doc().layers[0].id, kind: 'box', x: 0, z: 0, label: 'Inner' }))
    select({ nodeIds: ['inner'] })
    expect(title()).toBe('Shape')
    expect(note()).toBeUndefined()
    select({})
    expect(note()).toContain('These settings are for the whole document')
  })

  it('changes the data flow speed and the counters without filing undo steps', () => {
    const speed = panel().querySelector<HTMLElement>('[role="slider"][aria-label="Data flow speed"]')!
    press(speed, 'ArrowRight')
    press(speed, 'ArrowRight')
    act(() => void speed.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })))
    expect(doc().settings.sim.speed).toBe(1.5)
    const counters = panel().querySelector<HTMLElement>('[aria-label="Show counters"]')!
    act(() => counters.click())
    expect(doc().settings.sim.showCounters).toBe(true)
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('does not lose text that is still being typed when the selection is replaced under it', () => {
    select({ nodeIds: ['a'] })
    type(panel().querySelector('textarea')!, 'Typed but not left')
    select({ nodeIds: ['b'] })
    expect(doc().nodes.a.label).toBe('Typed but not left')
    expect(doc().nodes.b.label).toBe('Beta')
    expect(panel().querySelector('textarea')!.value).toBe('Beta')
  })

  it('keeps a section folded while the selection changes', () => {
    select({ nodeIds: ['a'] })
    const toggle = () =>
      [...panel().querySelectorAll<HTMLButtonElement>('.k-section__toggle')].find((b) => b.textContent === 'Position and size')!
    act(() => toggle().click())
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    select({ edgeIds: ['ab'] })
    select({ nodeIds: ['b'] })
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
  })

  describe('Diagram inside', () => {
    const section = () =>
      [...panel().querySelectorAll<HTMLElement>('.k-section')].find(
        (el) => el.querySelector('.k-section__title')?.textContent === 'Diagram inside',
      )!
    const button = (text: string) =>
      [...section().querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)
    /** The row of "Also use it for" with the given name: its count and its button. */
    const similar = (name: string) => {
      const field = [...section().querySelectorAll<HTMLElement>('.k-field')].find(
        (el) => el.querySelector('.k-field__label')?.textContent === name,
      )!
      return {
        count: field.querySelector('.insp-similar__count')?.textContent,
        button: field.querySelector<HTMLButtonElement>('button')!,
      }
    }
    const nameField = () => section().querySelector<HTMLInputElement>('input[type="text"]')!
    const past = () => useDoc.getState().past.length

    /** Three more boxes like "a" (one of them red like it), so there is something to share a diagram with. */
    const addBoxes = () =>
      act(() => {
        const layerId = doc().layers[0].id
        const add = useDoc.getState().addNode
        add({ id: 'c', layerId, kind: 'box', x: 0, z: 200, label: 'Gamma', style: { fill: '#ff6b63' } })
        add({ id: 'd', layerId, kind: 'box', x: 300, z: 200, label: 'Delta' })
        add({ id: 'e', layerId, kind: 'box', x: 600, z: 200, label: 'alpha' })
      })

    it('says what it is for and creates a diagram in one undo step', () => {
      select({ nodeIds: ['a'] })
      expect(section().textContent).toContain('Give this shape a diagram of its own: explode it to show what is inside.')
      // Nothing to share yet, so there is no list of existing diagrams to choose from.
      expect(section().textContent).not.toContain('Use an existing diagram')
      act(() => button('Create a diagram inside')!.click())
      const id = doc().nodes.a.explodesTo!
      expect(doc().diagrams?.[id].name).toBe('Inside Alpha')
      expect(past()).toBe(1)
      expect(nameField().value).toBe('Inside Alpha')
      expect(section().textContent).toContain('Only this shape uses it.')
      expect(button('Create a diagram inside')).toBeUndefined()
      act(() => useDoc.getState().undo())
      expect(doc().nodes.a.explodesTo).toBeUndefined()
      expect(button('Create a diagram inside')).toBeDefined()
    })

    it('offers the diagrams that exist to a shape without one', () => {
      act(() => void useDoc.getState().createSubDiagram('a'))
      select({ nodeIds: ['b'] })
      expect(section().textContent).toContain('Use an existing diagram')
      expect(section().querySelector('.k-select')?.textContent).toContain('Choose a diagram')
    })

    it('renames the diagram when the field is left', () => {
      act(() => void useDoc.getState().createSubDiagram('a'))
      const id = doc().nodes.a.explodesTo!
      select({ nodeIds: ['a'] })
      type(nameField(), 'Inside the box')
      expect(doc().diagrams?.[id].name).toBe('Inside Alpha')
      act(() => nameField().blur())
      expect(doc().diagrams?.[id].name).toBe('Inside the box')
      expect(past()).toBe(2)
      // An empty name is not a name: the diagram keeps the one it has, and the field shows it again.
      type(nameField(), '   ')
      act(() => nameField().blur())
      expect(doc().diagrams?.[id].name).toBe('Inside the box')
      expect(nameField().value).toBe('Inside the box')
    })

    it('counts the shapes that are the same and gives them the diagram in one undo step', () => {
      addBoxes()
      act(() => void useDoc.getState().createSubDiagram('a'))
      const id = doc().nodes.a.explodesTo!
      select({ nodeIds: ['a'] })
      expect(similar('Same type').count).toBe('3 shapes')
      expect(similar('Same shape').count).toBe('3 shapes')
      expect(similar('Same text').count).toBe('1 shape')
      expect(similar('Same colour').count).toBe('1 shape')
      const before = past()

      act(() => similar('Same colour').button.click())
      expect(doc().nodes.c.explodesTo).toBe(id)
      expect(doc().nodes.d.explodesTo).toBeUndefined()
      expect(similar('Same colour').button.textContent).toBe('Applied')
      expect(similar('Same colour').button.disabled).toBe(true)
      expect(section().textContent).toContain('2 shapes use it.')

      act(() => similar('Same type').button.click())
      expect(['a', 'c', 'd', 'e'].map((n) => doc().nodes[n].explodesTo)).toEqual([id, id, id, id])
      expect(doc().nodes.b.explodesTo).toBeUndefined()
      expect(past()).toBe(before + 2)
      expect(section().textContent).toContain('4 shapes use it.')

      act(() => useDoc.getState().undo())
      expect(['c', 'd', 'e'].map((n) => doc().nodes[n].explodesTo)).toEqual([id, undefined, undefined])
    })

    it('has nothing to apply where no other shape is the same', () => {
      act(() => void useDoc.getState().createSubDiagram('b'))
      select({ nodeIds: ['b'] })
      expect(similar('Same shape').count).toBe('None')
      expect(similar('Same shape').button.disabled).toBe(true)
      expect(similar('Same shape').button.textContent).toBe('Apply')
    })

    it('removes the diagram from the shape, and the diagram with it when nothing else uses it', () => {
      addBoxes()
      act(() => {
        const id = useDoc.getState().createSubDiagram('a')!
        useDoc.getState().linkSubDiagram(['c'], id)
      })
      const id = doc().nodes.a.explodesTo!
      select({ nodeIds: ['a'] })
      act(() => button('Remove the diagram inside')!.click())
      expect(doc().nodes.a.explodesTo).toBeUndefined()
      expect(doc().diagrams?.[id]).toBeDefined()
      select({ nodeIds: ['c'] })
      act(() => button('Remove the diagram inside')!.click())
      expect(doc().nodes.c.explodesTo).toBeUndefined()
      expect(doc().diagrams?.[id]).toBeUndefined()
      act(() => useDoc.getState().undo())
      expect(doc().diagrams?.[id]).toBeDefined()
    })

    it('does not offer to open the diagram one is already in', () => {
      act(() => {
        const store = useDoc.getState()
        const id = store.createSubDiagram('a')!
        store.enterDiagram('a')
        // A shape inside the diagram that points back at it, as a copy of "a" pasted in there would.
        store.addNode({ id: 'x', layerId: useDoc.getState().doc.layers[0].id, kind: 'box', label: 'Inner' })
        store.linkSubDiagram(['x'], id)
      })
      select({ nodeIds: ['x'] })
      expect(button('Open')!.disabled).toBe(true)
      expect(section().textContent).toContain('This is the diagram you are in.')
      expect(section().textContent).toContain('2 shapes use it.')
      // Nor is it offered to the shapes beside it: it could never be opened from in here.
      act(() => void useDoc.getState().addNode({ id: 'y', layerId: doc().layers[0].id, kind: 'box', label: 'Other' }))
      select({ nodeIds: ['y'] })
      expect(section().textContent).not.toContain('Use an existing diagram')
    })

    it('opens the diagram', async () => {
      act(() => void useDoc.getState().createSubDiagram('a'))
      const id = doc().nodes.a.explodesTo!
      select({ nodeIds: ['a'] })
      await act(async () => {
        button('Open')!.click()
        await vi.waitFor(() => expect(doc().openDiagramId).toBe(id), { timeout: 3000 })
      })
      // The stage now shows the (empty) diagram, with nothing selected: the panel is about that diagram.
      expect(Object.keys(doc().nodes)).toEqual([])
      expect(title()).toBe('Diagram')
      expect(detail()).toBe('Inside Alpha')
    })
  })

  describe('shape themes and artwork', () => {
    /** The field of the first group with the given label. */
    const field = (label: string) =>
      [...panel().querySelectorAll<HTMLElement>('.insp-lead .k-field')].find(
        (el) => el.querySelector('.k-field__label')?.textContent === label,
      )
    const labels = () => [...panel().querySelectorAll('.insp-lead .k-field__label')].map((el) => el.textContent)
    /** Opens the list of a field's select and returns its entries by their text. */
    const list = (label: string): Map<string, HTMLElement> => {
      act(() => field(label)!.querySelector<HTMLButtonElement>('.k-select')!.click())
      return new Map([...document.querySelectorAll<HTMLElement>('[role="option"]')].map((option) => [option.textContent?.trim() ?? '', option]))
    }
    const pictures = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('.insp-picture')]
    const addOwnArtwork = () =>
      act(() => void useDoc.getState().addNode({ id: 'art', layerId: doc().layers[0].id, artSvg: TOKEN, x: 0, z: 300, label: 'Token' }))

    it('offers the shape themes, shows a few shapes of the chosen one and says what choosing does', () => {
      expect(field('Icon set')!.querySelector('.k-select')?.textContent).toBe('Classic shapes')
      expect(field('Icon set')!.textContent).toContain('Plain boxes, diamonds, clouds and cylinders.')
      expect(panel().textContent).toContain('Changes how concept shapes are drawn. Your diagram stays as it is.')
      // The classic theme has no pictures: its samples are the basic shapes themselves.
      const strip = panel().querySelector<HTMLElement>('.insp-strip')!
      expect(pictures(strip).map((el) => el.tagName.toLowerCase())).toEqual(['svg', 'svg', 'svg', 'svg', 'svg'])
      expect([...list('Icon set').keys()]).toContain('Panel pictures')
    })

    it('says under the field that pictures and lines are drawn by hand while the drawing is in a set that draws them so', () => {
      const BY_HAND = 'Draws pictures, lines and names by hand. Your diagram stays as it is.'
      const EXACT = 'Changes how concept shapes are drawn. Your diagram stays as it is.'
      expect(panel().textContent).not.toContain(BY_HAND)
      act(() => useDoc.getState().setShapeTheme('panel-test'))
      expect(panel().textContent).toContain(BY_HAND)
      expect(panel().textContent).not.toContain(EXACT)
      act(() => useDoc.getState().undo())
      expect(panel().textContent).toContain(EXACT)
      expect(panel().textContent).not.toContain(BY_HAND)
    })

    it('draws the diagram in the chosen theme, and one undo brings the shapes back', () => {
      act(() => void useDoc.getState().addNode({ id: 'slack', layerId: doc().layers[0].id, concept: 'slack', x: 0, z: 300 }))
      const before = doc().nodes.slack
      expect(before.kind).toBe('roundedBox')
      const themes = list('Icon set')
      act(() => themes.get('Panel pictures')!.click())
      expect(doc().settings.shapeTheme).toBe('panel-test')
      expect(doc().nodes.slack).toMatchObject({ kind: 'art', art: 'panel-test/slack', position: before.position, label: 'Slack' })
      // Shapes that are not concepts, and the connector between them, are exactly what they were.
      expect(doc().nodes.a.kind).toBe('box')
      expect(doc().edges.ab.label).toBe('calls')
      expect(useDoc.getState().past).toHaveLength(2)
      expect(field('Icon set')!.querySelector('.k-select')?.textContent).toBe('Panel pictures')
      expect(field('Icon set')!.textContent).toContain('A token for Slack.')
      // The theme's own picture is the sample now: an image, never markup in the page.
      const strip = panel().querySelector<HTMLElement>('.insp-strip')!
      expect(pictures(strip).map((el) => el.tagName.toLowerCase())).toEqual(['img'])
      expect(strip.querySelector('img')!.getAttribute('src')).toMatch(/^data:image\/svg\+xml/)

      act(() => useDoc.getState().undo())
      expect(doc().settings.shapeTheme).toBe('classic')
      expect(doc().nodes.slack).toBe(before)
      expect(field('Icon set')!.querySelector('.k-select')?.textContent).toBe('Classic shapes')
    })

    it('shows a shape made of artwork as what it is: its picture, a body colour, no border', () => {
      addOwnArtwork()
      select({ nodeIds: ['art'] })
      // Its lines are one colour beside its body: they are its mark, and take a colour of their own (art/mark.ts).
      expect(labels()).toEqual(['Kind', 'Artwork', 'Name', 'State', 'Fill', 'Name under the shape', 'Mark colour', 'Text size', 'Opacity'])
      expect(pictures(field('Artwork')!)).toHaveLength(1)
      expect(field('Artwork')!.textContent).toContain('Its own picture')
      // The kit names a colour that is one of the swatches by that swatch; the row shows the code, so the name keeps it.
      expect(field('Fill')!.querySelector('button')?.getAttribute('aria-label')).toBe("Colour of the artwork's body: Green, #2FC55E")
      const replace = [...panel().querySelectorAll<HTMLButtonElement>('.insp-lead button')].find(
        (b) => b.textContent?.trim() === 'Replace with an SVG file',
      )
      expect(replace?.disabled).toBe(false)
      // A basic shape has a border and no artwork, as before.
      select({ nodeIds: ['a'] })
      expect(labels()).toEqual(['Kind', 'Name', 'State', 'Fill', 'Border', 'Corner radius', 'Text colour', 'Text size', 'Opacity'])
    })

    describe('the field "Kind" is a door to the list of every shape ("Change shape…", ui/turnInto)', () => {
      const door = () => field('Kind')!.querySelector<HTMLButtonElement>('button')

      beforeEach(() => registerCommands(splitDefs(turnIntoCommands())))
      afterEach(() => {
        unregisterCommands([TURN_INTO])
        forgetCommandMeta([TURN_INTO])
        act(() => useUI.getState().openDialog(null))
      })

      it('says what the shape is on a button, and a press opens the list: the panel has no list of kinds of its own', () => {
        addOwnArtwork()
        select({ nodeIds: ['art'] })
        expect(door()!.textContent).toBe('Artwork')
        expect(door()!.getAttribute('aria-label')).toBe(`Artwork. ${TITLE}`)
        expect(door()!.getAttribute('aria-haspopup')).toBeNull()
        expect(field('Kind')!.querySelector('.k-select')).toBeNull()
        act(() => door()!.click())
        expect(useUI.getState().dialog).toBe('turnInto')
        expect(document.querySelector('[role="listbox"]')).toBeNull()
        // Nothing has changed by opening the list.
        expect(doc().nodes.art.kind).toBe('art')
      })

      it('names the ready-made shape a shape was made as, the outline of a plain one, and "Mixed" for shapes of several sorts', () => {
        act(() => void useDoc.getState().addNode({ id: 'queue', layerId: doc().layers[0].id, concept: 'queue', x: 0, z: 300 }))
        select({ nodeIds: ['queue'] })
        expect(door()!.textContent).toBe('Queue')
        select({ nodeIds: ['a'] })
        expect(door()!.textContent).toBe('Box')
        select({ nodeIds: ['a', 'queue'] })
        expect(door()!.textContent).toBe('Mixed')
      })

      it('stands for a picture too, as the command does', () => {
        act(() => void useDoc.getState().addNode({ id: 'photo', layerId: doc().layers[0].id, kind: 'image', x: 0, z: 300 }))
        select({ nodeIds: ['photo'] })
        expect(door()!.textContent).toBe('Image')
        expect(door()!.disabled).toBe(false)
      })

      it('is greyed with the command’s sentence where the command cannot run', () => {
        act(() => useDoc.getState().updateNodes(['a'], { locked: true }))
        select({ nodeIds: ['a'] })
        expect(door()!.disabled).toBe(true)
        expect(door()!.getAttribute('aria-label')).toMatch(new RegExp(`^Box\\. ${TITLE} The selected shape is locked\\.`))
        act(() => door()!.click())
        expect(useUI.getState().dialog).toBeNull()
      })
    })

    it('keeps the proportions of artwork when its width is typed', () => {
      addOwnArtwork()
      select({ nodeIds: ['art'] })
      const width = numberField('W')
      type(width, '192')
      act(() => width.blur())
      expect(doc().nodes.art.size).toMatchObject({ width: 192, depth: 128 })
      expect(numberField('D').value).toBe('128')
      expect(useDoc.getState().past).toHaveLength(2)
    })

    it('keeps the proportions of artwork by default, and sets width and depth apart once that is switched off', () => {
      addOwnArtwork()
      select({ nodeIds: ['art'] })
      const keep = () => panel().querySelector<HTMLInputElement>('[aria-label="Keep proportions"]')!
      expect(keep().checked).toBe(true)
      const depth = doc().nodes.art.size.depth
      act(() => keep().click())
      expect(keep().checked).toBe(false)
      expect(panel().textContent).toContain('The picture is fitted into the shape, never stretched')
      const width = numberField('W')
      type(width, '333')
      act(() => width.blur())
      expect(doc().nodes.art.size.width).toBe(333)
      expect(doc().nodes.art.size.depth).toBe(depth)
      // Basic shapes have nothing to keep: the switch is about artwork.
      select({ nodeIds: ['a'] })
      expect(panel().querySelector('[aria-label="Keep proportions"]')).toBeNull()
    })

    it('applies the border of a mixed selection to the shapes that have one', () => {
      addOwnArtwork()
      select({ nodeIds: ['a', 'art'] })
      expect(labels()).toEqual(['Kind', 'Name', 'State', 'Fill', 'Border', 'Corner radius', 'Text colour', 'Text size', 'Opacity'])
      const width = panel().querySelector<HTMLInputElement>('input[aria-label="Border width"]')!
      // The box alone decides what the field shows; the artwork's zero is not part of it.
      expect(width.value).toBe('2')
      type(width, '5')
      act(() => width.blur())
      expect(doc().nodes.a.style.strokeWidth).toBe(5)
      expect(doc().nodes.art.style.strokeWidth).toBe(0)
      // Several artwork shapes show their pictures side by side.
      act(() => void useDoc.getState().addNode({ id: 'art2', layerId: doc().layers[0].id, artSvg: TOKEN, x: 300, z: 300 }))
      select({ nodeIds: ['art', 'art2'] })
      expect(pictures(field('Artwork')!)).toHaveLength(2)
      expect(labels()).not.toContain('Border')
    })
  })

  it('leaves locked shapes where they are', () => {
    act(() => useDoc.getState().updateNodes(['a'], { locked: true }))
    select({ nodeIds: ['a'] })
    expect(numberField('X').disabled).toBe(true)
    expect(panel().textContent).toContain('Locked. Unlock to move or resize.')
  })

  describe('the concept’s hint under the header', () => {
    const hint = () => panel().querySelector<HTMLElement>('[data-testid="inspector-hint"]')

    /** Two shapes made from concepts beside the two basic ones, and the interface the test is about. */
    function withConcepts(appMode: 'factory' | 'basic'): void {
      act(() => {
        useDoc.getState().apply((draft) => {
          const layerId = draft.layers[0].id
          draft.nodes.agent = createNode({ id: 'agent', layerId, concept: 'ephemeral-agent', x: 0, z: 300, label: 'Coding agent' })
          draft.nodes.graph = createNode({ id: 'graph', layerId, concept: 'context-graph', x: 300, z: 300 })
          draft.edges.agentGraph = createEdge({ id: 'agentGraph', source: 'agent', target: 'graph' })
        })
        useUI.setState({ appMode })
      })
    }

    it('says in AI factory what the one selected shape is, in the catalogue’s line, right under the header', () => {
      withConcepts('factory')
      select({ nodeIds: ['agent'] })
      expect(title()).toBe('Shape')
      expect(detail()).toBe('Coding agent')
      expect(hint()?.textContent).toBe('Spins up for one task, then goes away.')
      // Pinned with the header: after it, and not in what scrolls.
      expect(panel().querySelector('.insp__head')!.nextElementSibling).toBe(hint())
      expect(hint()!.closest('.insp__scroll')).toBeNull()
      expect(hint()!.classList.contains('insp-note')).toBe(true)
      select({ nodeIds: ['graph'] })
      expect(hint()?.textContent).toBe("The organisation's code, services, owners and documents as a graph that grounds an agent before it acts.")
    })

    it('says nothing for several shapes, a connector, a shape with a connector, a basic shape and no selection', () => {
      withConcepts('factory')
      expect(hint()).toBeNull()
      select({ nodeIds: ['agent', 'graph'] })
      expect(hint()).toBeNull()
      select({ edgeIds: ['agentGraph'] })
      expect(hint()).toBeNull()
      select({ nodeIds: ['agent'], edgeIds: ['agentGraph'] })
      expect(hint()).toBeNull()
      select({ nodeIds: ['a'] })
      expect(title()).toBe('Shape')
      expect(hint()).toBeNull()
      select({ nodeIds: [] })
      expect(hint()).toBeNull()
    })

    it('says nothing in Basic, for the same shape', () => {
      withConcepts('basic')
      select({ nodeIds: ['agent'] })
      expect(detail()).toBe('Coding agent')
      expect(hint()).toBeNull()
      act(() => useUI.setState({ appMode: 'factory' }))
      expect(hint()).not.toBeNull()
      act(() => useUI.setState({ appMode: 'basic' }))
      expect(hint()).toBeNull()
    })

    it('a line that fits is no stop for Tab and has no tooltip', () => {
      withConcepts('factory')
      select({ nodeIds: ['agent'] })
      expect(hint()!.hasAttribute('data-cut')).toBe(false)
      expect(hint()!.hasAttribute('tabindex')).toBe(false)
    })

    it('a line that is cut after two lines is whole in a tooltip, and Tab stops at it', () => {
      // A DOM without layout has no heights: the line is given three lines of words in a box of two.
      const heights = { scrollHeight: 51, clientHeight: 34 }
      const before = {
        scrollHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight'),
        clientHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight'),
      }
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => heights.scrollHeight })
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => heights.clientHeight })
      vi.useFakeTimers()
      try {
        withConcepts('factory')
        select({ nodeIds: ['graph'] })
        const line = hint()!
        expect(line.hasAttribute('data-cut')).toBe(true)
        expect(line.tabIndex).toBe(0)
        const over = new MouseEvent('pointerover', { bubbles: true })
        Object.defineProperty(over, 'pointerType', { value: 'mouse' })
        act(() => void line.dispatchEvent(over))
        act(() => void vi.advanceTimersByTime(600))
        const tip = document.getElementById(line.getAttribute('aria-describedby') ?? '')
        expect(tip?.getAttribute('role')).toBe('tooltip')
        expect(tip?.textContent).toBe(line.textContent)
      } finally {
        vi.useRealTimers()
        for (const name of ['scrollHeight', 'clientHeight'] as const) {
          const was = before[name]
          if (was) Object.defineProperty(HTMLElement.prototype, name, was)
          else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]
        }
      }
    })
  })

  describe('the line of the pack under the header', () => {
    const ROUTER = 'x-hello.router'
    const pack = () => panel().querySelector<HTMLElement>('[data-testid="inspector-pack"]')
    const hint = () => panel().querySelector<HTMLElement>('[data-testid="inspector-hint"]')

    /**
     * A shape of a copied pack and a shape of the catalogue beside the two basic ones, and the interface the test is about. The pack's shape keeps the
     * id of its concept as a drawing that was opened keeps it, whether or not the pack is read: a new shape takes only a concept that is known.
     */
    function withAPacksShape(appMode: 'factory' | 'basic'): void {
      act(() => {
        useDoc.getState().apply((draft) => {
          const layerId = draft.layers[0].id
          draft.nodes.router = { ...createNode({ id: 'router', layerId, kind: 'box', x: 0, z: 300, label: 'Router' }), concept: ROUTER }
          draft.nodes.agent = createNode({ id: 'agent', layerId, concept: 'ephemeral-agent', x: 300, z: 300, label: 'Coding agent' })
        })
        useUI.setState({ appMode })
      })
    }

    afterEach(() => {
      layCopiedConcepts([])
      keepListedPacks(new Map())
    })

    it('says in AI factory which copied pack the one selected shape comes from, right under the header while the pack is away', () => {
      withAPacksShape('factory')
      select({ nodeIds: ['router'] })
      expect(pack()?.textContent).toBe('From the copied pack "hello", which is not read in this workspace.')
      expect(panel().querySelector('.insp__head')!.nextElementSibling).toBe(pack())
      expect(pack()!.closest('.insp__scroll')).toBeNull()
    })

    it('says in AI factory that the pack has no such shape now, where the workspace reads the pack without that shape', () => {
      keepListedPacks(new Map([['hello', 'read']]))
      withAPacksShape('factory')
      select({ nodeIds: ['router'] })
      expect(pack()?.textContent).toBe('From the copied pack "hello", which has no shape "router" now.')
    })

    it('says it under the line of what the shape is once the workspace reads the pack', () => {
      layCopiedConcepts([{ ...conceptById('ephemeral-agent')!, id: ROUTER, name: 'Router · Hello pack' }])
      withAPacksShape('factory')
      select({ nodeIds: ['router'] })
      expect(pack()?.textContent).toBe('From the pack "hello", copied into this workspace.')
      expect(hint()!.nextElementSibling).toBe(pack())
    })

    it('says nothing for a shape of a pack that comes with the app: under its header stands the line of what it is and nothing more, as before', () => {
      withAPacksShape('factory')
      select({ nodeIds: ['agent'] })
      expect(pack()).toBeNull()
      expect(hint()?.textContent).toBe('Spins up for one task, then goes away.')
      expect(hint()!.nextElementSibling).toBe(panel().querySelector('.insp__scroll'))
    })

    it('says nothing for a basic shape, for several shapes and for no selection', () => {
      withAPacksShape('factory')
      select({ nodeIds: ['a'] })
      expect(pack()).toBeNull()
      select({ nodeIds: ['router', 'a'] })
      expect(pack()).toBeNull()
      select({ nodeIds: [] })
      expect(pack()).toBeNull()
    })

    it('says nothing in Basic, for the same shape', () => {
      withAPacksShape('basic')
      select({ nodeIds: ['router'] })
      expect(pack()).toBeNull()
    })
  })
})
