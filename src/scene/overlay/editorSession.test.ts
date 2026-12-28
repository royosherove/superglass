// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { editCommands } from '../../commands/defs/edit'
import { FIND_A_COMMAND, helpCommands } from '../../commands/defs/help'
import { insertCommands } from '../../commands/defs/insert'
import { toolCommands } from '../../commands/defs/tools'
import { splitDefs } from '../../commands/meta'
import { openedToAddAShape } from '../../commands/palette/openedFor'
import { nameKeptOpen } from '../../commands/palette/enterPassed'
import { runRow } from '../../commands/palette/pickLands'
import { listed } from '../../commands/palette/testkit'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { allCommands, IS_MAC, installHotkeys, registerCommands, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import { KINDS } from '../../model/defaults'
import { shapeAsOf } from '../../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import type { EditingTarget } from '../../store/uiStore'
import { useVisuals } from '../interaction/visuals'
import { WHOLE_WORD_LETTERS } from '../nodes/labelText'
import { NOTHING_TYPED, useNameTyped } from '../nodes/nameTyped'
import { runEditorSession } from './editorSession'
import { currentLabel } from './labelCommit'

const store = () => useDoc.getState()
const ui = () => useUI.getState()

let layer = ''
let teardown: Array<() => void> = []

/** Opens the inline editor on an item the way LabelEditor does, and returns the field to type into. */
function edit(target: EditingTarget, parent: HTMLElement = document.body): HTMLTextAreaElement {
  const box = document.createElement('div')
  const input = document.createElement('textarea')
  // The field starts out holding the label, as LabelEditor's does.
  input.value = (target.type === 'node' ? currentLabel(target) : store().doc.edges[target.id]?.label) ?? ''
  box.append(input)
  parent.append(box)
  ui().setEditing(target)
  const end = runEditorSession(target, box, input)
  teardown.push(() => {
    end()
    box.remove()
  })
  return input
}

beforeEach(() => {
  store().newDocument('Shop')
  layer = store().doc.layers[0].id
  useUI.setState({
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: layer,
    editing: null,
    exporting: false,
    diagramTransition: null,
    tool: 'select',
    placing: null,
  })
  teardown = [startStoreSync()]
})

afterEach(() => {
  for (const end of teardown.reverse()) end()
  useUI.setState({ editing: null, exporting: false, diagramTransition: null, tool: 'select', placing: null })
  vi.useRealTimers()
})

/** Types into the field the way a person does: the text changes and the field says so. */
function type(input: HTMLTextAreaElement, text: string): void {
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function press(input: HTMLTextAreaElement, key: string): void {
  input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
}

describe('text being typed when the stage is about to change', () => {
  it('is written before a shape explodes into its diagram, as one undo step', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    store().createSubDiagram(orders)
    const input = edit({ type: 'node', id: orders })
    input.value = 'Orders service'
    const steps = store().past.length

    // What scene/diagramTransition.ts does: announce the swap, then swap.
    ui().setDiagramTransition('entering')
    expect(store().doc.nodes[orders].label).toBe('Orders service')
    expect(store().past.length).toBe(steps + 1)
    expect(ui().editing).toBeNull()

    store().enterDiagram(orders)
    ui().setDiagramTransition(null)
    store().exitDiagram()
    expect(store().doc.nodes[orders].label).toBe('Orders service')
  })

  it('is written before a diagram collapses back into its shape', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const diagram = store().createSubDiagram(orders)!
    store().enterDiagram(orders)
    const queue = store().addNode({ layerId: store().doc.layers[0].id, label: '' })
    const input = edit({ type: 'node', id: queue })
    input.value = 'Queue'

    ui().setDiagramTransition('leaving')
    expect(store().doc.nodes[queue].label).toBe('Queue')
    expect(ui().editing).toBeNull()

    store().exitDiagram()
    ui().setDiagramTransition(null)
    expect(store().doc.diagrams?.[diagram].nodes[queue].label).toBe('Queue')
  })

  it('is written when an export starts', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id: orders })
    input.value = 'Orders service'
    ui().setExporting(true)
    expect(store().doc.nodes[orders].label).toBe('Orders service')
    expect(ui().editing).toBeNull()
  })

  it('stays in the field when the change is over: an edit begun meanwhile carries on', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    ui().setDiagramTransition('entering')
    const input = edit({ type: 'node', id: orders })
    input.value = 'Orders service'
    ui().setDiagramTransition(null)
    expect(ui().editing).toEqual({ type: 'node', id: orders })
    expect(store().doc.nodes[orders].label).toBe('Orders')
  })
})

