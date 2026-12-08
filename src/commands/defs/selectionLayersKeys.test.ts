// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode, LAYER_COLORS } from '../../model/defaults'
import * as persistence from '../../persistence'
import * as recentList from '../../persistence/recentList'
import { cancelActiveGesture } from '../../scene/interaction'
import { useDoc } from '../../store/docStore'
import * as agentActions from '../../ui/agent/actions'
import { agentIsWorking } from '../../ui/agent/actions'
import { shownAlone } from '../../ui/layers/tickedOps'
import { setTick, tickNone } from '../../ui/layers/ticks'
import { copySelection, duplicateSelection, pasteText } from '../clipboard'
import { distributePositions } from '../arrange'
import { isHoldingSelection } from '../hold'
import { paletteRows } from '../palette/model'
import { isArmed } from '../place'
import { allCommands, getCommand, installHotkeys, isEnabled, runCommand, setSingleKeysEnabled, singleKeysEnabled } from '../registry'
import { registerAllCommands } from './index'
import { doc, edge, node, press, resetApp, sampleDocument, select, toasts, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
// The rows of File, Recent diagrams, which the commands `file.recent.<n>` read from the one place that makes them.
vi.mock('../../persistence/recentList', async (original) => ({ ...(await original<typeof import('../../persistence/recentList')>()), recentRows: vi.fn(() => []), openRecentRow: vi.fn(async () => {}) }))
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
vi.mock('../../ui/agent/actions', () => ({
  toggleAgentChat: vi.fn(),
  stopAgent: vi.fn(),
  newAgentChat: vi.fn(),
  agentIsWorking: vi.fn(() => false),
}))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  vi.mocked(cancelActiveGesture).mockReset().mockReturnValue(false)
  resetApp()
  // Leave no hold behind from the test before.
  if (isHoldingSelection()) press('Escape')
  ui().showOnly(null)
  useUIToastsCleared()
})

function useUIToastsCleared(): void {
  for (const toast of ui().toasts) ui().dismissToast(toast.id)
}

const enabled = (id: string) => isEnabled(getCommand(id)!)
const checked = (id: string) => getCommand(id)!.checked?.() ?? false

/** The sample document with two shapes on its top layer as well, so that all three layers have something to stop at. */
function threeStoreys() {
  const document = sampleDocument()
  for (const extra of [createNode({ id: 't1', layerId: 'top', x: 0, z: 0, label: 'Up one' }), createNode({ id: 't2', layerId: 'top', x: 240, z: 0, label: 'Up two' })]) {
    document.nodes[extra.id] = extra
  }
  return document
}

describe('Tab on three layers (keyboard-1)', () => {
  beforeEach(() => resetApp(threeStoreys()))

  it('visits every shape once before it comes round again, in both directions', () => {
    const count = Object.keys(doc().nodes).length
    expect(count).toBe(6)
    for (const key of ['Tab', 'Shift+Tab']) {
      ui().clearSelection()
      const seen: string[] = []
      for (let i = 0; i < count; i++) {
        press(key)
        seen.push(ui().selection.nodeIds[0])
      }
      expect(new Set(seen).size, key).toBe(count)
      press(key)
      expect(ui().selection.nodeIds[0], key).toBe(seen[0])
    }
  })

  it('starts on the active layer whichever way it is asked to walk, in Basic', () => {
    ui().setAppMode('basic')
    ui().setActiveLayer('top')
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['t1'])
    ui().clearSelection()
    ui().setActiveLayer('top')
    press('Shift+Tab')
    expect(ui().selection.nodeIds).toEqual(['t2'])
  })
})

