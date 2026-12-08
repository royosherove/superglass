// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toasts } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable, splitDefs } from '../../commands/meta'
import { getCommand, isEnabled, registerCommands, runCommand } from '../../commands/registry'
import { diagramCommands } from '../../commands/defs/diagrams'
import { withReasons } from '../../commands/defs/reasons'
import { OUT_OF_DIAGRAM } from '../../commands/presentIds'
import { createEdge, createNode } from '../../model/defaults'
import { useDiagramTransition } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { atRest, places } from '../visited/testkit'
import { GO_OUTSIDE, outsideCommands } from './outsideCommand'
import { goIn, insidePage, selected, way } from './outsideTestkit'
import { closeRimMenu } from './rimMenu'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * The command that leaves a diagram inside a shape, on the drawing ./outsideTestkit.ts tells: through Store
 * the one way is `bc`, "from Route". A second shape outside, Queue (q), is joined to Store where a case needs two.
 */

const command = () => getCommand(GO_OUTSIDE)!
const why = () => commandUnavailable(GO_OUTSIDE)
const menu = () => [...document.querySelectorAll('[role="menu"]')].pop()
const rows = () => [...(menu()?.querySelectorAll('[role="menuitem"]') ?? [])] as HTMLElement[]
/** The rows of the list that is open: for each its name, then the quieter fact beside it. */
const list = () => rows().map((row) => (row.textContent ?? '').replace(/\s+/g, ' ').trim())
const heading = () => menu()?.getAttribute('aria-label')

/** Store also hands on to Queue: a second shape outside. */
function addQueue(): void {
  useDoc.getState().apply((draft) => {
    draft.nodes.q = createNode({ id: 'q', layerId: 'base', x: 720, z: 0, label: 'Queue' })
    draft.edges.cq = createEdge({ id: 'cq', source: 'c', target: 'q' })
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom scrolls nothing: the kit brings the row the keyboard is on into view.
  Element.prototype.scrollIntoView ??= () => {}
  insidePage()
  registerCommands(splitDefs([...withReasons(diagramCommands()), ...outsideCommands()]))
})

afterEach(() => {
  act(() => closeRimMenu())
})

describe('“Go to a shape outside this diagram”', () => {
  it('is a command of View on Alt+Mod+Enter (beside the chords that go in and up), and says of itself what it does in the row’s room, the way back by its command’s own name', () => {
    expect(command()).toMatchObject({ title: 'Go to a shape outside this diagram', group: 'View' })
    expect([command().keys, getCommand('diagram.open')!.keys, getCommand('diagram.close')!.keys]).toEqual([['Alt+Mod+Enter'], ['Mod+Enter'], ['Shift+Mod+Enter']])
    expect(commandHint(GO_OUTSIDE)).toBe(`Leaves for a shape named at the edge. ${getCommand('visited.back')!.title} returns`)
  })

  it('is greyed, with its reason, at the top diagram (what “Back to the diagram above” says there) and inside a diagram no connector leads out of', async () => {
    expect([isEnabled(command()), why()]).toEqual([false, commandUnavailable(OUT_OF_DIAGRAM)])
    expect(why()).toBe('No diagram inside a shape is open')
    await goIn('c')
    expect([isEnabled(command()), why()]).toEqual([true, undefined])
    useDoc.getState().apply((draft) => {
      delete draft.trail![0].edges.bc
    })
    expect([isEnabled(command()), why()]).toEqual([false, 'No connector leads out of this diagram'])
  })

  it('Basic: it goes as it does in AI factory; where connectors leave and the diagram holds no shape to tie one to: greyed, and the reason says that, never that none leads out', async () => {
    useUI.setState({ appMode: 'basic' })
    try {
      await goIn('c')
      expect([isEnabled(command()), why()]).toEqual([true, undefined])
      useDoc.getState().apply((draft) => {
        draft.edges = {}
        draft.nodes = {}
      })
      expect([isEnabled(command()), why()]).toEqual([false, 'No connector out of this diagram is tied to a shape in it'])
    } finally {
      useUI.setState({ appMode: 'factory' })
    }
  })

  it('pressed while a diagram is still arriving: it is not greyed, waits for the stage and goes then', async () => {
    await goIn('c')
    useDiagramTransition.setState({ steady: false })
    expect(isEnabled(command())).toBe(true)
    await act(() => runCommand(GO_OUTSIDE))
    expect(way()).toEqual(['c'])
    await act(async () => useDiagramTransition.setState({ steady: true }))
    await atRest()
    expect([way(), selected()]).toEqual([[], ['b']])
  })

  it('one shape outside: it goes at once, and “Go back” returns to the shape the app chose', async () => {
    await goIn('c')
    await act(() => runCommand(GO_OUTSIDE))
    await atRest()
    expect([way(), selected(), places()]).toEqual([[], ['b'], { list: ['c/x', 'b'], at: 1 }])
    expect(list()).toEqual([])
  })

  it('several shapes outside: a list of them, each once, in the rim’s order, with the first words of its plate; a row goes', async () => {
    addQueue()
    await goIn('c')
    await act(() => runCommand(GO_OUTSIDE))
    expect(heading()).toBe('Go to a shape outside · 2')
    expect(menu()?.querySelector('.k-menu__heading')?.textContent).toBe('Go to a shape outside · 2')
    expect(list()).toEqual(['Routefrom', 'Queueto'])
    expect(way()).toEqual(['c'])
    await act(async () => {
      rows()[1].click()
      await atRest()
    })
    expect([way(), selected()]).toEqual([[], ['q']])
  })

  it('several shapes outside: the list stands on its first row, so Enter goes there with no other key', async () => {
    addQueue()
    await goIn('c')
    await act(() => runCommand(GO_OUTSIDE))
    expect(rows().map((row) => row.hasAttribute('data-active'))).toEqual([true, false])
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))
      await atRest()
    })
    expect([way(), selected()]).toEqual([[], ['b']])
  })

  it('with ONE shape of the inside selected that a way says or the app chooses: the ways of that shape, and “Go back” returns to it', async () => {
    addQueue()
    await goIn('c')
    // Work ends at Evaluator (y): the way out to Queue is the app's choice there. Guardrail (x) is where work goes in, from Route.
    useUI.getState().select({ nodeIds: ['y'], edgeIds: [] })
    await act(() => runCommand(GO_OUTSIDE))
    await atRest()
    expect([way(), selected(), places().list]).toEqual([[], ['q'], ['c/y', 'q']])
  })

  it('a selected shape that no way says or chooses: every way', async () => {
    addQueue()
    useDoc.getState().apply((draft) => {
      draft.diagrams!.g.nodes.z = createNode({ id: 'z', layerId: draft.diagrams!.g.groundLayerId, x: 0, z: 200, label: 'Scratch' })
    })
    await goIn('c')
    useUI.getState().select({ nodeIds: ['z'], edgeIds: [] })
    await act(() => runCommand(GO_OUTSIDE))
    expect(list()).toHaveLength(2)
  })

  it.each([
    ['one way', false],
    ['several ways', true],
  ])('while presenting it does nothing, opens no list and says nothing: %s', async (_, several) => {
    if (several) addQueue()
    await goIn('c')
    useUI.setState({ presenting: true })
    await act(() => runCommand(GO_OUTSIDE))
    await atRest()
    expect([way(), list(), toasts()]).toEqual([['c'], [], []])
  })
})