describe('text being typed is kept for the autosave', () => {
  it('is in the document once the typing pauses, without an undo step, and the field stays open', () => {
    vi.useFakeTimers()
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id: orders })
    const steps = store().past.length
    const revision = store().revision

    type(input, 'Orders ser')
    vi.advanceTimersByTime(300)
    type(input, 'Orders service')
    vi.advanceTimersByTime(600)
    // Still typing: nothing has been written yet.
    expect(store().doc.nodes[orders].label).toBe('Orders')
    vi.advanceTimersByTime(400)
    expect(store().doc.nodes[orders].label).toBe('Orders service')
    expect(store().revision).toBeGreaterThan(revision)
    expect(store().past.length).toBe(steps)
    expect(ui().editing).toEqual({ type: 'node', id: orders })
  })

  it('is in the document before the page goes away or is hidden', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id: orders })
    type(input, 'A long sentence I typed and never committed')
    window.dispatchEvent(new Event('pagehide'))
    expect(store().doc.nodes[orders].label).toBe('A long sentence I typed and never committed')
    expect(ui().editing).toEqual({ type: 'node', id: orders })

    type(input, 'And some more')
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    try {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
    } finally {
      Reflect.deleteProperty(document, 'visibilityState')
    }
    expect(store().doc.nodes[orders].label).toBe('And some more')
  })

  it('still makes the whole edit one undo step, back to the label it began with', () => {
    vi.useFakeTimers()
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    // One other step: the shape is not what the latest step made, so its name is a step of its own (AI factory).
    store().updateNode(orders, { rotation: 15 })
    const input = edit({ type: 'node', id: orders })
    const steps = store().past.length
    type(input, 'Orders ser')
    vi.advanceTimersByTime(1000)
    type(input, 'Orders service')
    vi.advanceTimersByTime(1000)
    press(input, 'Enter')
    expect(store().doc.nodes[orders].label).toBe('Orders service')
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(store().doc.nodes[orders].label).toBe('Orders')
    store().redo()
    expect(store().doc.nodes[orders].label).toBe('Orders service')
  })

  it('leaves no undo step when the text ends up as it began', () => {
    vi.useFakeTimers()
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id: orders })
    const steps = store().past.length
    type(input, 'Something else')
    vi.advanceTimersByTime(1000)
    expect(store().doc.nodes[orders].label).toBe('Something else')
    type(input, 'Orders')
    press(input, 'Escape')
    expect(store().doc.nodes[orders].label).toBe('Orders')
    expect(store().past.length).toBe(steps)
  })

  it('does not remove a text shape that is empty for the moment', () => {
    vi.useFakeTimers()
    const note = store().addNode({ layerId: layer, kind: 'text', label: 'Remember this' })
    const input = edit({ type: 'node', id: note })
    type(input, '')
    vi.advanceTimersByTime(1000)
    window.dispatchEvent(new Event('pagehide'))
    expect(store().doc.nodes[note].label).toBe('Remember this')
    type(input, 'Remember that')
    press(input, 'Enter')
    expect(store().doc.nodes[note].label).toBe('Remember that')
  })

  it('stops listening when the edit is over', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id: orders })
    type(input, 'Orders service')
    press(input, 'Enter')
    const revision = store().revision
    input.value = 'Typed into a field that is on its way out'
    window.dispatchEvent(new Event('pagehide'))
    expect(store().revision).toBe(revision)
    expect(store().doc.nodes[orders].label).toBe('Orders service')
  })
})

describe('a key pressed with Ctrl in the open name of a shape', () => {
  const NEXT_PART = 't.name.next'
  const czechGreaterThan = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { code: 'Period', bubbles: true, cancelable: true, ...init })

  beforeEach(() => registerCommands([{ id: NEXT_PART, title: 'Next part', group: 'Help', keys: ['Alt+Mod+.'], allowInInputs: true, run: () => {} }]))
  afterEach(() => unregisterCommands([NEXT_PART]))

  it('writes the name typed so far as an undo step before a command that runs from the field, and none for a character typed with AltGr off a Mac', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    // One other step: the shape is not what the latest step made, so its name is a step of its own.
    store().updateNode(orders, { rotation: 15 })
    const input = edit({ type: 'node', id: orders })
    const steps = store().past.length
    type(input, 'Orders, paid')
    // A Czech keyboard types > with AltGr and the period key; a browser may report Ctrl and Alt beside the AltGr state.
    input.dispatchEvent(czechGreaterThan({ key: '>', ctrlKey: true, altKey: true, modifierAltGraph: true }))
    expect(store().past.length).toBe(steps + (IS_MAC ? 1 : 0))
    input.dispatchEvent(czechGreaterThan({ key: '.', ctrlKey: !IS_MAC, metaKey: IS_MAC, altKey: true }))
    expect(store().past.length).toBe(steps + 1)
  })
})