describe('show only (section 4.17)', () => {
  it('shows only the selected shapes, says so, and shows everything again when asked twice', () => {
    expect(enabled('view.showOnlySelection')).toBe(false)
    expect(enabled('view.showAll')).toBe(false)
    select(['a', 'b'])
    press('Alt+Q')
    expect(ui().shownNodeIds).toEqual(['a', 'b'])
    expect(checked('view.showOnlySelection')).toBe(true)
    expect(toasts().at(-1)).toMatch(/^Showing only 2 of 4 shapes\. /)
    // Nothing new is selected: the same keys bring everything back.
    press('Alt+Q')
    expect(ui().shownNodeIds).toBeNull()
    expect(toasts().at(-1)).toMatch(/^Showing everything again: all 4 shapes\.$/)
  })

  it('narrows further for a smaller selection, and Show everything has keys of its own', () => {
    select(['a', 'b', 'c'])
    press('Alt+Q')
    select(['b'])
    press('Alt+Q')
    expect(ui().shownNodeIds).toEqual(['b'])
    press('Alt+Shift+Q')
    expect(ui().shownNodeIds).toBeNull()
  })

  it('keeps both ends of a selected connector', () => {
    select([], ['ab'])
    runCommand('view.showOnlySelection')
    expect([...(ui().shownNodeIds ?? [])].sort()).toEqual(['a', 'b'])
  })

  it('is cleared by Esc once the selection is out of the way, before a diagram would collapse', () => {
    select(['a'])
    press('Alt+Q')
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
    expect(ui().shownNodeIds).toEqual(['a'])
    press('Escape')
    expect(ui().shownNodeIds).toBeNull()
  })

  it('puts what is out of sight out of reach of Select all, Tab, the arrows and Select layer', () => {
    ui().showOnly(['a', 'b'])
    press('Mod+A')
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    ui().clearSelection()
    const seen = new Set<string>()
    for (let i = 0; i < 6; i++) {
      press('Tab')
      seen.add(ui().selection.nodeIds[0])
    }
    expect([...seen].sort()).toEqual(['a', 'b'])
    select(['b'])
    press('Alt+ArrowRight')
    expect(ui().selection.nodeIds).toEqual(['b'])
    runCommand('select.layer')
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    select(['a'])
    runCommand('select.sameKind')
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('takes in shapes made while it is on, so they do not vanish as they appear', () => {
    select(['a'])
    press('Alt+Q')
    press('Mod+D')
    const copy = ui().selection.nodeIds[0]
    expect(copy).not.toBe('a')
    expect(ui().shownNodeIds).toContain(copy)
    select(['a'])
    press('Mod+ArrowDown')
    expect(ui().shownNodeIds).toContain(ui().selection.nodeIds[0])
  })
})

describe('adding to the selection from the keyboard (keyboard-6)', () => {
  it('keeps what is selected while the walk goes on, and takes in the shape it arrives at', () => {
    select(['a'])
    press('K')
    expect(checked('select.add')).toBe(true)
    expect(toasts().at(-1)).toMatch(/^Keeping this shape selected\./)
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    // Walking on swaps the shape at the end of the walk; what was kept stays.
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['a', 'c'])
    press('Alt+ArrowLeft')
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
  })

  it('connects two shapes that are not next to each other, with no mouse', () => {
    select(['a'])
    press('K')
    press('Tab')
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['a', 'c'])
    press('Shift+C')
    const added = Object.values(doc().edges).filter((e) => !['ab', 'bc'].includes(e.id))
    expect(added.map((e) => [e.source.nodeId, e.target.nodeId])).toEqual([['a', 'c']])
  })

  it('keeps one more shape each time it is pressed, so any set can be put together and aligned', () => {
    select(['a'])
    press('K')
    press('Tab')
    press('Tab')
    press('K')
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['a', 'c', 'm'])
    // The set answers to the arrange commands like one picked with Shift-click: here, Align top.
    useDoc.getState().updateNode('c', { position: { x: 480, z: 90 } })
    press('Shift+Mod+ArrowUp')
    expect(node('c').position.z).toBeLessThan(90)
    expect(ui().selection.nodeIds).toEqual(['a', 'c', 'm'])
    expect(checked('select.add')).toBe(true)
  })

  it('stops with Esc, which keeps the selection, and by itself when the selection changes some other way', () => {
    select(['a'])
    press('K')
    press('Tab')
    press('Escape')
    expect(checked('select.add')).toBe(false)
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    expect(toasts().at(-1)).toBe('Stopped adding to the selection.')
    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['c'])

    press('K')
    expect(checked('select.add')).toBe(true)
    select(['m'])
    expect(checked('select.add')).toBe(false)
    press('Tab')
    expect(ui().selection.nodeIds).toHaveLength(1)
  })

  it('says what to do first when nothing is selected', () => {
    press('K')
    expect(checked('select.add')).toBe(false)
    expect(toasts().at(-1)).toMatch(/^Select a shape first/)
  })
})

