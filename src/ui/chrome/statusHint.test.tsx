// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatChord, IS_MAC, registerCommands, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import { DRAG_A_DOT, ZOOM_FOR_DOTS } from '../../pointer/words'
import { sayHeldBack } from '../../scene/interaction/view/dotsHeldBack'
import { useVisuals } from '../../scene/interaction/visuals'
import { useRun } from '../../factory'
import { createDocument } from '../../model/defaults'
import { group } from '../../model/group'
import { useLiveFeed } from '../../sim/liveFeed'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { IDLE as NO_HANDLE, useHandleState } from '../../scene/handles/handleStore'
import { useUI } from '../../store/uiStore'
import type { AppMode, FactoryView } from '../../store/uiStore'
import { HOVER_DELAY } from '../kit/Tooltip'
import { setTick, tickNone } from '../layers/ticks'
import { StageStatus } from './StageStatus'
import { StatusBar } from '../StatusBar'
import { registerFactoryView } from '../factory/slots'
import type { FactoryViewParts } from '../factory/slots'
import { startsDrawing } from './hints'
import { resetLiveNotice } from './liveNotice'
import { forgetSlash } from './paletteKey'
import { paletteKeyLabel } from './usePaletteChord'
import { CAPTION_MS } from './useAnnouncement'
import { ASK_AGAIN_MS, focusHint, viewHint } from './useStatus'

/**
 * The status bar's hint in a DOM without layout (docs/design/ai-factory-spec.md, 2.2 and 2.10): who speaks there
 * in the AI factory interface, that Basic's bar says what it always said, and what a screen reader hears of a
 * caption. The order itself is `statusHint`, tested rung by rung in hints.test.ts; this is the wiring.
 */

const IDLE = `${IS_MAC ? 'Cmd' : 'Ctrl'}-drag on empty space to select several. Double-click to add a box.`
const SELECTED = 'Drag to move it. Double-click or press Enter for its options. Drag a side dot to connect it.'

let host: HTMLDivElement
let root: Root
let takeBack: Array<() => void> = []
let extras: HTMLElement[] = []

const hint = () => document.querySelector('.chrome-status__hint')?.textContent ?? null

/** Registers what a view says, as the view's module does when it is loaded; taken back after the test. */
function register(view: FactoryView, parts: FactoryViewParts): void {
  act(() => void takeBack.push(registerFactoryView(view, parts)))
}

/** An element of the page that is not the chrome's (a dock, a field); removed after the test. */
function onPage(html: string, hintText?: string): HTMLDivElement {
  const el = document.createElement('div')
  if (hintText !== undefined) el.setAttribute('data-status-hint', hintText)
  el.innerHTML = html
  document.body.append(el)
  extras.push(el)
  return el
}

const select = (ids: string[]): void => act(() => useUI.getState().select({ nodeIds: ids }))
const counts = () => document.querySelector('.chrome-status__counts')?.textContent ?? null

function use(appMode: AppMode): void {
  act(() => useUI.setState({ appMode }))
}

/** The list of commands on these keys, as the app registers its command; taken back after the test. */
function listOnKeys(keys: string[], run: () => void = () => {}): void {
  registerCommands([{ id: 'help.palette', title: 'Find a command', group: 'Help', keys, run }])
}

/** A diagram of three shapes and one connector; returns the ids of the shapes. */
function diagram(): string[] {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  const ids = ['a', 'b', 'c']
  for (const id of ids) {
    doc.nodes[id] = { ...Object.values(createDocument().nodes)[0], id, label: id.toUpperCase(), kind: 'box', layerId, position: { x: 0, y: 0, z: 0 }, size: { w: 100, h: 20, d: 60 } } as never
  }
  act(() => useDoc.setState({ doc }))
  return ids
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetLiveNotice()
  forgetSlash()
  useUI.setState({ appMode: 'factory', factoryView: 'story', showUI: true, selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, shownBy: null, tool: 'select', gesture: null, editing: null, viewMode: '2d' })
  useRun.setState({ run: null, status: 'none', playing: false, caption: null })
  useLiveFeed.setState({ shown: 0 })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const stop of takeBack) stop()
  takeBack = []
  for (const el of extras) el.remove()
  extras = []
  unregisterCommands(['help.palette', 'factory.interface.basic', 'view.showAll'])
  startShell(null)
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, shownNodeIds: null, shownBy: null, gesture: null })
  useRun.setState({ caption: null })
  resetLiveNotice()
  forgetSlash()
  vi.useRealTimers()
})