describe('the open name of a shape while a later phase is shown', () => {
  const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES
  const REVIEW = FIXTURE_TURNED.shape
  const nameAt = (phase: string): string => shapeAsOf(store().doc, store().doc.nodes[REVIEW], phase).label

  /** The drawing in three phases with Pilot shown, in which "Review", a shape of Today, is "Looked over twice" from Pilot on. */
  const openRenamed = (): HTMLTextAreaElement => {
    const made = phasesFixture()
    made.nodes[REVIEW].later = [{ from: PILOT, label: 'Looked over twice' }]
    store().setDocument(made)
    pressPhase(PILOT)
    return edit({ type: 'node', id: REVIEW })
  }

  afterEach(() => pressPhase(null))

  it('opens with the name that the phase draws, and Enter writes what was typed from that phase on in one step of Undo', () => {
    vi.useFakeTimers()
    const input = openRenamed()
    expect(input.value).toBe('Looked over twice')
    type(input, 'Looked over')
    vi.advanceTimersByTime(1000)
    type(input, 'Looked over by four')
    vi.advanceTimersByTime(1000)
    press(input, 'Enter')
    expect([TODAY, PILOT].map(nameAt)).toEqual(['Review', 'Looked over by four'])
    expect(store().past.length).toBe(1)
    store().undo()
    expect([TODAY, PILOT].map(nameAt)).toEqual(['Review', 'Looked over twice'])
  })

  it('Escape keeps what was typed, from that phase on', () => {
    const input = openRenamed()
    type(input, 'Looked over by four')
    press(input, 'Escape')
    expect([TODAY, PILOT].map(nameAt)).toEqual(['Review', 'Looked over by four'])
  })

  it('Escape in a field that was emptied closes on the name that the phase drew, and leaves no undo step', () => {
    vi.useFakeTimers()
    const input = openRenamed()
    type(input, 'L')
    vi.advanceTimersByTime(1000)
    type(input, '  ')
    press(input, 'Escape')
    expect([TODAY, PILOT].map(nameAt)).toEqual(['Review', 'Looked over twice'])
    expect(store().past.length).toBe(0)
  })

  it('a field emptied on purpose and closed with Enter leaves the shape unnamed from that phase on', () => {
    const input = openRenamed()
    type(input, '')
    press(input, 'Enter')
    expect([TODAY, PILOT].map(nameAt)).toEqual(['Review', ''])
  })
})

describe('Escape in the open name of a shape', () => {
  it('keeps the name a shape just made came with and closes the field, as Enter does', () => {
    const id = store().addNode({ layerId: layer, kind: 'box' })
    const steps = store().past.length
    press(edit({ type: 'node', id }), 'Escape')
    expect(store().doc.nodes[id].label).toBe(KINDS.box.label)
    expect(ui().editing).toBeNull()
    expect(store().past.length).toBe(steps)
  })

  it('keeps what was typed, as Enter does', () => {
    const id = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id })
    type(input, 'Orders service')
    press(input, 'Escape')
    expect(store().doc.nodes[id].label).toBe('Orders service')
  })

  it('never takes the name away: a field that was emptied closes on the name the edit began with, and leaves no undo step', () => {
    vi.useFakeTimers()
    const id = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id })
    const steps = store().past.length
    type(input, 'O')
    vi.advanceTimersByTime(1000)
    type(input, '  ')
    press(input, 'Escape')
    expect(store().doc.nodes[id].label).toBe('Orders')
    expect(store().past.length).toBe(steps)
    expect(ui().editing).toBeNull()
  })

  it('leaves the taking away to Enter: a field emptied on purpose and closed with Enter leaves the shape unnamed', () => {
    const id = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id })
    type(input, '')
    press(input, 'Enter')
    expect(store().doc.nodes[id].label).toBe('')
  })

  it('leaves a connector without its text when the field was emptied: a connector may go without one', () => {
    const from = store().addNode({ layerId: layer, label: 'Orders' })
    const to = store().addNode({ layerId: layer, label: 'Billing' })
    const id = store().addEdge({ source: from, target: to, label: 'pays' })!
    const input = edit({ type: 'edge', id })
    type(input, '')
    press(input, 'Escape')
    expect(store().doc.edges[id].label).toBe('')
  })
})