describe('connector ends (section 4.14)', () => {
  const pin = () =>
    useDoc.getState().updateEdge('ab', { source: { side: 'e', offset: 0.5 }, target: { side: 'n', offset: -0.25 } })

  it('attaches both ends automatically again, dropping the position along the side with the side', () => {
    select([], ['ab'])
    expect(enabled('edge.endsAuto')).toBe(false)
    pin()
    expect(edge('ab').source).toEqual({ nodeId: 'a', side: 'e', offset: 0.5 })
    expect(enabled('edge.endsAuto')).toBe(true)
    const steps = useDoc.getState().past.length
    runCommand('edge.endsAuto')
    expect(edge('ab').source).toEqual({ nodeId: 'a', side: 'auto' })
    expect(edge('ab').target).toEqual({ nodeId: 'b', side: 'auto' })
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(getCommand('edge.endsAuto')).toMatchObject({ title: 'Attach ends automatically', group: 'Style' })
  })

  it('swaps the ends with their sides and positions when a connector is reversed', () => {
    pin()
    select([], ['ab'])
    press('Shift+X')
    expect(edge('ab').source).toEqual({ nodeId: 'b', side: 'n', offset: -0.25 })
    expect(edge('ab').target).toEqual({ nodeId: 'a', side: 'e', offset: 0.5 })
  })

  it('keeps the positions through duplicate, and through copy and paste', () => {
    pin()
    select(['a', 'b'])
    expect(duplicateSelection()).toBe(true)
    const twin = edge(ui().selection.edgeIds[0])
    expect([twin.source.side, twin.source.offset, twin.target.side, twin.target.offset]).toEqual(['e', 0.5, 'n', -0.25])

    select(['a', 'b'])
    const text = copySelection()!
    expect(pasteText(text)).toBe(true)
    const pasted = edge(ui().selection.edgeIds[0])
    expect([pasted.source.side, pasted.source.offset, pasted.target.side, pasted.target.offset]).toEqual(['e', 0.5, 'n', -0.25])
  })

  it('leaves the connectors of a shape as they were when a connected shape is added to it', () => {
    pin()
    select(['b'])
    press('Mod+ArrowRight')
    expect(edge('ab').source).toEqual({ nodeId: 'a', side: 'e', offset: 0.5 })
    expect(edge('ab').target).toEqual({ nodeId: 'b', side: 'n', offset: -0.25 })
  })
})

describe('the agent chat (section 4.16)', () => {
  it('opens with J, and with Mod+J also from inside a field, where J stays a letter', async () => {
    const actions = await import('../../ui/agent/actions')
    press('J')
    expect(actions.toggleAgentChat).toHaveBeenCalledTimes(1)
    const field = document.createElement('textarea')
    document.body.appendChild(field)
    field.focus()
    const typed = press('J', field)
    expect(typed.defaultPrevented).toBe(false)
    expect(actions.toggleAgentChat).toHaveBeenCalledTimes(1)
    const chord = press('Mod+J', field)
    expect(chord.defaultPrevented).toBe(true)
    expect(actions.toggleAgentChat).toHaveBeenCalledTimes(2)
    field.remove()
  })

  it('has Stop only while the agent is working, and a new chat always', async () => {
    const actions = await import('../../ui/agent/actions')
    expect(enabled('agent.stop')).toBe(false)
    vi.mocked(actions.agentIsWorking).mockReturnValue(true)
    expect(enabled('agent.stop')).toBe(true)
    runCommand('agent.stop')
    expect(actions.stopAgent).toHaveBeenCalledTimes(1)
    runCommand('agent.newChat')
    expect(actions.newAgentChat).toHaveBeenCalledTimes(1)
    for (const id of ['agent.chat', 'agent.stop', 'agent.newChat']) expect(getCommand(id)?.group, id).toBe('Agent')
    vi.mocked(actions.agentIsWorking).mockReturnValue(false)
  })
})