describe('the status bar’s hint is the open view’s when nothing else has one', () => {
  it('says what the open view registered: a sentence, or what its function answers', () => {
    diagram()
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe(IDLE)
    register('story', { hint: () => 'A test hint.' })
    expect(hint()).toBe('A test hint.')
    // Another view is open: its hint, or the bar's own sentence when it registered none.
    register('observe', { hint: 'Click a piece of work to follow it.' })
    act(() => useUI.getState().setFactoryView('observe'))
    expect(hint()).toBe('Click a piece of work to follow it.')
    act(() => useUI.getState().setFactoryView('simulate'))
    expect(hint()).toBe(IDLE)
  })

  it('asks a function again when the selection, the run or what the view registered changes', () => {
    const [a] = diagram()
    register('story', {
      hint: () => (useUI.getState().selection.nodeIds.length > 0 ? 'One selected.' : useRun.getState().playing ? 'Playing.' : null),
    })
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe(IDLE)
    select([a])
    expect(hint()).toBe('One selected.')
    select([])
    act(() => useRun.setState({ playing: true }))
    expect(hint()).toBe('Playing.')
    // The playhead moving is no reason to ask: the store publishes it ten times a second.
    let asked = 0
    register('story', { hint: () => `Asked ${++asked}` })
    const before = asked
    act(() => useRun.setState({ time: 12 }))
    act(() => useRun.setState({ time: 13 }))
    expect(asked).toBe(before)
  })

  it('asks again after a key or a press, for what a view keeps in a store of its own', () => {
    vi.useFakeTimers()
    diagram()
    let recording = false
    register('story', { hint: () => (recording ? 'Recording. Click the shape the work goes to next.' : 'A test hint.') })
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe('A test hint.')
    recording = true
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'r' }))
      vi.advanceTimersByTime(1)
    })
    expect(hint()).toBe('Recording. Click the shape the work goes to next.')
    recording = false
    act(() => {
      window.dispatchEvent(new Event('pointerup'))
      vi.advanceTimersByTime(1)
    })
    expect(hint()).toBe('A test hint.')
  })

  it('asks again twice a second, for what changes with no key, no press and no store of the app', () => {
    vi.useFakeTimers()
    diagram()
    // What the agent or a timer of the view changed: the chrome hears nothing of it.
    let recording = false
    let asked = 0
    register('story', {
      hint: () => {
        asked++
        return recording ? 'Recording. Click the shape the work starts at.' : 'A test hint.'
      },
    })
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe('A test hint.')
    recording = true
    expect(hint()).toBe('A test hint.')
    expect(ASK_AGAIN_MS).toBeLessThanOrEqual(500)
    act(() => void vi.advanceTimersByTime(ASK_AGAIN_MS))
    expect(hint()).toBe('Recording. Click the shape the work starts at.')
    // One call for each beat and no more: nothing else happened in these two seconds.
    const before = asked
    act(() => void vi.advanceTimersByTime(4 * ASK_AGAIN_MS))
    expect(asked - before).toBe(4)
    // It stops with the bar.
    act(() => root.render(null))
    const after = asked
    act(() => void vi.advanceTimersByTime(4 * ASK_AGAIN_MS))
    expect(asked).toBe(after)
  })

  it('gives way to a drag, to typing and to an armed tool, and comes back after', () => {
    const [a] = diagram()
    register('story', { hint: () => 'A test hint.' })
    act(() => root.render(<StatusBar />))
    act(() => useUI.setState({ selection: { nodeIds: [a], edgeIds: [] }, gesture: 'move' }))
    expect(hint()).toMatch(/^Hold Shift to stay on one axis, (Option|Alt) to duplicate, (Cmd|Ctrl) to move freely\.$/)
    act(() => useUI.setState({ gesture: null }))
    // With a shape selected the view speaks in place of the sentence about the selection.
    expect(hint()).toBe('A test hint.')
    act(() => useUI.setState({ tool: 'connect' }))
    expect(hint()).toMatch(/^Drag from one shape to another, or click one and then the other\. (Cmd|Ctrl) \+ drag makes a loop\. Esc goes back to selecting\.$/)
    act(() => useUI.setState({ tool: 'select' }))
    expect(hint()).toBe('A test hint.')
  })

  it('once shapes have stepped aside for the loop that is drawn out, the line says how many a release moves and the key that moves none; with the key held, that none moves', () => {
    diagram()
    act(() => root.render(<StatusBar />))
    const aside = (room: { moves: number; held: boolean }): void => act(() => useVisuals.setState({ homeLoopDraft: { homeId: 'a', over: { endId: 'b', why: null }, drawn: null, room } }))
    act(() => useUI.setState({ gesture: 'homeLoop' }))
    aside({ moves: 2, held: false })
    expect(hint()).toMatch(/^Release to make the loop to "B" and move 2 shapes aside\. Hold (Alt|Option) to move none\. Esc cancels\.$/)
    aside({ moves: 2, held: true })
    expect(hint()).toBe('Release to make the loop to "B". No shape moves. Esc cancels.')
  })

  it('while a loop is drawn out of a shape the line says what a release would do, by the names of the two shapes', () => {
    diagram()
    act(() => root.render(<StatusBar />))
    const drawnOut = (over: { endId: string; why: 'taken' | 'noRoom' | null } | null): void => act(() => useVisuals.setState({ homeLoopDraft: { homeId: 'a', over, drawn: null } }))
    act(() => useUI.setState({ gesture: 'homeLoop' }))
    drawnOut(null)
    expect(hint()).toBe('Release on a shape to make the loop. Esc cancels.')
    act(() => useVisuals.setState({ homeLoopDraft: { homeId: 'a', over: null, drawn: null, overEmpty: true } }))
    expect(hint()).toBe('Release on a shape to make the loop, or on empty space to add a shape with the loop to it. Esc cancels.')
    drawnOut({ endId: 'b', why: null })
    expect(hint()).toBe('Release to make the loop to "B". Esc cancels.')
    drawnOut({ endId: 'c', why: 'taken' })
    expect(hint()).toBe('There is already a loop from "A" to "C". Esc cancels.')
    drawnOut({ endId: 'c', why: 'noRoom' })
    expect(hint()).toBe('No room for a loop to "C": it would overlap another loop. Esc cancels.')
    act(() => {
      useVisuals.setState({ homeLoopDraft: null })
      useUI.setState({ gesture: null })
    })
    expect(hint()).not.toMatch(/loop/)
  })

  it('survives a hint that throws, an empty one and one that is not a sentence', () => {
    const [a] = diagram()
    register('story', {
      hint: () => {
        throw new Error('a hint that throws')
      },
    })
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe(IDLE)
    expect(viewHint()).toBeNull()
    select([a])
    expect(hint()).toBe(SELECTED)
    register('story', { hint: () => '   ' })
    expect(hint()).toBe(SELECTED)
    register('story', { hint: (() => 42) as unknown as () => string })
    expect(hint()).toBe(SELECTED)
  })

  it('says what the keys do where the keyboard is, and its own again when the keyboard leaves', () => {
    diagram()
    register('story', { hint: () => 'A test hint.' })
    const dock = onPage('<div><button id="row">A row</button></div>', 'Enter shows it on the diagram. Right arrow opens it.')
    const outside = onPage('<button id="outside">Elsewhere</button>').querySelector('button')!
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe('A test hint.')
    act(() => document.getElementById('row')!.focus())
    expect(hint()).toBe('Enter shows it on the diagram. Right arrow opens it.')
    act(() => outside.focus())
    expect(hint()).toBe('A test hint.')
    // The pure half: the nearest element that says, and nothing for an empty attribute.
    expect(focusHint(document.getElementById('row'))).toBe('Enter shows it on the diagram. Right arrow opens it.')
    expect(focusHint(outside)).toBeNull()
    expect(focusHint(null)).toBeNull()
    dock.setAttribute('data-status-hint', '  ')
    expect(focusHint(document.getElementById('row'))).toBeNull()
  })

  it('still says "show only" for a set a person holds, and neither says it nor counts it for a set a story holds', () => {
    const [a, b] = diagram()
    // In Build, where the stage is not telling: playback neither holds a set of its own nor gives this one back.
    act(() => useUI.setState({ factoryView: 'build' }))
    register('build', { hint: () => 'A test hint.' })
    registerCommands([{ id: 'view.showAll', title: 'Show everything', group: 'View', keys: ['Shift+Alt+Q'], run: () => {} }])
    act(() => root.render(<StatusBar />))
    expect(counts()).toBe('3 shapes, 0 connectors')
    act(() => useUI.getState().showOnly([a, b]))
    expect(useUI.getState().shownBy).toBe('person')
    expect(hint()).toBe(`Showing only 2 of 3 shapes. Press Esc or ${formatChord('Shift+Alt+Q')} to show everything.`)
    expect(counts()).toBe('2 of 3 shapes shown')
    act(() => useUI.getState().showOnly([a, b], 'story'))
    expect(useUI.getState().shownBy).toBe('story')
    expect(hint()).toBe('A test hint.')
    expect(counts()).toBe('3 shapes, 0 connectors')
    act(() => useUI.getState().showOnly(null))
    expect(hint()).toBe('A test hint.')
    expect(counts()).toBe('3 shapes, 0 connectors')
  })

  it('in Basic, while the simple UI is in use, says what the keys do where the keyboard is: its own lists stand at the foot of a plain diagram too', () => {
    diagram()
    use('basic')
    startShell('lean')
    onPage('<button id="list-row">A row</button>', 'Arrows move from layer to layer.')
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe(IDLE)
    act(() => document.getElementById('list-row')!.focus())
    expect(hint()).toBe('Arrows move from layer to layer.')
    act(() => document.getElementById('list-row')!.blur())
    expect(hint()).toBe(IDLE)
  })

  it('changes nothing in Basic: no view, no dock and no live event speaks there', () => {
    const [a, b] = diagram()
    use('basic')
    register('story', { hint: () => 'A test hint.' })
    onPage('<button id="basic-row">A row</button>', 'Enter shows it on the diagram.')
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe(IDLE)
    act(() => document.getElementById('basic-row')!.focus())
    expect(hint()).toBe(IDLE)
    act(() => useLiveFeed.setState({ shown: 1 }))
    act(() => useLiveFeed.setState({ shown: 2 }))
    expect(hint()).toBe(IDLE)
    select([a])
    expect(hint()).toBe(SELECTED)
    select([])
    act(() => useUI.getState().showOnly([a, b]))
    expect(hint()).toMatch(/^Showing only 2 of 3 shapes/)
  })

  it('in Basic says a group that is selected whole, one shape of it when that one is selected, and how many of its shapes "show only" keeps off the stage', () => {
    const [a, b, c] = diagram()
    act(() => useDoc.getState().apply((draft) => void group(draft, [a, b, c], 'u_test')))
    use('basic')
    act(() => root.render(<StatusBar />))
    select([a, b, c])
    expect(hint()).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it.')
    select([a])
    expect(hint()).toBe('One shape of a group of 3. To select the whole group, click an empty place, then one of its shapes.')
    act(() => useUI.getState().showOnly([a, b]))
    select([a, b])
    expect(hint()).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it. 1 shape of this group is hidden.')
    act(() => useUI.getState().showOnly(null))
    expect(hint(), 'two of three while the third can be selected').toBe('Drag to move them together. Use the Arrange menu to line them up or space them evenly.')
  })

  it('in both views says while a corner of the frame of a group is dragged how to resize it from the centre, at the least size that it cannot get smaller, and the group again after the release', () => {
    const [a, b, c] = diagram()
    act(() => useDoc.getState().apply((draft) => void group(draft, [a, b, c], 'u_test')))
    use('basic')
    act(() => root.render(<StatusBar />))
    select([a, b, c])
    const HELD = /^Group of 3 shapes\. Hold (Alt|Option) to resize it from the centre\. Esc cancels\.$/
    for (const viewMode of ['2d', '3d'] as const) {
      act(() => useUI.setState({ viewMode }))
      act(() => (useUI.getState().setGesture('resize'), useHandleState.setState({ pressed: 'frame:se', dragging: true })))
      expect(hint()).toMatch(HELD)
      act(() => useHandleState.setState({ atLeast: true }))
      expect(hint()).toBe('This group cannot get smaller.')
      act(() => useHandleState.setState({ atLeast: false }))
      expect(hint()).toMatch(HELD)
      act(() => (useUI.getState().setGesture(null), useHandleState.setState({ ...NO_HANDLE })))
      expect(hint()).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it.')
    }
    act(() => useUI.setState({ viewMode: '2d' }))
  })

  /** The pointer on a shape whose dots are up for it, or on none. */
  const pointAt = (nodeId: string | null) => act(() => (useVisuals.setState({ dotHostId: nodeId }), useUI.getState().setHovered({ nodeId })))

  it('says in both interfaces that zooming in brings the dots a shape holds back, once the pointer has rested on it with nothing selected; with a selection, while a run plays, while a window is open and where every dot is offered the bar is what it was', () => {
    const [a] = diagram()
    vi.useFakeTimers()
    try {
      act(() => root.render(<StatusBar />))
      act(() => sayHeldBack(a, 'e', true))
      // The pointer comes onto the shape: nothing until it has rested there as long as the shape's card waits.
      pointAt(a)
      act(() => void vi.advanceTimersByTime(HOVER_DELAY - 1))
      expect(hint()).toBe(IDLE)
      act(() => void vi.advanceTimersByTime(1))
      expect(hint()).toBe(ZOOM_FOR_DOTS.some)
      // A run plays; a window is open (the keyboard is in a dialog): the bar's own sentence.
      act(() => useRun.setState({ playing: true }))
      expect(hint()).toBe(IDLE)
      act(() => useRun.setState({ playing: false }))
      expect(hint()).toBe(ZOOM_FOR_DOTS.some)
      const dialog = onPage('<div role="dialog" aria-modal="true"><button id="in-dialog">A button</button></div>')
      act(() => document.getElementById('in-dialog')!.focus())
      expect(hint()).toBe(IDLE)
      act(() => (document.getElementById('in-dialog')!.blur(), dialog.remove()))
      expect(hint()).toBe(ZOOM_FOR_DOTS.some)
      // A view's own hint stands; Build's sentence of rest gives way, as the bar's own does.
      register('story', { hint: 'A test hint.' })
      expect(hint()).toBe('A test hint.')
      register('build', { hint: () => startsDrawing(paletteKeyLabel()) })
      act(() => useUI.setState({ factoryView: 'build' }))
      expect(hint()).toBe(ZOOM_FOR_DOTS.some)
      pointAt(null)
      expect(hint()).toBe(startsDrawing(paletteKeyLabel()))
      pointAt(a)
      act(() => void vi.advanceTimersByTime(HOVER_DELAY))
      // Basic hears it too, and never in the place of what it says of a selection.
      use('basic')
      expect(hint()).toBe(ZOOM_FOR_DOTS.some)
      select([a])
      expect(hint()).toBe(SELECTED)
      select([])
      expect(hint()).toBe(ZOOM_FOR_DOTS.some)
      // The dot comes back, then the pointer leaves: Basic's own sentence, as it was.
      act(() => sayHeldBack(a, 'e', false))
      expect(hint()).toBe(IDLE)
      act(() => sayHeldBack(a, 'e', true))
      pointAt(null)
      expect(hint()).toBe(IDLE)
    } finally {
      sayHeldBack(a, 'e', false)
      useVisuals.setState({ dotHostId: null })
      useUI.getState().setHovered({ nodeId: null })
    }
  })

  it('says in Build how a line is pulled, once the pointer has rested on a shape that is not selected and offers every dot: Build’s sentence of rest alone gives way; a selection, another view and Basic keep their own', () => {
    const [a] = diagram()
    const rests = startsDrawing(paletteKeyLabel())
    vi.useFakeTimers()
    try {
      register('build', { hint: () => rests })
      act(() => useUI.setState({ factoryView: 'build' }))
      act(() => root.render(<StatusBar />))
      pointAt(a)
      act(() => void vi.advanceTimersByTime(HOVER_DELAY - 1))
      expect(hint()).toBe(rests)
      act(() => void vi.advanceTimersByTime(1))
      expect(hint()).toBe(DRAG_A_DOT)
      // With the shape selected the view speaks as it did; a dot held back says the sentence of zooming in.
      select([a])
      expect(hint()).toBe(rests)
      select([])
      expect(hint()).toBe(DRAG_A_DOT)
      act(() => sayHeldBack(a, 'e', true))
      expect(hint()).toBe(ZOOM_FOR_DOTS.some)
      act(() => sayHeldBack(a, 'e', false))
      // Another view's own hint stands, and so does Basic's bar.
      register('story', { hint: 'A test hint.' })
      act(() => useUI.setState({ factoryView: 'story' }))
      expect(hint()).toBe('A test hint.')
      use('basic')
      expect(hint()).toBe(IDLE)
    } finally {
      sayHeldBack(a, 'e', false)
      useVisuals.setState({ dotHostId: null })
      useUI.getState().setHovered({ nodeId: null })
    }
  })
})