describe('a name that is given to the drawing while its field on the stage is open', () => {
  const pressOnPage = () => void document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
  const named = (id: string) => store().doc.nodes[id].label
  let id = ''

  beforeEach(() => {
    id = store().addNode({ layerId: layer, label: 'Orders' })
    // Its making is not the latest step: the field is that of a shape that stood before.
    store().addNode({ layerId: layer, label: 'Billing' })
  })

  it.each<[string, (input: HTMLTextAreaElement) => void]>([
    ['Enter', (input) => press(input, 'Enter')],
    ['Escape', (input) => press(input, 'Escape')],
    ['Tab', (input) => press(input, 'Tab')],
    ['a press elsewhere', pressOnPage],
    ['the keyboard going elsewhere', (input) => input.blur()],
    ['another thing opened for typing', () => ui().setEditing(null)],
    ['an export', () => ui().setExporting(true)],
    ['the page being left', () => window.dispatchEvent(new Event('pagehide'))],
  ])('is kept on %s with nothing typed, and no step of Undo is made', (_, leave) => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const input = edit({ type: 'node', id })
    store().updateNode(id, { label: 'Orders and returns' })
    const steps = store().past.length
    leave(input)
    expect(named(id)).toBe('Orders and returns')
    expect(store().past.length).toBe(steps)
    vi.restoreAllMocks()
  })

  it('is kept as well on a connector’s text', () => {
    const to = store().addNode({ layerId: layer, label: 'Billing' })
    const line = store().addEdge({ source: id, target: to, label: 'pays' })!
    const input = edit({ type: 'edge', id: line })
    store().updateEdge(line, { label: 'pays by card' })
    const steps = store().past.length
    press(input, 'Enter')
    expect(store().doc.edges[line].label).toBe('pays by card')
    expect(store().past.length).toBe(steps)
  })

  it('gives way to what was typed, also where that is the name the field opened with; Undo brings it back', () => {
    const input = edit({ type: 'node', id })
    store().updateNode(id, { label: 'Orders and returns' })
    type(input, 'Orders')
    press(input, 'Enter')
    expect(named(id)).toBe('Orders')
    store().undo()
    expect(named(id)).toBe('Orders and returns')
  })

  it('gives way to what was typed and rested on before it came; Undo brings it back', () => {
    vi.useFakeTimers()
    const input = edit({ type: 'node', id })
    type(input, 'Orders, new')
    vi.advanceTimersByTime(1000)
    store().updateNode(id, { label: 'Orders and returns' })
    press(input, 'Enter')
    expect(named(id)).toBe('Orders, new')
    store().undo()
    expect(named(id)).toBe('Orders and returns')
  })

  it('is the one that Escape leaves in a field that was emptied, whether or not the typing rested before', () => {
    vi.useFakeTimers()
    const input = edit({ type: 'node', id })
    type(input, 'O')
    vi.advanceTimersByTime(1000)
    store().updateNode(id, { label: 'Orders and returns' })
    const steps = store().past.length
    type(input, '')
    vi.advanceTimersByTime(1000)
    press(input, 'Escape')
    expect(named(id)).toBe('Orders and returns')
    expect(store().past.length).toBe(steps)
  })

  it('closes the field and writes nothing where the shape is deleted under what was typed', () => {
    const input = edit({ type: 'node', id })
    type(input, 'Orders, new')
    store().removeNodes([id])
    expect(ui().editing).toBeNull()
    expect(store().doc.nodes[id]).toBeUndefined()
    store().undo()
    expect(named(id)).toBe('Orders')
  })
})

