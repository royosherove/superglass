// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { runCommand } from '../../commands/registry'
import { doc, resetApp, select } from '../../commands/defs/testkit'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { flattenToRoot } from '../../model/diagrams'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import { offersBox } from './box'
import { SUGGEST_OPEN } from './commands'
import { Offers } from './Offers'
import { useOffers } from './store'
import { offerSays } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
/** Whether this tab is a tutorial's practice session is the browser's memory: here it is what a test says. */
const practice = vi.hoisted(() => ({ on: false }))
vi.mock('../../persistence/practice', () => ({ inPractice: () => practice.on }))

/*
 * The offers beside a shape in hand, in a DOM without layout: who is offered what, that they are the page's and
 * take no keyboard, and what a press does. Where they stand is ./place.test.ts and the running app.
 */

let host: HTMLElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The kit keeps a row that the keyboard lit in view; this DOM has no such thing.
  Element.prototype.scrollIntoView ??= () => {}
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

beforeEach(() => {
  const drawing = createDocument()
  const layerId = drawing.layers[0].id
  drawing.settings.snapToGrid = false
  drawing.nodes.agent = createNode({ id: 'agent', concept: 'agent', label: 'Ali', layerId, x: 0, z: 0 })
  drawing.nodes.old = createNode({ id: 'old', concept: 'agent', label: 'Old', layerId, x: 900, z: 0 })
  drawing.nodes.queue = createNode({ id: 'queue', concept: 'queue', layerId, x: 0, z: 900 })
  resetApp(drawing)
  practice.on = false
  useTutorial.setState({ phase: 'none' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false })
  // "Ali" and the queue were put by a person in this session; "Old" came with the drawing.
  useOffers.setState({ put: new Set(['agent', 'queue']), menu: null, said: null })
  host = document.createElement('div')
  host.className = 'app__overlay'
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Offers />))
})
afterEach(() => {
  act(drawnAsFile)
  act(() => root.unmount())
  host.remove()
})

const inHand = (...ids: string[]): void => act(() => select(ids))
const buttons = (): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>('.offers button')]
const said = (): string[] => buttons().map((button) => button.dataset.offer ?? '')
const press = (id: string): void => act(() => buttons().find((button) => button.dataset.offer === id)!.click())
const shapes = (): string[] => Object.values(doc().nodes).map((node) => node.label)