describe('the Connect tool between its two clicks', () => {
  /** The first click of the Connect tool was on this shape: the gesture waits for the second and the stage holds the line it draws. */
  function firstClickOn(nodeId: string): void {
    act(() => {
      useUI.setState({ tool: 'connect', gesture: 'connect' })
      useVisuals.setState({ connection: { sourceId: nodeId, targetId: null, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } } })
    })
  }

  afterEach(() => {
    act(() => {
      useVisuals.setState({ connection: null })
      useUI.setState({ tool: 'select' })
    })
  })

  it('says how a loop is made where the first shape takes one', () => {
    const [a] = diagram()
    act(() => root.render(<StatusBar />))
    firstClickOn(a)
    expect(hint()).toBe('Release on, or click, the shape to connect to. Click the same shape again to connect it to itself. Esc cancels.')
  })

  it('promises no loop where the first shape is a zone', () => {
    const [a] = diagram()
    act(() => useDoc.getState().updateNodes([a], { kind: 'zone' }))
    act(() => root.render(<StatusBar />))
    firstClickOn(a)
    expect(hint()).toBe('Release on, or click, the shape to connect to. Esc cancels.')
  })
})

describe('a connector pulled out of a dot', () => {
  /** A connector is pulled out of a dot of `sourceId` and the stage says that a release now would end it on `targetId`. */
  function pulledOver(sourceId: string, targetId: string | null): void {
    act(() => {
      useUI.setState({ tool: 'select', gesture: 'connect' })
      useVisuals.setState({ connection: { sourceId, targetId, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } } })
    })
  }

  afterEach(() => act(() => useVisuals.setState({ connection: null })))

  it('names the zone while the stage says that a release would end the connector on it, and no shape that is no zone', () => {
    const [a, b, c] = diagram()
    act(() => useDoc.getState().updateNodes([c], { kind: 'zone', label: 'Team' }))
    act(() => root.render(<StatusBar />))
    pulledOver(a, c)
    expect(hint()).toBe('Release to connect to "Team". Esc cancels.')
    pulledOver(a, b)
    expect(hint()).toMatch(/^Release on a shape to connect\. Release on empty space to choose a shape to connect to\./)
    pulledOver(a, null)
    expect(hint()).toMatch(/^Release on a shape to connect\. Release on empty space to choose a shape to connect to\./)
  })
})