describe('a text shape nobody typed in', () => {
  /** Drops a text shape the way the place tool does: one step in the history, then straight into its text. */
  function dropText(): { id: string; input: HTMLTextAreaElement } {
    const id = store().addNode({ layerId: layer, kind: 'text' })
    return { id, input: edit({ type: 'node', id }) }
  }

  it('is taken back when its first edit ends with nothing typed, together with the step that made it', () => {
    const box = store().addNode({ layerId: layer, label: 'Orders' })
    const { past } = store()
    const before = store().doc
    const { id, input } = dropText()
    expect(store().doc.nodes[id].label).toBe(KINDS.text.label)

    press(input, 'Escape')
    expect(store().doc.nodes[id]).toBeUndefined()
    expect(store().doc.nodes[box].label).toBe('Orders')
    // As if it had never been dropped: nothing more to undo than before, nothing to redo.
    expect(store().doc).toBe(before)
    expect(store().past).toEqual(past)
    expect(store().future).toEqual([])
    expect(ui().editing).toBeNull()
  })

  it('is taken back as well when what was typed was deleted again', () => {
    vi.useFakeTimers()
    const steps = store().past.length
    const { id, input } = dropText()
    type(input, 'Not sure yet')
    vi.advanceTimersByTime(1000)
    type(input, '   ')
    press(input, 'Enter')
    expect(store().doc.nodes[id]).toBeUndefined()
    expect(store().past.length).toBe(steps)
    expect(store().future).toEqual([])
  })

  it('stays, as two undo steps, once something was typed', () => {
    const steps = store().past.length
    const { id, input } = dropText()
    type(input, 'Checkout')
    press(input, 'Enter')
    expect(store().doc.nodes[id].label).toBe('Checkout')
    expect(store().past.length).toBe(steps + 2)
  })

  it('stays when the default was typed on purpose', () => {
    const { id, input } = dropText()
    type(input, KINDS.text.label)
    press(input, 'Enter')
    expect(store().doc.nodes[id]).toBeDefined()
  })

  it('stays when it is not new: opening and leaving an older text shape changes nothing', () => {
    const id = store().addNode({ layerId: layer, kind: 'text' })
    store().addNode({ layerId: layer, label: 'Something done since' })
    const steps = store().past.length
    press(edit({ type: 'node', id }), 'Escape')
    expect(store().doc.nodes[id]).toBeDefined()
    expect(store().past.length).toBe(steps)
  })

  it('stays when somebody wrote it: a pasted text shape is new as well', () => {
    const id = store().addNode({ layerId: layer, kind: 'text', label: 'Pasted words' })
    press(edit({ type: 'node', id }), 'Escape')
    expect(store().doc.nodes[id].label).toBe('Pasted words')
  })

  it('does not take a box back: only free text is nothing but its text', () => {
    const id = store().addNode({ layerId: layer, kind: 'box' })
    press(edit({ type: 'node', id }), 'Escape')
    expect(store().doc.nodes[id]).toBeDefined()
  })
})

describe('a text shape nobody has typed in yet, and where the next press lands', () => {
  /** The app as far as a press is concerned: the stage with its canvas and the overlay the field is in, and a panel. */
  function app(): { canvas: HTMLElement; overlay: HTMLElement; bold: HTMLElement } {
    const root = document.createElement('div')
    root.innerHTML =
      '<main class="app__stage"><div class="app__canvas"><canvas></canvas></div><div class="app__overlay"></div></main>' +
      '<aside class="app__side"><button>Bold</button></aside>'
    document.body.append(root)
    teardown.push(() => root.remove())
    return {
      canvas: root.querySelector<HTMLElement>('canvas')!,
      overlay: root.querySelector<HTMLElement>('.app__overlay')!,
      bold: root.querySelector<HTMLElement>('button')!,
    }
  }

  /** Drops a text shape the way the place tool does, with its field on the stage. */
  function dropText(overlay: HTMLElement): { id: string; input: HTMLTextAreaElement } {
    const id = store().addNode({ layerId: layer, kind: 'text' })
    ui().select({ nodeIds: [id] })
    return { id, input: edit({ type: 'node', id }, overlay) }
  }

  function pressOn(element: HTMLElement): void {
    element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
  }

  it('stays, still selected, when the press is on a control: it is about to be styled, then typed in', () => {
    vi.useFakeTimers()
    const { overlay, bold } = app()
    const steps = store().past.length
    const { id } = dropText(overlay)

    pressOn(bold)
    vi.advanceTimersByTime(50)
    expect(store().doc.nodes[id]?.label).toBe(KINDS.text.label)
    expect(store().past.length).toBe(steps + 1)
    expect(ui().selection.nodeIds).toEqual([id])
    expect(ui().editing).toBeNull()
  })

  it('is taken back when the press is on the stage', () => {
    vi.useFakeTimers()
    const { overlay, canvas } = app()
    const steps = store().past.length
    const { id } = dropText(overlay)

    pressOn(canvas)
    vi.advanceTimersByTime(50)
    expect(store().doc.nodes[id]).toBeUndefined()
    expect(store().past.length).toBe(steps)
    expect(store().future).toEqual([])
    expect(ui().editing).toBeNull()
  })

  it('stays when the press on the stage is on one of its own connection dots: a line is pulled from it', () => {
    vi.useFakeTimers()
    const { overlay, canvas } = app()
    const steps = store().past.length
    const { id } = dropText(overlay)
    useVisuals.setState({ hotDot: { nodeId: id, side: 'e' } })
    teardown.push(() => useVisuals.setState({ hotDot: null }))

    pressOn(canvas)
    vi.advanceTimersByTime(50)
    expect(store().doc.nodes[id]?.label).toBe(KINDS.text.label)
    expect(store().past.length).toBe(steps + 1)
  })

  it('stays when the press on the stage drops the next one: Shift held to drop several', () => {
    vi.useFakeTimers()
    const { overlay, canvas } = app()
    const steps = store().past.length
    ui().startPlacing({ kind: 'text' })
    const first = dropText(overlay)

    // The press that drops the second one lands while the first is still open and untouched.
    pressOn(canvas)
    const second = dropText(overlay)
    vi.advanceTimersByTime(50)
    expect(store().doc.nodes[first.id]?.label).toBe(KINDS.text.label)
    expect(ui().editing).toEqual({ type: 'node', id: second.id })

    // Leaving the last one from the keyboard keeps it as well, for as long as the shape is armed.
    press(second.input, 'Escape')
    expect(store().doc.nodes[second.id]?.label).toBe(KINDS.text.label)
    expect(store().past.length).toBe(steps + 2)
    expect(ui().editing).toBeNull()
  })

  it('still goes, whatever ends the edit, once its text was deleted: an empty text shape is no shape', () => {
    vi.useFakeTimers()
    const { overlay, bold } = app()
    const steps = store().past.length
    const { id, input } = dropText(overlay)
    type(input, '')

    pressOn(bold)
    vi.advanceTimersByTime(50)
    expect(store().doc.nodes[id]).toBeUndefined()
    expect(store().past.length).toBe(steps)
  })
})

