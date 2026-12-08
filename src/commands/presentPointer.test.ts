// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { beginHandleDrag } from '../scene/handles/drag'
import type { DragSpec } from '../scene/handles/drag'
import { startLinePull } from '../scene/handles/edgeDrags'
import { attachInteraction, claimPointer, edgeDoubleClick, edgePointerDown, nodeDoubleClick, nodePointerDown, takePress } from '../scene/interaction/controller'
import { useVisuals } from '../scene/interaction/visuals'
import { useDoc } from '../store/docStore'
import { registerAllCommands } from './defs'
import { installClipboard } from './clipboard'
import { doc, position, press, resetApp, sampleDocument, select, ui } from './defs/testkit'
import { duringAScriptsPick } from './presentPointer'
import { installHotkeys } from './registry'
import { setRightClickAt } from '../scene/overlay/rightClickAt'

/*
 * While presenting no press of the pointer changes the drawing (./presentPointer.ts, held by ./present.ts for as
 * long as `useUI.presenting` is true). The stage's controller, the handles' drag, the stores and the commands
 * are the app's own, with real pointer and key events; only the camera's look is a stand-in: straight down, one
 * pixel a unit of the drawing, so a pointer at client (x, y) is over the point (x, z = y) of the sample drawing
 * (shapes `a` at 0, `b` at 240 and `c` at 480, all at z = 0; connectors `ab` and `bc`).
 */

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
}))
// A connector's own drags need the scene: here its line's pull takes the press only where a test says so.
vi.mock('../scene/handles/edgeDrags', () => ({
  startEndDrag: vi.fn(() => false),
  startLinePull: vi.fn(() => false),
  pullAt: vi.fn(() => null),
  pullCursor: () => null,
}))
// Whether what is selected is the shape a story's own swap of diagrams left selected: said by the test.
const story = vi.hoisted(() => ({ leftItSelected: false }))
vi.mock('./storySelection', async (original) => ({
  ...(await original<typeof import('./storySelection')>()),
  selectionIsTheStorys: () => story.leftItSelected,
}))

let stage: HTMLElement
let canvas: HTMLCanvasElement
let detach = () => {}
let uninstall = () => {}
/** What the scene does with a press or a double click: it hears of it on the canvas, before the window does. */
let scene: ((e: Event) => void) | null = null

/** The scene's event for a DOM event, as far as the controller and a handle's drag read one. */
function three<E extends MouseEvent>(native: E): ThreeEvent<E> {
  const { button, clientX, clientY, shiftKey, altKey, metaKey, ctrlKey } = native
  const pointer = native as Partial<PointerEvent>
  return { nativeEvent: native, stopPropagation: () => {}, button, clientX, clientY, shiftKey, altKey, metaKey, ctrlKey, pointerId: pointer.pointerId, pointerType: pointer.pointerType } as unknown as ThreeEvent<E>
}

const onShape = (id: string) => (e: Event) => (e.type === 'pointerdown' ? nodePointerDown(three(e as PointerEvent), id) : nodeDoubleClick(three(e as MouseEvent), id))
const onConnector = (id: string) => (e: Event) => (e.type === 'pointerdown' ? edgePointerDown(three(e as PointerEvent), id) : edgeDoubleClick(three(e as MouseEvent), id))

function fire(type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number): void {
  canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y }))
}

function click(x: number, y: number): void {
  fire('pointerdown', x, y)
  fire('pointerup', x, y)
}

function doubleClick(x: number, y: number): void {
  click(x, y)
  click(x, y)
  canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }))
}

/** A press that travels 60 px to the right and is let go there. */
function drag(x: number, y: number, toX = x + 60, toY = y): void {
  fire('pointerdown', x, y)
  fire('pointermove', (x + toX) / 2, (y + toY) / 2)
  fire('pointermove', toX, toY)
  fire('pointerup', toX, toY)
}

/** A handle's drag that moves the shape `b` to where the pointer is: what a pull on a connector's line stands for. */
const PULL: DragSpec = {
  handleId: 'pull',
  gesture: 'move',
  cursor: 'move',
  update: ({ clientX }) => useDoc.getState().apply((draft) => void (draft.nodes.b.position.x = clientX)),
}

/** The line of `ab` is a handle from here on: a press on it is taken by the handles' own drag, as in the app. */
function lineIsAHandle(): void {
  vi.mocked(startLinePull).mockImplementation((e) => beginHandleDrag(e, PULL))
}