describe('the live-feed sentence (the specification, 2.10)', () => {
  it('stands in the hint’s place for six seconds after the first live event shown in AI factory, once', () => {
    vi.useFakeTimers()
    diagram()
    registerCommands([{ id: 'factory.interface.basic', title: 'Use the Basic interface', group: 'Factory', keys: ['Shift+0'], run: () => {} }])
    register('story', { hint: () => 'A test hint.' })
    act(() => root.render(<StatusBar />))
    expect(hint()).toBe('A test hint.')
    act(() => useLiveFeed.setState({ shown: 1 }))
    expect(hint()).toMatch(/^Live events light the drawing here\. Basic \((⇧0|Shift\+0)\) plays them as packets\.$/)
    act(() => useLiveFeed.setState({ shown: 2 }))
    act(() => vi.advanceTimersByTime(5999))
    expect(hint()).toMatch(/^Live events light the drawing here\./)
    act(() => vi.advanceTimersByTime(1))
    expect(hint()).toBe('A test hint.')
    // A third event, and one much later: nothing more is said in this session.
    act(() => useLiveFeed.setState({ shown: 3 }))
    expect(hint()).toBe('A test hint.')
  })

  it('gives way to a drag and to typing', () => {
    vi.useFakeTimers()
    const [a] = diagram()
    act(() => root.render(<StatusBar />))
    act(() => useLiveFeed.setState({ shown: 1 }))
    expect(hint()).toMatch(/^Live events light the drawing here\./)
    act(() => useUI.setState({ selection: { nodeIds: [a], edgeIds: [] }, gesture: 'move' }))
    expect(hint()).toMatch(/^Hold Shift to stay on one axis/)
    act(() => useUI.setState({ gesture: null }))
    expect(hint()).toMatch(/^Live events light the drawing here\./)
  })
})