describe('a function key that types nothing', () => {
  it('goes on from the field to the app\'s own keys: F1 and F6 are heard at the window, a letter is not, and the edit goes on', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id: orders })
    const heard: string[] = []
    const hear = (e: KeyboardEvent): void => void heard.push(`${e.type} ${e.key}`)
    window.addEventListener('keydown', hear)
    window.addEventListener('keyup', hear)
    teardown.push(() => {
      window.removeEventListener('keydown', hear)
      window.removeEventListener('keyup', hear)
    })
    for (const key of ['a', 'F1', 'F6']) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      input.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }))
    }
    expect(heard).toEqual(['keydown F1', 'keyup F1', 'keydown F6', 'keyup F6'])
    expect(ui().editing).toEqual({ type: 'node', id: orders })
  })
})

describe('the first Enter on the untouched name of a shape that the list’s Enter has just landed', () => {
  it('keeps the name the shape came with and closes the field at once, as on every name: nothing is said', () => {
    useUI.setState({ toasts: [] })
    const queue = store().addNode({ layerId: layer, label: 'Queue' })
    const input = edit({ type: 'node', id: queue })
    press(input, 'Enter')
    expect(ui().editing).toBeNull()
    expect(store().doc.nodes[queue].label).toBe('Queue')
    expect(ui().toasts).toEqual([])
  })
})