/** Over nothing at all. */
const BARE = [700, 700] as const
/** On the line of `ab`, between its two shapes. */
const ON_LINE = [120, 0] as const

const present = () => ui().setPresenting(true)
const shapes = () => Object.keys(doc().nodes).length
/** What the editor has in hand: nothing of it while it is at rest. */
const inHand = () => ({ selected: [...ui().selection.nodeIds, ...ui().selection.edgeIds], editing: ui().editing, dialog: ui().dialog, tool: ui().tool, gesture: ui().gesture, box: useVisuals.getState().marquee })
const AT_REST = { selected: [], editing: null, dialog: null, tool: 'select', gesture: null, box: null }

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp()
  story.leftItSelected = false
  stage = document.createElement('div')
  canvas = document.createElement('canvas')
  stage.append(canvas)
  document.body.append(stage)
  scene = null
  canvas.addEventListener('pointerdown', (e) => scene?.(e))
  canvas.addEventListener('dblclick', (e) => scene?.(e))
  // jsdom lays nothing out: whatever is asked, the pointer is over the stage.
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => canvas })
  detach = attachInteraction(stage)
  uninstall = installHotkeys(window)
  vi.mocked(startLinePull).mockReset()
  vi.mocked(startLinePull).mockReturnValue(false)
})

afterEach(() => {
  ui().setPresenting(false)
  uninstall()
  detach()
  stage.remove()
  Reflect.deleteProperty(document, 'elementFromPoint')
})

describe('outside presenting, on this stage', () => {
  it('a drag moves a shape, a pull changes a connector’s shape, a click selects, a double click opens a shape’s options or drops a box, and a tool’s key arms it', () => {
    lineIsAHandle()
    scene = onConnector('ab')
    drag(...ON_LINE)
    expect(position('b')).toMatchObject({ x: 180 })
    expect(ui().selection.edgeIds).toEqual(['ab'])

    scene = onShape('a')
    drag(0, 0)
    expect(position('a')).toMatchObject({ x: 60 })
    expect(ui().selection.nodeIds).toEqual(['a'])
    doubleClick(60, 0)
    expect(ui().dialog).toBe('shapeOptions')
    expect(ui().editing).toBeNull()
    ui().openDialog(null)

    scene = null
    doubleClick(...BARE)
    expect(shapes()).toBe(5)
    press('B')
    expect(ui().tool).toBe('place')
  })
})