describe('"Press / for commands" where the slash is Shift+7', () => {
  const palette = () => document.querySelector('.chrome-status__palette-long')?.textContent ?? null

  beforeEach(() => listOnKeys(['Mod+K', '/']))

  it('names the slash until a key press shows it is typed from the digit row; then, in AI factory, the other key', () => {
    act(() => root.render(<StatusBar />))
    expect(palette()).toBe('Press / for commands and shapes')
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Slash' })))
    expect(palette()).toBe('Press / for commands and shapes')
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Digit7', shiftKey: true })))
    expect(palette()).toMatch(/^Press (⌘K|CtrlK) for commands and shapes$/)
  })

  it('goes on naming the slash in Basic on such a keyboard: there it opens the palette', () => {
    use('basic')
    act(() => root.render(<StatusBar />))
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Digit7', shiftKey: true })))
    expect(palette()).toBe('Press / for commands')
    use('factory')
    expect(palette()).toMatch(/^Press (⌘K|CtrlK) for commands and shapes$/)
  })

  it('names the other key in both interfaces while single-character shortcuts are switched off, where the slash does nothing', () => {
    act(() => root.render(<StatusBar />))
    try {
      act(() => setSingleKeysEnabled(false))
      expect(palette()).toMatch(/^Press (⌘K|CtrlK) for commands and shapes$/)
      use('basic')
      expect(palette()).toMatch(/^Press (⌘K|CtrlK) for commands$/)
    } finally {
      act(() => setSingleKeysEnabled(true))
    }
    expect(palette()).toBe('Press / for commands')
  })

  it('says that the list holds shapes too in AI factory, and what it always said in Basic', () => {
    act(() => root.render(<StatusBar />))
    expect(palette()).toBe('Press / for commands and shapes')
    use('basic')
    expect(palette()).toBe('Press / for commands')
  })
})