describe('finding the agent chat in the palette', () => {
  const found = (query: string) =>
    paletteRows(allCommands(), query)
      .filter((row) => row.type === 'command')
      .map((row) => row.command.id)

  it('leads with the agent commands for "agent" and for "agents", ahead of the Agent shapes of the concept library', () => {
    // The library has the shapes that used to come first: without them this test would prove nothing.
    expect(found('agent')).toContain('insert.concept.agent-loop')
    expect(found('agent').filter((id) => !id.startsWith('insert.concept.')).slice(0, 3)).toEqual(['agent.chat', 'agent.newChat', 'agent.stop'])
    // "Agents" is the word on the top bar's status: how your own agent connects is its third row,
    // and stands after the chat's three while the agent works, so that "Stop the agent" stays second.
    expect(found('agents').slice(0, 3)).toEqual(['agent.chat', 'agent.newChat', 'agent.connect'])
    vi.mocked(agentIsWorking).mockReturnValue(true)
    expect(found('agent').filter((id) => !id.startsWith('insert.concept.')).slice(0, 3)).toEqual(['agent.chat', 'agent.stop', 'agent.newChat'])
    expect(found('agents').slice(0, 3)).toEqual(['agent.chat', 'agent.stop', 'agent.newChat'])
    vi.mocked(agentIsWorking).mockReturnValue(false)
  })

  it('still finds it by what it is for, and leaves the shapes first while a shape is being typed', () => {
    expect(found('chat').slice(0, 2)).toContain('agent.chat')
    expect(found('agent chat')[0]).toBe('agent.chat')
    expect(found('new chat')[0]).toBe('agent.newChat')
    expect(found('stop agent')[0]).toBe('agent.stop')
    expect(found('agent loop')[0]).toBe('insert.concept.agent-loop')
    expect(found('ai')).toContain('agent.chat')
  })
})

describe('solo (code-2)', () => {
  const visible = () => doc().layers.filter((l) => l.visible).map((l) => l.id)

  it('can be left when its memory was lost while the other layers were hidden', () => {
    press('Shift+S')
    expect(visible()).toEqual(['base'])
    // What exploding a shape and coming back did: the layers stay hidden, the memory is gone.
    ui().setSoloRestore(null)
    expect(checked('layer.solo')).toBe(true)
    press('Shift+S')
    expect(visible()).toEqual(['base', 'mid', 'top'])
    expect(ui().soloRestore).toBeNull()
  })

  it('goes back to every layer from a stack that was left soloed on another layer', () => {
    press('Shift+S')
    ui().setSoloRestore(null)
    ui().setActiveLayer('mid')
    press('Shift+S')
    expect(visible()).toEqual(['mid'])
    press('Shift+S')
    expect(visible()).toEqual(['base', 'mid', 'top'])
  })

  it('is not brought back by undo after it was left, nor lost by undo while it is on', () => {
    press('Shift+S')
    useDoc.getState().addNode({ id: 'new', layerId: 'base', x: 0, z: 200 })
    press('Shift+S')
    expect(visible()).toEqual(['base', 'mid', 'top'])
    press('Mod+Z')
    expect(node('new')).toBeUndefined()
    expect(visible()).toEqual(['base', 'mid', 'top'])
    press('Shift+Mod+Z')
    expect(node('new')).toBeDefined()
    expect(visible()).toEqual(['base', 'mid', 'top'])

    // Soloed now, undoing back past the moment solo began: still one layer alone.
    press('Shift+S')
    press('Mod+Z')
    expect(node('new')).toBeUndefined()
    expect(visible()).toEqual(['base'])
    press('Shift+S')
    expect(visible()).toEqual(['base', 'mid', 'top'])
  })

  it('keeps a layer that was hidden by hand hidden when solo is left, as before', () => {
    useDoc.getState().updateLayer('top', { visible: false })
    press('Shift+S')
    expect(visible()).toEqual(['base'])
    press('Shift+S')
    expect(visible()).toEqual(['base', 'mid'])
  })

  it('keeps several layers that the layers pane shows alone as they are through undo and redo, as it keeps one', () => {
    tickNone()
    try {
      useDoc.getState().addNode({ id: 'new', layerId: 'base', x: 0, z: 200 })
      // "Show only these" for two ticked layers (`layer.showOnlyTicked`): a way of looking, no undo step.
      setTick('base', true)
      setTick('top', true)
      press('Alt+S')
      expect(visible()).toEqual(['base', 'top'])
      expect(shownAlone()).toEqual(['base', 'top'])
      // Undoing back past the moment they were shown alone brings a document in which every layer shows: the
      // two stay alone, at once (the step is not over before the picture is put right).
      press('Mod+Z')
      expect(node('new')).toBeUndefined()
      expect(visible()).toEqual(['base', 'top'])
      expect(shownAlone()).toEqual(['base', 'top'])
      press('Shift+Mod+Z')
      expect(node('new')).toBeDefined()
      expect(visible()).toEqual(['base', 'top'])
      // Neither step was added to, or taken from, the history on account of what shows.
      press('Mod+Z')
      expect(node('new')).toBeUndefined()
      expect(visible()).toEqual(['base', 'top'])
      // Asked again for the same layers, the others come back as they were before.
      press('Alt+S')
      expect(visible()).toEqual(['base', 'mid', 'top'])
      expect(ui().soloRestore).toBeNull()
      // And after it was left, redo does not bring "two layers alone" back.
      press('Shift+Mod+Z')
      expect(node('new')).toBeDefined()
      expect(visible()).toEqual(['base', 'mid', 'top'])
    } finally {
      tickNone()
    }
  })
})