describe('while presenting, the pointer on the stage', () => {
  beforeEach(present)

  it.each<[string, () => void]>([
    ['a click on a shape', () => ((scene = onShape('a')), click(0, 0))],
    ['a double click on a shape', () => ((scene = onShape('a')), doubleClick(0, 0))],
    ['a drag of 60 px on a shape', () => ((scene = onShape('a')), drag(0, 0))],
    ['a click on a connector', () => ((scene = onConnector('ab')), click(...ON_LINE))],
    ['a double click on a connector', () => ((scene = onConnector('ab')), doubleClick(...ON_LINE))],
    ['a drag of 60 px on a connector’s line, which a handle takes', () => (lineIsAHandle(), (scene = onConnector('ab')), drag(...ON_LINE))],
    ['a click on the bare stage', () => click(...BARE)],
    ['a double click on the bare stage', () => doubleClick(...BARE)],
    ['a drag of 60 px on the bare stage', () => drag(...BARE)],
    ['Tab', () => void press('Tab')],
    ['Ctrl+A', () => void press('Mod+A')],
    ['B and a click on the bare stage', () => (press('B'), click(...BARE))],
    ['C and a drag from one shape to another', () => (press('C'), (scene = onShape('a')), drag(0, 0, 240, 0))],
  ])('changes nothing by %s: the drawing is the one it was, nothing is selected, no text and no dialog is open and no tool is armed', (_name, act) => {
    const before = doc()
    const undoSteps = useDoc.getState().past.length

    act()

    expect(doc()).toBe(before)
    expect(useDoc.getState().past).toHaveLength(undoSteps)
    expect(inHand()).toEqual(AT_REST)
  })

  it('puts down the tool that was armed as presenting starts, and lets go of what was selected and of an open text', () => {
    ui().setPresenting(false)
    select(['a'])
    ui().setEditing({ type: 'node', id: 'a' })
    ui().startPlacing({ kind: 'box' })

    present()

    expect(inHand()).toEqual(AT_REST)
    expect(ui().placing).toBeNull()
  })

  it('still lets a piece of work of a run be followed: its own press is its own, and its click comes', () => {
    const followed = vi.fn()
    scene = (e) => void (e.type === 'pointerdown' && takePress(three(e as PointerEvent), followed))

    click(0, 0)

    expect(followed).toHaveBeenCalledTimes(1)
    expect(inHand()).toEqual(AT_REST)
  })

  it('leaves a press that the chip of a shape claimed to the chip: nothing of it is called off', () => {
    const chipClicked = vi.fn()
    canvas.addEventListener('click', chipClicked)
    scene = (e) => void (e.type === 'pointerdown' && claimPointer(e as PointerEvent))

    fire('pointerdown', 0, 0)
    fire('pointerup', 0, 0)
    canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }))

    expect(chipClicked).toHaveBeenCalledTimes(1)
    expect(chipClicked.mock.calls[0][0].defaultPrevented).toBe(false)
    expect(inHand()).toEqual(AT_REST)
  })

  it('leaves a press on a button of the page alone: only the stage’s canvas is held', () => {
    const button = document.body.appendChild(document.createElement('button'))
    select(['a'])
    story.leftItSelected = true
    select(['b'])

    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true, pointerId: 1 }))

    // The story's shape is still selected: a press on the line or on a card takes no stage in hand.
    expect(ui().selection.nodeIds).toEqual(['b'])
    button.remove()
  })

  it('keeps the shape a story’s own swap of diagrams left selected, until a press takes the stage in hand', () => {
    story.leftItSelected = true
    select(['b'])
    expect(ui().selection.nodeIds).toEqual(['b'])

    // The press makes it the person's (./storySelection.ts), and a person's selection goes.
    story.leftItSelected = false
    click(...BARE)

    expect(inHand()).toEqual(AT_REST)
  })

  it('leaves what a script’s pick selects for as long as the pick lasts, and takes back what is selected after it', async () => {
    let duringThePick: string[] = []
    await duringAScriptsPick(async () => {
      select(['b'])
      await Promise.resolve()
      duringThePick = ui().selection.nodeIds
      // The pick lets go of what it selected itself, as src/remote/uiActions.ts does while presenting.
      ui().clearSelection()
    })
    expect(duringThePick).toEqual(['b'])

    select(['b'])
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('takes back the shape a person came out of: a way out of a diagram they went into is no story’s swap', () => {
    // Into the diagram inside `a` by its chip, with no story holding the stage; then the way out begins.
    useDoc.getState().createSubDiagram('a')
    useDoc.getState().enterDiagram('a')
    ui().setDiagramTransition('leaving')
    useDoc.getState().exitDiagram()
    // The swap selects the shape it came out of as its last act, and every such selection looks like a story's.
    story.leftItSelected = true
    select(['a'])
    ui().setDiagramTransition(null)

    expect(ui().selection.nodeIds).toEqual([])
  })

  it('gives the pointer back when presenting ends: the same drag moves the shape again', () => {
    scene = onShape('a')
    drag(0, 0)
    expect(position('a')).toMatchObject({ x: 0 })

    ui().setPresenting(false)
    drag(0, 0)

    expect(position('a')).toMatchObject({ x: 60 })
  })
})