describe('the key of the list as a sentence prints it, from the one place the corner reads (usePaletteChord.ts)', () => {
  it('is the slash, and the chord that works while single-character shortcuts are switched off', () => {
    listOnKeys(['Mod+K', '/'])
    expect(paletteKeyLabel()).toBe('/')
    try {
      setSingleKeysEnabled(false)
      expect(paletteKeyLabel()).toMatch(/^(⌘K|Ctrl\+K)$/)
    } finally {
      setSingleKeysEnabled(true)
    }
    expect(paletteKeyLabel()).toBe('/')
  })

  it('is no key at all while the list has none that works: neither a sentence nor the corner names a key that does nothing', () => {
    listOnKeys(['/'])
    act(() => root.render(<StatusBar />))
    expect(document.querySelector('.chrome-status__palette')).not.toBeNull()
    try {
      act(() => setSingleKeysEnabled(false))
      expect(paletteKeyLabel()).toBeUndefined()
      expect(document.querySelector('.chrome-status__palette')).toBeNull()
    } finally {
      act(() => setSingleKeysEnabled(true))
    }
  })
})

describe('the corner’s two wordings: the long one, and a short one for a sentence that leaves less room (cornerFit.ts chooses)', () => {
  const wording = (which: 'long' | 'short') => document.querySelector(`.chrome-status__palette-${which}`)?.textContent ?? null

  beforeEach(() => listOnKeys(['Mod+K', '/']))

  it('holds both in AI factory’s one button, each whole and each with the key, the long one first: the order they are tried in', () => {
    act(() => root.render(<StatusBar />))
    const corner = document.querySelectorAll('button.chrome-status__palette')
    expect(corner).toHaveLength(1)
    expect([...corner[0].querySelectorAll('span[class^="chrome-status__palette-"]')].map((span) => span.textContent)).toEqual(['Press / for commands and shapes', '/ commands'])
  })

  it('gives Basic’s corner the long wording alone: where the sentence is not whole beside it, its bar goes without the corner', () => {
    use('basic')
    act(() => root.render(<StatusBar />))
    expect(wording('long')).toBe('Press / for commands')
    expect(wording('short')).toBeNull()
  })

  it('names the key that works in the short wording too, while single-character shortcuts are switched off', () => {
    act(() => root.render(<StatusBar />))
    try {
      act(() => setSingleKeysEnabled(false))
      expect(wording('short')).toMatch(/^(⌘K|CtrlK) commands$/)
    } finally {
      act(() => setSingleKeysEnabled(true))
    }
    expect(wording('short')).toBe('/ commands')
  })

  it('is fitted to the bar it stands on: beside a sentence that would lose a word to either wording the corner is off the bar', () => {
    // A page with layout: the sentence's words are wider than any room the bar could give them.
    vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} })
    const rangeRect = Range.prototype.getBoundingClientRect
    Range.prototype.getBoundingClientRect = () => ({ width: 700 }) as DOMRect
    try {
      act(() => root.render(<StatusBar />))
      expect(document.querySelector<HTMLElement>('button.chrome-status__palette')!.hidden).toBe(true)
    } finally {
      Range.prototype.getBoundingClientRect = rangeRect
      vi.unstubAllGlobals()
    }
  })
})