describe('the offers beside a shape in hand', () => {
  it('are five and "More…" for an agent a person put in this session', () => {
    inHand('agent')
    expect(buttons().slice(0, 5).map((button) => button.textContent)).toEqual(['+Memory', '+Sandbox', '+Trigger', '+Model', '+Tools'])
    expect(buttons()[5].firstElementChild?.textContent).toBe('More…')
    // The last one shows the key of the command that opens the same menu.
    expect(buttons()[5].querySelector('kbd')).not.toBeNull()
    expect(said()).toEqual(['memory', 'sandbox', 'trigger', 'model', 'tools', 'more'])
  })

  it('keep the room of the key\'s cap while the shape\'s name is typed, so that they are as wide with the name open as closed', () => {
    inHand('agent')
    const cap = (): Element | null => buttons()[5].querySelector('.offers__key')
    expect(cap()?.hasAttribute('data-kept')).toBe(false)

    act(() => useUI.getState().setEditing({ type: 'node', id: 'agent' }))
    expect(cap()?.querySelector('kbd')).not.toBeNull()
    expect(cap()?.hasAttribute('data-kept')).toBe(true)
  })

  it('give the item a press made a room of its own for as long as the app\'s message about it stands: the message keeps clear of it', () => {
    inHand('agent')
    const room = (): Element | null => host.querySelector('.offers--made')
    expect(room()).toBeNull()

    act(() => buttons()[0].click())
    // It is one of the offers by its class, which is the word the messages keep clear of, and is never shown.
    expect(room()?.classList.contains('offers')).toBe(true)
    expect(room()?.hasAttribute('data-shown')).toBe(false)

    act(() => useUI.getState().toasts.forEach((toast) => useUI.getState().dismissToast(toast.id)))
    expect(room()).toBeNull()
  })

  it('give no room to an item that Undo took away, though the message about it still stands', () => {
    inHand('agent')
    act(() => buttons()[0].click())
    act(() => useDoc.getState().undo())
    expect(useUI.getState().toasts.length).toBeGreaterThan(0)
    expect(host.querySelector('.offers--made')).toBeNull()
  })

  it('come for no shape that came with the drawing, for none the table has no row for, and for no two shapes', () => {
    inHand('old')
    expect(buttons()).toEqual([])
    inHand('queue')
    expect(buttons()).toEqual([])
    inHand('agent', 'queue')
    expect(buttons()).toEqual([])
  })

  it.each([
    ['Basic', { appMode: 'basic' }],
    ['another view than Build', { factoryView: 'simulate' }],
    ['a shape is armed', { tool: 'place' }],
    ['something is dragged', { gesture: 'move' }],
    ['a dialog or the list of commands is open', { dialog: 'palette' }],
    ['somebody presents', { presenting: true }],
    ['a picture is made', { exporting: true }],
    ['the interface is hidden', { showUI: false }],
  ] as const)('stand only while nothing else has the stage: none while %s', (_what, state) => {
    inHand('agent')
    expect(buttons()).not.toEqual([])
    act(() => useUI.setState(state as Partial<ReturnType<typeof useUI.getState>>))
    expect(buttons()).toEqual([])
  })

  it('come in Build for a shape that a person put in Basic, where nothing is drawn beside it', async () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    const stage = createNode({ id: 'stage', concept: 'open-factory-stage', layerId: doc().layers[0].id, x: 400, z: 400 })
    act(() => {
      useDoc.getState().apply((draft) => {
        draft.nodes.stage = stage
      })
      select(['stage'])
    })
    // A shape is noted one task after it was written, once it is the one shape selected.
    await act(() => new Promise<void>((done) => setTimeout(done, 0)))
    expect(host.childElementCount).toBe(0)

    act(() => useUI.setState({ appMode: 'factory' }))
    expect(said()).toEqual(['stage-worker', 'gate', 'more'])
  })

  it('come for a shape of this session from the moment it is turned into an agent', () => {
    inHand('queue')
    expect(buttons()).toEqual([])
    act(() =>
      useDoc.getState().apply((draft) => {
        draft.nodes.queue.concept = 'agent'
      }),
    )
    expect(said()).toEqual(['memory', 'sandbox', 'trigger', 'model', 'tools', 'more'])
  })

  it('come at no task of a tutorial, and again for a person who builds on in that tab after it', () => {
    practice.on = true
    act(() => useTutorial.setState({ phase: 'task' }))
    inHand('agent')
    expect(buttons()).toEqual([])

    act(() => useTutorial.setState({ phase: 'none' }))
    expect(buttons()).not.toEqual([])
  })

  it('are the page\'s, never a bar of the stage, and out of Tab\'s walk', () => {
    inHand('agent')
    const offers = host.querySelector('.offers')!
    expect(offers.getAttribute('role')).toBeNull()
    expect(offers.closest('[data-stage-bar], [role="toolbar"]')).toBeNull()
    expect(buttons().map((button) => button.tabIndex)).toEqual([-1, -1, -1, -1, -1, -1])
    // Without a stage they have no place and are not seen: nothing that asks for their box finds one.
    expect(offersBox()).toBeNull()
  })

  it('change nothing of the drawing until one is chosen: the document, the steps of Undo and the mark of unsaved changes', () => {
    const before = { content: JSON.stringify(flattenToRoot(doc())), steps: useDoc.getState().past.length, dirty: useDoc.getState().dirty }
    inHand('agent')
    expect(buttons()).toHaveLength(6)

    expect(JSON.stringify(flattenToRoot(doc()))).toBe(before.content)
    expect(useDoc.getState().past.length).toBe(before.steps)
    expect(useDoc.getState().dirty).toBe(before.dirty)
  })

  it('leave the keyboard where it is: the press that would move it is stopped', () => {
    inHand('agent')
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    buttons()[0].dispatchEvent(down)
    expect(down.defaultPrevented).toBe(true)
  })

  it('make the item at one press, keep the shape in hand, and no longer offer what it has', () => {
    inHand('agent')
    press('memory')

    expect(shapes()).toContain('Long-term memory')
    expect(useUI.getState().selection.nodeIds).toEqual(['agent'])
    expect(said()).toEqual(['sandbox', 'trigger', 'model', 'tools', 'more'])

    act(() => useDoc.getState().undo())
    expect(said()).toEqual(['memory', 'sandbox', 'trigger', 'model', 'tools', 'more'])
  })

  it('keep the gap of a taken offer while the pointer is on them, so that a second press at that point takes nothing', () => {
    inHand('agent')
    const offers = host.querySelector('.offers')!
    act(() => offers.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    press('memory')

    expect([...offers.children].map((slot) => slot.className)).toEqual(['offers__gap', 'offers__one', 'offers__one', 'offers__one', 'offers__one', 'offers__one'])

    // At the next key the gaps close, wherever the pointer rests.
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })))
    expect(said()).toEqual(['sandbox', 'trigger', 'model', 'tools', 'more'])
  })

  it('offer no memory to a shape that calls one, and no trigger to one that work is handed to', () => {
    act(() =>
      useDoc.getState().apply((draft) => {
        const memory = createNode({ concept: 'short-term-memory', layerId: draft.layers[0].id, x: 0, z: 2000 })
        const schedule = createNode({ concept: 'schedule', layerId: draft.layers[0].id, x: -2000, z: 0 })
        draft.nodes[memory.id] = memory
        draft.nodes[schedule.id] = schedule
        for (const edge of [createEdge({ source: 'agent', target: memory.id }), createEdge({ source: schedule.id, target: 'agent' })]) draft.edges[edge.id] = edge
      }),
    )
    inHand('agent')
    expect(said()).toEqual(['sandbox', 'model', 'tools', 'more'])
  })

  it('say the shape by the name that the stage draws, and follow a phase and a step that give it another', () => {
    inHand('agent')
    const sandbox = (): string | null | undefined => buttons().find((button) => button.dataset.offer === 'sandbox')?.getAttribute('aria-label')
    expect(sandbox()).toContain('“Ali”')
    act(() => showLaterNames({ agent: 'Night agent' }))
    expect(sandbox()).toContain('“Night agent”')
    act(() => wearNames({ agent: 'Agent at noon' }))
    expect(sandbox()).toContain('“Agent at noon”')
  })

  it('open a list at "Trigger" and the menu of every row at "More…", and make nothing at Enter afterwards', () => {
    inHand('agent')
    const before = shapes()
    press('trigger')
    expect(useOffers.getState().menu).toMatchObject({ nodeId: 'agent', listOf: 'trigger', byKey: false })
    expect([...document.querySelectorAll('[role="menuitem"]')].map((row) => row.textContent)).toEqual(expect.arrayContaining(['Chat message', 'Schedule', 'Webhook']))
    expect(document.querySelectorAll('[role="menuitem"]')).toHaveLength(15)

    act(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(shapes()).toEqual(before)

    act(() => useOffers.setState({ menu: null }))
    press('more')
    expect(useOffers.getState().menu).toMatchObject({ nodeId: 'agent', listOf: null, byKey: false })
    expect(document.querySelectorAll('[role="menuitem"]')).toHaveLength(14)
  })
})