describe('reach (code-5)', () => {
  it('leaves locked shapes and connectors that run to a dimmed layer out of Select all, as a box round everything would', () => {
    useDoc.getState().addEdge({ id: 'am', source: 'a', target: 'm' })
    useDoc.getState().updateNode('c', { locked: true })
    press('Mod+A')
    expect(ui().selection.nodeIds).toEqual(['a', 'b', 'm'])
    expect([...ui().selection.edgeIds].sort()).toEqual(['ab', 'am', 'bc'])
    ui().setFocusLayers(['base'])
    press('Mod+A')
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    expect([...ui().selection.edgeIds].sort()).toEqual(['ab', 'bc'])
  })
})

describe('zoom keys (keyboard-10)', () => {
  it('take the chords typed with Shift too, so the browser never zooms the page instead', () => {
    for (const chord of ['Shift+Mod+=', 'Shift+Mod+-', 'Shift+Mod+0']) expect(press(chord).defaultPrevented, chord).toBe(true)
  })
})

describe('files (requests from persistence, files-11, files-19)', () => {
  it('saves under any dialog and from any field, and saves as with Shift', () => {
    ui().openDialog('export')
    expect(press('Mod+S').defaultPrevented).toBe(true)
    expect(persistence.saveToFile).toHaveBeenCalledTimes(1)
    ui().openDialog(null)
    press('Shift+Mod+S')
    expect(persistence.saveAs).toHaveBeenCalledTimes(1)
  })

  it('reopens recent diagrams by their place in the list, as far as the list goes', () => {
    expect(enabled('file.recent.1')).toBe(false)
    const kept = (slot: number, id: string, name: string): recentList.RecentRow => ({ key: `kept:${id}`, slot, name, detail: 'in this browser', opens: { from: 'kept', id } })
    // The diagram on the stage is the list's first row and no command's: the first command opens the row after it.
    const open: recentList.RecentRow = { key: 'open', slot: null, name: 'Billing', detail: 'not saved · open now', opens: null }
    vi.mocked(recentList.recentRows).mockReturnValue([open, kept(1, 'd1', 'Payments'), kept(2, 'd2', 'Orders')])
    expect(enabled('file.recent.2')).toBe(true)
    expect(enabled('file.recent.3')).toBe(false)
    // The whole list opens whenever a row opens something: it holds the rows that have no command.
    expect(enabled('file.recent.all')).toBe(true)
    runCommand('file.recent.all')
    expect(ui().dialog).toBe('recentAll')
    ui().openDialog(null)
    runCommand('file.recent.2')
    expect(recentList.openRecentRow).toHaveBeenCalledWith(kept(2, 'd2', 'Orders'), expect.any(Function))
    // As many commands as the list has rows that open something: ten rows, the first the diagram on the stage.
    expect(getCommand(`file.recent.${recentList.RECENT_ROWS - 1}`)).toBeDefined()
    expect(getCommand(`file.recent.${recentList.RECENT_ROWS}`)).toBeUndefined()
    vi.mocked(recentList.recentRows).mockReturnValue([])
  })

  it('finds the rows that open a recent diagram first by the words of the menu, and never clearing the list first', () => {
    const kept = (slot: number, id: string, name: string): recentList.RecentRow => ({ key: `kept:${id}`, slot, name, detail: 'in this browser', opens: { from: 'kept', id } })
    vi.mocked(recentList.recentRows).mockReturnValue([kept(1, 'd1', 'Payments'), kept(2, 'd2', 'Orders')])
    const found = (query: string): string[] => paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    // The menu's own name and the other words a person has for the list: the first answer opens a diagram.
    for (const words of ['recent', 'recent d', 'recent diagram', 'recent diagrams', 'Recent diagrams', 'recent files', 'recent list', 'open recent', 'recently', 'recently opened']) {
      expect(found(words)[0], words).toBe('file.recent.1')
    }
    // And while they are typed, or said another way, clearing never stands before the way to open one.
    for (const words of ['rec', 'recent', 'recent diagrams', 'recent list', 'history', 'last file', 'diagrams']) {
      const ids = found(words)
      const clearing = ids.indexOf('file.recent.clear')
      expect(ids, words).toContain('file.recent.1')
      expect(clearing === -1 || ids.indexOf('file.recent.1') < clearing, words).toBe(true)
    }
    expect(found('reopen')).toEqual(expect.arrayContaining(['file.reopenPrevious', 'file.recent.1']))
    // Clearing is found by saying so.
    for (const words of ['clear recent', 'clear list', 'forget recent']) expect(found(words)[0], words).toBe('file.recent.clear')
    vi.mocked(recentList.recentRows).mockReturnValue([])
  })

  it('offers what was set aside or repaired only when there is something', () => {
    expect(enabled('file.downloadSetAside')).toBe(false)
    expect(enabled('file.repairs')).toBe(false)
    vi.mocked(persistence.hasRepairs).mockReturnValue(true)
    runCommand('file.repairs')
    expect(persistence.downloadRepairs).toHaveBeenCalledTimes(1)
    vi.mocked(persistence.hasRepairs).mockReturnValue(false)
  })

  it('says where the diagram went when undo has nothing to undo right after New or Open', () => {
    // An ordinary empty history: the key is swallowed and nothing is said.
    press('Mod+Z')
    expect(toasts()).toEqual([])
    vi.mocked(persistence.canReopenPrevious).mockReturnValue(true)
    expect(press('Mod+Z').defaultPrevented).toBe(true)
    expect(toasts().at(-1)).toMatch(/^Nothing to undo in this diagram\. Reopen previous diagram \(.+\) brings back the one you had open\.$/)
    press('Alt+Mod+Z')
    expect(persistence.reopenPrevious).toHaveBeenCalledTimes(1)
    // With something to undo, undo is undo.
    useDoc.getState().addNode({ id: 'new', layerId: 'base', x: 0, z: 300 })
    press('Mod+Z')
    expect(node('new')).toBeUndefined()
    vi.mocked(persistence.canReopenPrevious).mockReturnValue(false)
  })
})