describe('the corner’s button, pressed while the keyboard is on it', () => {
  const corner = () => document.querySelector<HTMLButtonElement>('.chrome-status__palette')!
  let opened = 0

  /** Puts the keyboard on the corner's button, presses it and says where the keyboard is afterwards. */
  function pressedFromTheKeyboard(): Element | null {
    act(() => root.render(<StatusBar />))
    corner().focus()
    act(() => corner().click())
    return document.activeElement
  }

  beforeEach(() => {
    opened = 0
    listOnKeys(['Mod+K', '/'], () => void (opened += 1))
  })

  it.each(['factory', 'basic'] as const)('in %s hands the keyboard to the stage as it opens the list, so that Enter then drops what was picked', (appMode) => {
    use(appMode)
    expect(pressedFromTheKeyboard()).toBe(document.body)
    expect(opened).toBe(1)
  })
})

describe('a shape is armed with one shape selected', () => {
  const ARMED = 'Click, or press Enter, to drop the shape. Hold Shift to drop several. Esc cancels.'
  const JOINS = 'Enter puts it after A, joined to it. Esc, then Enter, drops it on its own. A click drops it anywhere.'
  const arm = (): void => act(() => useUI.getState().startPlacing({ concept: 'queue' }))
  /** The diagram's one layer is the layer in hand, as in the app: Enter joins only where that layer takes a shape. */
  const layerInHand = (): string => {
    const { id } = useDoc.getState().doc.layers[0]
    act(() => useUI.getState().setActiveLayer(id))
    return id
  }

  it('in AI factory the bar says that Enter joins it to that shape, by the shape’s name, and how to drop it on its own', () => {
    const [a, b] = diagram()
    layerInHand()
    act(() => root.render(<StatusBar />))
    select([a])
    arm()
    expect(hint()).toBe(JOINS)
    // Let go of the shape, or hold two: Enter drops the armed shape on its own, and the bar says what it always said.
    select([])
    expect(hint()).toBe(ARMED)
    select([a, b])
    expect(hint()).toBe(ARMED)
  })

  it('in AI factory the bar promises no join while the layer in hand is locked: Enter would refuse', () => {
    const [a] = diagram()
    // A second layer is in hand, over the one the selected shape stands on.
    const base = layerInHand()
    let above = ''
    act(() => {
      above = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
      useUI.getState().setActiveLayer(above)
    })
    act(() => root.render(<StatusBar />))
    select([a])
    arm()
    expect(hint()).toBe(JOINS)
    act(() => useDoc.getState().updateLayer(above, { locked: true }))
    expect(hint()).toBe(ARMED)
  })

  it('in Basic the bar says what it always said', () => {
    use('basic')
    const [a] = diagram()
    act(() => root.render(<StatusBar />))
    select([a])
    arm()
    expect(hint()).toBe(ARMED)
  })
})