describe('the menu of every row', () => {
  const open = (byKey: boolean): void => act(() => useOffers.setState({ menu: { nodeId: 'agent', at: { x: 10, y: 10 }, byKey, listOf: null } }))
  const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]

  it('greys a row the shape has already and says which shape counts, and how', () => {
    act(() =>
      useDoc.getState().apply((draft) => {
        const layerId = draft.layers[0].id
        const joined = createNode({ concept: 'long-term-memory', label: 'Team memory', layerId, x: 0, z: 3000 })
        const beside = createNode({ concept: 'mcp-server', layerId, x: 160, z: 0 })
        const round = createNode({ concept: 'sandbox', layerId, x: 0, z: 0 })
        for (const node of [joined, beside, round]) draft.nodes[node.id] = node
        const edge = createEdge({ source: 'agent', target: joined.id })
        draft.edges[edge.id] = edge
      }),
    )
    inHand('agent')
    open(false)
    const greyed = rows().filter((row) => row.getAttribute('aria-disabled') === 'true')

    expect(greyed.map((row) => row.textContent)).toEqual(['Memory“Team memory” is connected already', 'SandboxIt stands in “Sandbox” already', 'Tools“MCP server” stands beside it, not connected'])
  })

  it('greys the person of an inbox that hands its work on already and says to which shape; nothing is offered beside that inbox', () => {
    act(() => {
      useDoc.getState().apply((draft) => {
        draft.nodes.inbox = createNode({ id: 'inbox', concept: 'inbox', layerId: draft.layers[0].id, x: 0, z: 1800 })
        const edge = createEdge({ source: 'inbox', target: 'old' })
        draft.edges[edge.id] = edge
      })
      useOffers.setState({ put: new Set(['inbox']) })
    })
    inHand('inbox')
    expect(said()).toEqual([])

    act(() => useOffers.setState({ menu: { nodeId: 'inbox', at: { x: 10, y: 10 }, byKey: false, listOf: null } }))
    expect(rows().map((row) => [row.textContent, row.getAttribute('aria-disabled')])).toEqual([['PersonIt hands work to “Old” already', 'true']])
  })

  it('has Identity among the rows of an agent, with what the new shape is to the agent beside the word, then a guardrail and an evaluator', () => {
    open(true)
    expect(rows().slice(-3).map((row) => row.textContent)).toEqual([expect.stringMatching(/Identity.*who it acts as/), 'Guardrailchecks what comes in', 'Evaluatorjudges what it made'])
  })

  it('opened by a key has its first usable row lit, and Enter takes it', () => {
    inHand('agent')
    open(true)
    act(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))

    expect(shapes()).toContain('Long-term memory')
    expect(useOffers.getState().menu).toBeNull()
  })

  it('opens in Basic by its command, where no offer is drawn: a press on a row adds the shape, connected', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    inHand('agent')
    expect(host.childElementCount).toBe(0)
    act(() => void runCommand(SUGGEST_OPEN))
    expect(host.querySelector('.offers[data-shown]')).toBeNull()

    act(() => rows().find((row) => row.textContent?.startsWith('Memory'))!.click())
    const made = Object.values(doc().nodes).find((node) => node.label === 'Long-term memory')!
    expect(Object.values(doc().edges).map((edge) => [edge.source.nodeId, edge.target.nodeId])).toEqual([['agent', made.id]])
    expect(useUI.getState().selection.nodeIds).toEqual(['agent'])
  })

  it('opened by the pointer has no row lit, as every menu at a point: Enter takes nothing', () => {
    inHand('agent')
    const before = shapes()
    open(false)
    act(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))

    expect(shapes()).toEqual(before)
  })
})