describe('Enter in the untouched name of a shape that a list has just put on the drawing', () => {
  beforeEach(() => {
    const defs = splitDefs([...insertCommands(), ...editCommands(), ...toolCommands()])
    registerCommands(defs)
    teardown.push(
      () => unregisterCommands(defs.map((command) => command.id)),
      () => startShell('full'),
    )
  })

  /** A database as a list lands it, its row chosen by Enter or by a press: the shape, and the field of its name as it opens. */
  function landed(byEnter: boolean): { id: string; input: HTMLTextAreaElement } {
    const row = listed(allCommands(), 'database').find((one) => one.command.id === 'insert.concept.database')!
    runRow(row, { connected: true, byEnter })
    const { id } = ui().editing!
    return { id, input: edit({ type: 'node', id }) }
  }
  const name = (id: string) => store().doc.nodes[id].label

  it('in the simple UI, after the list’s Enter: the first Enter is passed over, the field stays open, nothing is written, no step is left and the foot line is handed the name to say; the second closes the field and keeps the name', () => {
    startShell('lean')
    const { id, input } = landed(true)
    const steps = store().past.length
    press(input, 'Enter')
    expect([ui().editing, name(id), store().past.length, nameKeptOpen()]).toEqual([{ type: 'node', id }, 'Database', steps, 'Database'])
    press(input, 'Enter')
    expect([ui().editing, name(id), nameKeptOpen()]).toEqual([null, 'Database', null])
  })

  it('in the simple UI a letter typed after the pass takes the foot line’s sentence away, and the Enter after it closes with what was typed', () => {
    startShell('lean')
    const { id, input } = landed(true)
    press(input, 'Enter')
    type(input, 'Ledger')
    expect(nameKeptOpen()).toBeNull()
    press(input, 'Enter')
    expect([ui().editing, name(id)]).toEqual([null, 'Ledger'])
  })

  it('in the simple UI a letter typed before any Enter is the name: the first Enter closes with it and nothing is passed over', () => {
    startShell('lean')
    const { id, input } = landed(true)
    type(input, 'Ledger')
    press(input, 'Enter')
    expect([ui().editing, name(id), nameKeptOpen()]).toEqual([null, 'Ledger', null])
  })

  it('in the simple UI the pass is once: where the name is opened again after the two, the first Enter closes it', () => {
    startShell('lean')
    const { id, input } = landed(true)
    press(input, 'Enter')
    press(input, 'Enter')
    press(edit({ type: 'node', id }), 'Enter')
    expect([ui().editing, nameKeptOpen()]).toEqual([null, null])
  })

  it('in the simple UI a name that was closed by Escape and is opened again is a name like any other: the first Enter closes it', () => {
    startShell('lean')
    const { id, input } = landed(true)
    press(input, 'Escape')
    expect(ui().editing).toBeNull()
    press(edit({ type: 'node', id }), 'Enter')
    expect([ui().editing, nameKeptOpen()]).toEqual([null, null])
  })

  it('in the simple UI, after a press on the list’s row: the first Enter closes the field, and nothing is said', () => {
    startShell('lean')
    const { id, input } = landed(false)
    press(input, 'Enter')
    expect([ui().editing, name(id), nameKeptOpen()]).toEqual([null, 'Database', null])
  })

  it('in the classic UI, after the list’s Enter beside a selected shape: the first Enter closes the field, and nothing is said', () => {
    const queue = store().addNode({ layerId: layer, label: 'Queue' })
    useUI.setState({ selection: { nodeIds: [queue], edgeIds: [] } })
    const { id, input } = landed(true)
    expect(id).not.toBe(queue)
    press(input, 'Enter')
    expect([ui().editing, name(id), nameKeptOpen()]).toEqual([null, 'Database', null])
  })
})