describe('a screen reader hears each step (the specification, 6.5)', () => {
  const region = () => document.querySelector('[data-testid="stage-status"]')?.textContent ?? null

  it('reads the caption’s title, then its text, once it has stood for a third of a second', () => {
    vi.useFakeTimers()
    act(() => root.render(<StageStatus />))
    act(() => useRun.getState().setCaption({ title: 'Step 4 of 12', text: 'The reviewer sends it back with changes.' }))
    act(() => vi.advanceTimersByTime(CAPTION_MS - 1))
    expect(region()).not.toContain('The reviewer')
    act(() => vi.advanceTimersByTime(1))
    expect(region()).toBe('Step 4 of 12. The reviewer sends it back with changes.')
    expect(CAPTION_MS).toBe(333)
  })

  it('does not read a caption letter by letter while it is typed', () => {
    vi.useFakeTimers()
    act(() => root.render(<StageStatus />))
    const heard: Array<string | null> = []
    for (const text of ['T', 'Th', 'The', 'The reviewer sends it back.']) {
      act(() => useRun.getState().setCaption({ text }))
      act(() => vi.advanceTimersByTime(80))
      heard.push(region())
    }
    expect(heard.some((said) => said === 'T' || said === 'Th' || said === 'The')).toBe(false)
    act(() => vi.advanceTimersByTime(CAPTION_MS))
    expect(region()).toBe('The reviewer sends it back.')
  })

  it('reads the next step, reads the same words again when they come back, and says nothing when the caption goes', () => {
    vi.useFakeTimers()
    act(() => root.render(<StageStatus />))
    const step = (title: string, text: string): void => {
      act(() => useRun.getState().setCaption({ title, text }))
      act(() => vi.advanceTimersByTime(CAPTION_MS))
    }
    step('Step 1 of 2', 'A request arrives.')
    expect(region()).toBe('Step 1 of 2. A request arrives.')
    step('Step 2 of 2', 'The agent answers.')
    expect(region()).toBe('Step 2 of 2. The agent answers.')
    act(() => useRun.getState().setCaption(null))
    act(() => vi.advanceTimersByTime(CAPTION_MS))
    expect(region()).toBe('Step 2 of 2. The agent answers.')
    step('Step 2 of 2', 'The agent answers.')
    // The same sentence twice in a row is still new text to a screen reader.
    expect(region()?.trim()).toBe('Step 2 of 2. The agent answers.')
    expect(region()).not.toBe('Step 2 of 2. The agent answers.')
  })
})

describe('layers are ticked', () => {
  it('the bar says in the 3D view that a right click on a tick merges them and how many are ticked, the sentence of a selected shape while one is selected, and its own sentence again once none is ticked', () => {
    const [a] = diagram()
    const base = useDoc.getState().doc.layers[0].id
    let above = ''
    act(() => {
      above = useDoc.getState().addLayer({ relativeTo: base, where: 'above' })
      useUI.setState({ appMode: 'basic', viewMode: '3d' })
    })
    act(() => root.render(<StatusBar />))
    const rests = hint()
    act(() => setTick(base, true))
    expect(hint()).toMatch(/^\S+-click a name to tick it too; 1 layer is ticked\. Right-click a tick to merge the ticked layers\.$/)
    act(() => setTick(above, true))
    const two = hint()
    expect(two).toMatch(/^Right-click a tick to merge them; 2 layers are ticked\./)
    select([a])
    expect(hint()).not.toBe(two)
    expect(hint()).toMatch(/^Drag to move it on its layer\./)
    select([])
    expect(hint()).toBe(two)
    act(() => useUI.setState({ viewMode: '2d' }))
    expect(hint()).not.toBe(two)
    act(() => {
      useUI.setState({ viewMode: '3d' })
      tickNone()
    })
    expect(hint()).toBe(rests)
  })
})