describe('the offers beside a new trigger and a new guardrail', () => {
  const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
  /** A shape that a person put in this session, far from every other. */
  const put = (id: string, concept: string, label: string): void =>
    act(() => {
      useDoc.getState().apply((draft) => {
        draft.nodes[id] = createNode({ id, concept, label, layerId: draft.layers[0].id, x: 0, z: 1800 })
      })
      useOffers.setState({ put: new Set([id]) })
    })

  it('are an agent and a guardrail beside a new trigger; after a press on one the other is gone, and the menu greys both and says why', () => {
    put('nightly', 'schedule', 'Nightly')
    inHand('nightly')
    expect(buttons().slice(0, 2).map((button) => button.textContent)).toEqual(['+Agent', '+Guardrail'])
    expect(said()).toEqual(['trigger-agent', 'trigger-guardrail', 'more'])

    press('trigger-agent')
    expect(said()).toEqual([])
    expect(shapes()).toContain('Agent')

    act(() => useOffers.setState({ menu: { nodeId: 'nightly', at: { x: 10, y: 10 }, byKey: false, listOf: null } }))
    expect(rows().map((row) => [row.textContent, row.getAttribute('aria-disabled')])).toEqual([
      ['Agent“Agent” is connected already', 'true'],
      ['GuardrailIt hands work to “Agent” already', 'true'],
    ])
  })

  it('is the one offer "Trigger" beside a new guardrail, which opens the list of fifteen', () => {
    put('guard', 'guardrail', 'Guard')
    inHand('guard')
    expect(buttons()[0].textContent).toBe('+Trigger')
    expect(said()).toEqual(['guardrail-trigger', 'more'])

    press('guardrail-trigger')
    expect(useOffers.getState().menu).toMatchObject({ nodeId: 'guard', listOf: 'guardrail-trigger', byKey: false })
    expect(rows()).toHaveLength(15)
    expect(rows().every((row) => row.getAttribute('aria-disabled') !== 'true')).toBe(true)
  })
})

describe('what an offer says under a resting pointer', () => {
  const host = createNode({ concept: 'model', label: 'Mo', layerId: 'layer' })

  it('says of an item in front that calls the shape what it does, so that a row whose word ends "in front" says it once', () => {
    expect(offerSays('Gateway in front', 'llm-gateway', 'in', 'call', host)).toBe('Gateway in front: add “LLM gateway”, which calls “Mo”')
  })

  it('still says in front of an item that hands its work into the shape, connected of what the shape leads to and round of a zone', () => {
    expect(offerSays('Automation', 'open-factory-automation', 'in', 'flow', host)).toBe('Automation: add “Automation” in front of “Mo”')
    expect(offerSays('Memory', 'long-term-memory', 'out', 'call', host)).toBe('Memory: add “Long-term memory”, connected to “Mo”')
    expect(offerSays('Sandbox', 'sandbox', 'round', null, host)).toBe('Sandbox: draw a “Sandbox” round “Mo”')
  })
})