describe('layers by keyboard (layers-14) and tidy spacing (first-diagram-17)', () => {
  it('renames the active layer with F2 when there is no text to edit, and edits the text when there is', () => {
    press('F2')
    expect(ui().renamingLayerId).toBe('base')
    ui().setRenamingLayer(null)
    select(['a'])
    press('F2')
    expect(ui().editing).toEqual({ type: 'node', id: 'a' })
    expect(ui().renamingLayerId).toBeNull()
  })

  it('steps the active layer through the layer colours, both ways, as one undo step', () => {
    const before = doc().layers[0].color
    const at = LAYER_COLORS.indexOf(before)
    runCommand('layer.colour.next')
    runCommand('layer.colour.next')
    expect(doc().layers[0].color).toBe(LAYER_COLORS[(at + 2) % LAYER_COLORS.length])
    expect(useDoc.getState().past).toHaveLength(1)
    runCommand('layer.colour.previous')
    runCommand('layer.colour.previous')
    expect(doc().layers[0].color).toBe(before)
  })

  /** Every coordinate of every shape and bend point in the document that is not a number of three decimals. */
  const untidy = () =>
    [
      ...Object.values(doc().nodes).flatMap((n) => [n.position.x, n.position.z]),
      ...Object.values(doc().edges).flatMap((e) => (e.waypoints ?? []).flatMap((w) => [w.x, w.z])),
    ].filter((value) => Number(value.toFixed(3)) !== value)

  it('writes even spacing to three decimals, as a drag does', () => {
    useDoc.getState().updateNode('a', { position: { x: -300, z: 0 } })
    useDoc.getState().updateNode('b', { position: { x: -80, z: 0 } })
    useDoc.getState().updateNode('c', { position: { x: 400, z: 0 } })
    useDoc.getState().addNode({ id: 'd', layerId: 'base', x: 100, z: 0 })
    select(['a', 'b', 'c', 'd'])
    runCommand('arrange.distributeX')
    expect(untidy()).toEqual([])
  })

  it('writes the very number the spacing came to, not one that is a hair off it (first-diagram-17)', () => {
    // The four shapes of the first-run sample the checker spaced: 320 + (2.59 - 320) is 2.589999999999975.
    expect(320 + (2.59 - 320)).not.toBe(2.59)
    const size = { width: 160, depth: 80, height: 40 }
    const at: Record<string, { x: number; z: number }> = {
      issue: { x: -1300, z: 320 },
      need: { x: -1286.63, z: 647.77 },
      model: { x: -980, z: -320 },
      model2: { x: -980, z: 640 },
    }
    for (const [id, { x, z }] of Object.entries(at)) useDoc.getState().addNode({ id, layerId: 'mid', x, z, size })
    select(Object.keys(at))
    const planned = distributePositions(Object.keys(at).map(node), 'z')
    expect(planned).toEqual({ issue: { x: -1300, z: 2.59 }, model2: { x: -980, z: 325.18 } })
    runCommand('arrange.distributeZ')
    expect(String(node('issue').position.z)).toBe('2.59')
    expect(String(node('model2').position.z)).toBe('325.18')
    // The outer two stay where they were, to the digit.
    expect(node('need').position).toEqual({ x: -1286.63, z: 647.77 })
    expect(node('model').position).toEqual({ x: -980, z: -320 })
    expect(untidy()).toEqual([])
    // One step back and forth leaves the same numbers.
    press('Mod+Z')
    expect(node('issue').position.z).toBe(320)
    press('Shift+Mod+Z')
    expect(String(node('issue').position.z)).toBe('2.59')
  })

  it('keeps what a zone carries, and the bends between shapes that move together, to three decimals too', () => {
    const store = useDoc.getState()
    store.addNode({ id: 'zone', layerId: 'mid', kind: 'zone', x: 0, z: 320, size: { width: 400, depth: 200, height: 0 } })
    store.addNode({ id: 'in1', layerId: 'mid', x: -100.25, z: 300 })
    store.addNode({ id: 'in2', layerId: 'mid', x: 100, z: 331.07 })
    store.addEdge({ id: 'bend', source: 'in1', target: 'in2', waypoints: [{ x: 0, z: 311.11 }] })
    store.addNode({ id: 'first', layerId: 'mid', x: 600, z: -320, size: { width: 400, depth: 200, height: 0 } })
    store.addNode({ id: 'last', layerId: 'mid', x: 600, z: 325.18, size: { width: 400, depth: 200, height: 0 } })
    store.updateNode('m', { position: { x: 900, z: 900 } })
    select(['zone', 'first', 'last'])
    runCommand('arrange.distributeZ')
    expect(String(node('zone').position.z)).toBe('2.59')
    // What was inside went the same way, and the bend with it.
    expect(String(node('in1').position.z)).toBe('-17.41')
    expect(String(node('in2').position.z)).toBe('13.66')
    expect(edge('bend').waypoints).toEqual([{ x: 0, z: -6.3 }])
    expect(untidy()).toEqual([])
  })

  it('keeps nudges and alignment to three decimals as well, since they are written the same way', () => {
    useDoc.getState().updateSettings({ snapToGrid: false })
    useDoc.getState().updateNode('a', { position: { x: 0.137, z: 2.59 } })
    useDoc.getState().updateNode('b', { position: { x: 251.4, z: 10.5 } })
    select(['a'])
    for (let i = 0; i < 7; i++) press('ArrowRight')
    select(['a', 'b'])
    runCommand('arrange.alignLeft')
    runCommand('arrange.alignTop')
    expect(untidy()).toEqual([])
  })
})