describe('the key that opens the list of commands, pressed in the name a new shape landed with', () => {
  const SLASH: KeyboardEventInit = { key: '/', code: 'Slash' }
  const MOD_K: KeyboardEventInit = { key: 'k', code: 'KeyK', ctrlKey: !IS_MAC, metaKey: IS_MAC }

  // The list's own command and its twin for a field, heard by the app's key handler as on the page.
  beforeEach(() => {
    const list = splitDefs(helpCommands().filter((command) => command.id.startsWith(FIND_A_COMMAND)))
    registerCommands(list)
    teardown.push(installHotkeys(), () => unregisterCommands(list.map((command) => command.id)), () => setSingleKeysEnabled(true))
    useUI.setState({ dialog: null })
  })

  /** A shape as a press on the drawing lays it: its making is the latest step, its name open and whole selected. */
  function laid(): { id: string; input: HTMLTextAreaElement } {
    const id = store().addNode({ layerId: layer, label: 'Strands Labs' })
    return { id, input: edit({ type: 'node', id }) }
  }

  /** One press of a key in the field. False when the key was kept from typing its character. */
  function strike(input: HTMLTextAreaElement, key: KeyboardEventInit): boolean {
    return input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...key }))
  }

  it('"/" on the untouched name keeps the name, as Enter does, and opens the list to add a shape: no stroke is typed and no step is left', () => {
    const { id, input } = laid()
    const steps = store().past.length
    expect(strike(input, SLASH)).toBe(false)
    expect(ui().dialog).toBe('palette')
    expect(openedToAddAShape()).toBe(true)
    expect(ui().editing).toBeNull()
    expect(store().doc.nodes[id].label).toBe('Strands Labs')
    expect(store().past.length).toBe(steps)
  })

  it('Mod+K on the untouched name opens the list for anything, and the name stays as it came', () => {
    const { id, input } = laid()
    const steps = store().past.length
    strike(input, MOD_K)
    expect(ui().dialog).toBe('palette')
    expect(openedToAddAShape()).toBe(false)
    expect(store().doc.nodes[id].label).toBe('Strands Labs')
    expect(store().past.length).toBe(steps)
  })

  it.each<[string, (input: HTMLTextAreaElement) => void]>([
    ['a letter was typed', (input) => type(input, 'S')],
    ['the caret was moved', (input) => input.setSelectionRange(input.value.length, input.value.length)],
  ])('once %s "/" is a letter of the name: the list stays shut and the name stays open', (_, touch) => {
    const { id, input } = laid()
    touch(input)
    expect(strike(input, SLASH)).toBe(true)
    expect(ui().dialog).toBeNull()
    expect(ui().editing).toEqual({ type: 'node', id })
  })

  it('in the name of a shape that stood before, "/" is a letter though nothing was typed', () => {
    const older = store().addNode({ layerId: layer, label: 'Orders' })
    store().addNode({ layerId: layer, label: 'Billing' })
    const input = edit({ type: 'node', id: older })
    expect(strike(input, SLASH)).toBe(true)
    expect(ui().dialog).toBeNull()
    expect(ui().editing).toEqual({ type: 'node', id: older })
  })

  it('while single-key shortcuts are off "/" is a letter of the untouched name too: it would open no list', () => {
    setSingleKeysEnabled(false)
    const { id, input } = laid()
    expect(strike(input, SLASH)).toBe(true)
    expect(ui().dialog).toBeNull()
    expect(ui().editing).toEqual({ type: 'node', id })
  })

  it('while an input method is composing, the key is the method’s: the name stays open and no list opens', () => {
    const { id, input } = laid()
    strike(input, { ...SLASH, isComposing: true })
    expect(ui().dialog).toBeNull()
    expect(ui().editing).toEqual({ type: 'node', id })
  })

  it('a text shape that was only just dropped stays on the drawing when "/" opens the list, as it does with Mod+K', () => {
    const id = store().addNode({ layerId: layer, kind: 'text' })
    const input = edit({ type: 'node', id })
    expect(strike(input, SLASH)).toBe(false)
    expect(ui().dialog).toBe('palette')
    expect(ui().editing).toBeNull()
    expect(store().doc.nodes[id]?.label).toBe(KINDS.text.label)
  })
})

describe('the words of a shape’s name while they are typed', () => {
  it('are said for the stage from the field’s opening and at every letter, and no longer once the field has closed; a connector’s text is not said', () => {
    const orders = store().addNode({ layerId: layer, label: 'Orders' })
    const input = edit({ type: 'node', id: orders })
    expect(useNameTyped.getState()).toEqual({ id: orders, words: 'Orders' })
    type(input, 'Orders service')
    expect(useNameTyped.getState()).toEqual({ id: orders, words: 'Orders service' })
    press(input, 'Enter')
    // The field leaves the page: its session ends.
    teardown.pop()!()
    expect(useNameTyped.getState()).toEqual(NOTHING_TYPED)

    const billing = store().addNode({ layerId: layer, label: 'Billing' })
    type(edit({ type: 'edge', id: store().addEdge({ source: orders, target: billing, label: 'pays' })! }), 'pays twice')
    expect(useNameTyped.getState()).toEqual(NOTHING_TYPED)
  })
})

describe('a word that is wider than the room of a name, while it is typed', () => {
  /** How the field may break inside a word, as the session says it to the sheet. */
  const breaks = (input: HTMLTextAreaElement) => input.parentElement!.style.getPropertyValue('--so-break')

  it('is kept whole in the field where the stage keeps it whole, and cut where the stage cuts it: a word of more than 60 letters, a text in a writing without spaces', () => {
    const input = edit({ type: 'node', id: store().addNode({ layerId: layer, kind: 'person', label: 'Orchestration' }) })
    expect(breaks(input)).toBe('normal')
    const letter = String.fromCodePoint(0x61)
    type(input, letter.repeat(WHOLE_WORD_LETTERS))
    expect(breaks(input)).toBe('normal')
    type(input, letter.repeat(WHOLE_WORD_LETTERS + 1))
    expect(breaks(input)).toBe('anywhere')
    type(input, 'Orchestration service')
    expect(breaks(input)).toBe('normal')
    // One answer for a text: a letter of Japanese cuts the long word beside it too, as on the stage.
    type(input, `Orchestration ${String.fromCodePoint(0x8a2d, 0x8a08)}`)
    expect(breaks(input)).toBe('anywhere')
  })
})