describe('while presenting, what the browser lays on the drawing by itself', () => {
  /** A paste as the browser sends one with no key of the app’s (Shift+Insert, its Edit menu), with words on the clipboard. */
  function paste(target: EventTarget = document.body): Event {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => 'Salaries 2026', files: [], items: [] } })
    target.dispatchEvent(event)
    return event
  }

  /** A file held over the stage, or let go on it, as the browser tells the canvas under the pointer. */
  function file(type: 'dragover' | 'drop') {
    const carried = { types: ['Files'], dropEffect: 'copy' }
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: carried })
    canvas.dispatchEvent(event)
    return { taken: event.defaultPrevented, cursor: carried.dropEffect }
  }

  let stopClipboard = () => {}

  beforeEach(() => {
    stopClipboard = installClipboard()
    present()
  })

  afterEach(() => stopClipboard())

  it('keeps a paste that no key of the app’s asked for off the drawing, and lays it again once presenting has ended', () => {
    const before = doc()

    expect(paste().defaultPrevented).toBe(true)

    expect(doc()).toBe(before)
    expect(inHand()).toEqual(AT_REST)
    ui().setPresenting(false)
    paste()
    expect(shapes()).toBe(Object.keys(before.nodes).length + 1)
  })

  it('leaves a field what is pasted into it: the list of commands is still a person’s to type in', () => {
    const field = document.createElement('input')
    const reachedThePage = vi.fn()
    document.body.append(field)
    document.addEventListener('paste', reachedThePage)
    try {
      expect(paste(field).defaultPrevented).toBe(false)
      expect(reachedThePage).toHaveBeenCalledTimes(1)
    } finally {
      document.removeEventListener('paste', reachedThePage)
      field.remove()
    }
  })

  it('refuses a file that is held over the stage and let go there: the stage never hears of it, and the browser is not left to open the file', () => {
    const heard: string[] = []
    const onStage = (e: Event) => void heard.push(e.type)
    stage.addEventListener('dragover', onStage)
    stage.addEventListener('drop', onStage)

    expect([file('dragover'), file('drop')]).toEqual([
      { taken: true, cursor: 'none' },
      { taken: true, cursor: 'none' },
    ])
    expect(heard).toEqual([])

    ui().setPresenting(false)
    file('dragover')
    file('drop')
    expect(heard).toEqual(['dragover', 'drop'])
  })
})

describe('while presenting, a right click on a thing of the page that lies on the stage', () => {
  /** What the stage does with a right click at a point: the next slide, while presenting (src/scene/overlay). */
  const stageAnswers = vi.fn()
  let message: HTMLButtonElement

  /** A menu asked for on `target`, by the right button unless `by` says another: true where the browser's own is kept away. */
  function menuAsked(target: Element, by: MouseEventInit = { button: 2 }): boolean {
    const asked = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 640, clientY: 40, ...by })
    target.dispatchEvent(asked)
    return asked.defaultPrevented
  }

  beforeEach(() => {
    message = document.createElement('button')
    document.body.append(message)
    stageAnswers.mockReset()
    setRightClickAt(stageAnswers)
    present()
  })

  afterEach(() => {
    setRightClickAt(null)
    message.remove()
  })

  it('is the stage’s to answer, at the point of the click, and the browser’s own menu is kept away: the keys’ sentence and a message of the app have no answer of their own', () => {
    expect(menuAsked(message)).toBe(true)
    expect(stageAnswers.mock.calls).toEqual([[{ x: 640, y: 40 }]])
  })

  it('is answered once: what answered the press before the window heard of it keeps it', () => {
    message.addEventListener('contextmenu', (e) => e.preventDefault())
    menuAsked(message)
    expect(stageAnswers).not.toHaveBeenCalled()
  })

  it('leaves a menu that a key asked for to the key, and a field its own menu', () => {
    const field = document.createElement('input')
    document.body.append(field)
    try {
      expect([menuAsked(message, {}), menuAsked(field)]).toEqual([false, false])
      expect(stageAnswers).not.toHaveBeenCalled()
    } finally {
      field.remove()
    }
  })

  it('is the page’s own again once presenting has ended', () => {
    ui().setPresenting(false)
    expect(menuAsked(message)).toBe(false)
    expect(stageAnswers).not.toHaveBeenCalled()
  })
})

describe('when presenting ends, what the editor had in hand', () => {
  const inHandNow = () => ({ layer: ui().activeLayerId, shapes: ui().selection.nodeIds, connectors: ui().selection.edgeIds })

  it('is given back: the layer, which a press on a shape of another layer took, and what was selected', () => {
    select(['a'], ['bc'])
    present()
    scene = onShape('m')
    click(0, 0)
    expect(inHandNow()).toEqual({ layer: 'mid', shapes: [], connectors: [] })

    ui().setPresenting(false)
    expect(inHandNow()).toEqual({ layer: 'base', shapes: ['a'], connectors: ['bc'] })
  })

  it('is given back as far as it is still in the drawing', () => {
    select(['a'], ['bc'])
    present()
    useDoc.getState().apply((draft) => void delete draft.edges.bc)

    ui().setPresenting(false)
    expect(inHandNow()).toEqual({ layer: 'base', shapes: ['a'], connectors: [] })
  })

  it('is not laid on another drawing that came onto the stage meanwhile', () => {
    select(['a'])
    present()
    useDoc.getState().setDocument(sampleDocument())
    ui().setActiveLayer('top')

    ui().setPresenting(false)
    expect(inHandNow()).toEqual({ layer: 'top', shapes: [], connectors: [] })
  })
})