describe('switching single-key shortcuts off (a11y-17)', () => {
  afterEach(() => setSingleKeysEnabled(true))

  it('has a command for it in the palette, under Help, that says which way it is set', () => {
    const command = getCommand('help.singleKeys')!
    expect(command).toMatchObject({ title: 'Use single-key shortcuts', group: 'Help' })
    expect(command.hidden).toBeFalsy()
    expect(checked('help.singleKeys')).toBe(true)
    const found = (query: string) =>
      paletteRows(allCommands(), query)
        .filter((row) => row.type === 'command')
        .map((row) => row.command.id)
    for (const query of ['single', 'single key', 'single-key shortcuts', 'letter shortcuts', 'turn off shortcuts']) {
      expect(found(query)[0], query).toBe('help.singleKeys')
    }
  })

  it('turns letters, digits and symbols back into plain keys, and leaves chords and named keys working', () => {
    expect(runCommand('help.singleKeys')).toBe(true)
    expect(singleKeysEnabled()).toBe(false)
    expect(checked('help.singleKeys')).toBe(false)
    // It says what happened and how to get back: by the palette's chord, since "/" is off as well.
    expect(toasts().at(-1)).toMatch(/^Single-key shortcuts are off: .+ find “Use single-key shortcuts” in the list of commands \((⌘K|Ctrl\+K)\)\.$/)

    expect(press('R').defaultPrevented).toBe(false)
    expect(isArmed()).toBe(false)
    press('3')
    expect(ui().viewMode).toBe('2d')
    press('Shift+/')
    press('/')
    expect(ui().dialog).toBeNull()
    press('J')
    expect(agentActions.toggleAgentChat).not.toHaveBeenCalled()

    press('Tab')
    expect(ui().selection.nodeIds).toEqual(['a'])
    press('ArrowRight')
    expect(node('a').position.x).toBeGreaterThan(0)
    press('Mod+J')
    expect(agentActions.toggleAgentChat).toHaveBeenCalledTimes(1)
    press('Mod+K')
    expect(ui().dialog).toBe('palette')
    ui().openDialog(null)
  })

  it('comes back on by the same command, which no single key is needed to reach', () => {
    runCommand('help.singleKeys')
    useUIToastsCleared()
    expect(getCommand('help.singleKeys')?.keys ?? []).toEqual([])
    expect(enabled('help.singleKeys')).toBe(true)
    runCommand('help.singleKeys')
    expect(singleKeysEnabled()).toBe(true)
    expect(toasts().at(-1)).toMatch(/^Single-key shortcuts are on again\./)
    press('R')
    expect(isArmed()).toBe(true)
  })
})

describe('keys for what only the 3D view can do (three-d-15)', () => {
  it('lifts and lowers with Page Up and Page Down, and changes the height with Shift', () => {
    select(['a'])
    press('PageUp')
    expect(node('a').lift).toBeGreaterThan(0)
    press('PageDown')
    expect(node('a').lift).toBe(0)
    const height = node('a').size.height
    press('Shift+PageUp')
    expect(node('a').size.height).toBeGreaterThan(height)
    press('Shift+PageDown')
    expect(node('a').size.height).toBe(height)
  })
})
