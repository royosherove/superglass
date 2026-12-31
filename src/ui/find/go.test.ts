// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { outOfReach } from '../connectTo/outOfReach'
import { broughtIntoView, notSelected } from '../connectTo/words'
import { closeCard, useOpenCard } from '../whatIs/open'
import { goToItem, ringedForTheRoom } from './go'
import { surroundingsOf } from './surroundings'

/**
 * The camera, as the going asks it: whether a move is under way (AI factory's word), whether the rig's framing
 * is on its way (the word Basic has), and where the page has the stage and the shape gone to (null: no stage to
 * measure, as in every case that does not set one).
 */
const camera = vi.hoisted(() => ({
  rests: true,
  framing: false,
  stage: null as { left: number; top: number; width: number; height: number } | null,
  shape: null as { left: number; top: number; width: number; height: number } | null,
}))
vi.mock('../neighbours/hop', async (original) => ({ ...(await original<typeof import('../neighbours/hop')>()), cameraRests: () => camera.rests }))
vi.mock('../../scene/stage/Rig', async (original) => ({ ...(await original<typeof import('../../scene/stage/Rig')>()), framingOnItsWay: () => camera.framing }))
vi.mock('../whatIs/onStage', async (original) => ({
  ...(await original<typeof import('../whatIs/onStage')>()),
  stageOnScreen: () => camera.stage,
  shapeOnScreen: () => camera.shape,
}))

/** The going's frame, as the going asks it: what it would ask of the camera (null: no stage to measure), and how often the camera was sent. */
const frame = vi.hoisted(() => ({ asks: 'framed' as 'held' | 'whole' | 'framed' | null, sent: 0 }))
vi.mock('./surroundings', () => ({
  surroundingsOf: vi.fn(() => (frame.asks === null ? null : { asks: frame.asks, send: () => void frame.sent++ })),
}))

afterEach(() => void Object.assign(frame, { asks: 'framed', sent: 0 }))

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * Going to a shape, on the commands' small document: a, b and c on the base layer (Client, Route, Store) and m
 * (Cache) on the layer above. That the shape comes into the window is held where there is a stage
 * (e2e/find-item.spec.ts): here there is none to move.
 */

beforeAll(() => registerAllCommands())

beforeEach(() => void resetApp())

/** The next key a person presses, wherever the keyboard is. */
const anyKey = (): void => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))

/** A caller's sentence in its two lengths: whole, and short where more words follow it. */
const decisionSaid = (short: boolean): string => (short ? 'The decision D1 “One…” was added by an agent.' : 'The decision D1 “One store” was added by an agent.')

afterEach(anyKey)

/** The shape whose card is open; null while none is. */
const cardOf = () => useOpenCard.getState().item

afterEach(closeCard)

/** The drawing, Undo's list and the keeping mark, as going must leave them. */
const kept = () => ({ drawing: doc(), undo: useDoc.getState().past.length, dirty: useDoc.getState().dirty })

describe('going to a shape that is in hand', () => {
  it('highlights it alone and takes its layer in hand', () => {
    select(['a', 'b'])
    goToItem('m')
    expect(ui().selection).toEqual({ nodeIds: ['m'], edgeIds: [] })
    expect(ui().activeLayerId).toBe(doc().nodes.m.layerId)
  })

  it('highlights it ALONE while the selection is being added to: the hold ends, as at a click', () => {
    select(['a'])
    runCommand('select.add')
    goToItem('c')
    expect(ui().selection.nodeIds).toEqual(['c'])
  })

  it('writes nothing to the drawing: the document, Undo’s list and the keeping mark are what they were', () => {
    const before = kept()
    goToItem('c')
    goToItem('m')
    expect(kept()).toEqual(before)
    expect(doc()).toBe(before.drawing)
  })

  it('does nothing where the shape is gone', () => {
    select(['a'])
    goToItem('nobody')
    expect(ui().selection.nodeIds).toEqual(['a'])
  })

  it('with a sentence of the caller’s, says that sentence whole and alone: of a shape that it selects, and of one that is gone', () => {
    goToItem('m', decisionSaid)
    expect([ui().selection.nodeIds, toasts()]).toEqual([['m'], [decisionSaid(false)]])
    goToItem('nobody', () => 'The decision D2 “One queue” was added by an agent.')
    expect(toasts()).toEqual([decisionSaid(false), 'The decision D2 “One queue” was added by an agent.'])
  })

  it('opens no card: the highlight says where the app went', () => {
    goToItem('c')
    expect(cardOf()).toBeNull()
  })
})

describe('a going frames the shape with its surroundings: every way a shape is gone to asks the one frame', () => {
  const reckoned = vi.mocked(surroundingsOf)

  beforeEach(() => reckoned.mockClear())

  afterEach(() => useUI.setState({ presenting: false }))

  /** Every way a shape is gone to: in hand, out of hand, in front of a room. */
  const WAYS = [
    { way: 'in hand', sets: (): void => {} },
    { way: 'out of hand, on a locked layer', sets: (): void => void useDoc.getState().updateLayer('mid', { locked: true }) },
    { way: 'while presenting', sets: (): void => useUI.setState({ presenting: true }) },
  ]

  it.each(WAYS.flatMap((one) => (['factory', 'basic'] as const).map((appMode) => ({ ...one, appMode }))))('$way, in $appMode: reckoned once, sent once', ({ sets, appMode }) => {
    useUI.setState({ appMode })
    sets()
    goToItem('m')
    expect(reckoned.mock.calls).toEqual([['m']])
    expect(frame.sent).toBe(1)
  })

  it('reckoned before the shape is selected and sent after: the frame takes the camera over from whatever the selection asked of it', () => {
    const sent = vi.fn(() => expect(ui().selection.nodeIds).toEqual(['m']))
    reckoned.mockImplementationOnce(() => {
      expect(ui().selection.nodeIds).toEqual([])
      return { asks: 'framed', send: sent }
    })
    goToItem('m')
    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('not for a shape that is not on the stage', () => {
    useDoc.getState().updateLayer('mid', { visible: false })
    goToItem('m')
    expect(reckoned).not.toHaveBeenCalled()
  })
})

describe('going to a shape that is on the stage and out of hand', () => {
  beforeEach(() => {
    useDoc.getState().updateLayer('mid', { locked: true })
    select(['a'])
  })

  it('leaves nothing selected (what was selected may be out of the window now), and says why once', () => {
    goToItem('m')
    goToItem('m')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    const why = broughtIntoView(outOfReach('locked', 'Cache', 'Mid'))
    expect(toasts().filter((said) => said === why)).toHaveLength(1)
  })

  it('with a sentence of the caller’s, says ONE message as the going starts: the short sentence, then why the shape was not selected, and nothing more of it', () => {
    goToItem('m', decisionSaid)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(toasts()).toEqual([notSelected(decisionSaid(true), outOfReach('locked', 'Cache', 'Mid'))])
    expect(toasts()).toEqual(['The decision D1 “One…” was added by an agent. Its shape is on a locked layer: not selected.'])
  })

  it('marks it for the room: it wears the hover’s ring until the next key', () => {
    goToItem('m')
    expect(ui().hoveredNodeId).toBe('m')
    expect(ringedForTheRoom()).toBe('m')
    anyKey()
    expect(ui().hoveredNodeId).toBeNull()
    expect(ringedForTheRoom()).toBeNull()
  })

  it('takes the ring off at the next press too, and leaves a hover that is the pointer’s own', () => {
    goToItem('m')
    window.dispatchEvent(new Event('pointerdown'))
    expect(ui().hoveredNodeId).toBeNull()
    goToItem('m')
    useUI.getState().setHovered({ nodeId: 'a' })
    anyKey()
    expect(ui().hoveredNodeId).toBe('a')
  })

  it('opens no card: the ring and the app’s sentence are all, while nobody presents', () => {
    goToItem('m')
    expect(cardOf()).toBeNull()
  })
})

describe('“it is shown, not selected” is said where it is true', () => {
  const STAGE = { left: 0, top: 0, width: 1280, height: 720 }
  const why = broughtIntoView(outOfReach('locked', 'Cache', 'Mid'))
  const said = (): number => toasts().filter((one) => one === why).length
  /** The frames the page was asked for and has not drawn yet. */
  const asked: FrameRequestCallback[] = []
  const nextFrame = (): void => asked.splice(0).forEach((draws) => draws(0))

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (draws: FrameRequestCallback) => asked.push(draws))
    vi.stubGlobal('cancelAnimationFrame', () => void asked.splice(0))
    useDoc.getState().updateLayer('mid', { locked: true })
    camera.stage = STAGE
  })

  afterEach(() => {
    Object.assign(camera, { rests: true, framing: false, stage: null, shape: null })
    asked.splice(0)
    vi.unstubAllGlobals()
  })

  it('at once of a shape that stands in the window', () => {
    camera.shape = { left: 600, top: 300, width: 80, height: 60 }
    goToItem('m')
    expect(said()).toBe(1)
  })

  it.each(['factory', 'basic'] as const)('in %s: not while the camera is on its way, and once it has brought the shape in', (appMode) => {
    useUI.setState({ appMode })
    // AI factory's rig says that a move is under way; in Basic the rig's framing is the going's own move.
    Object.assign(camera, appMode === 'factory' ? { rests: false } : { framing: true })
    camera.shape = { left: 3000, top: 300, width: 80, height: 60 }
    goToItem('m')
    nextFrame()
    expect(said()).toBe(0)
    Object.assign(camera, { rests: true, framing: false, shape: { left: 600, top: 300, width: 80, height: 60 } })
    nextFrame()
    expect(said()).toBe(1)
    useUI.setState({ appMode: 'factory' })
  })

  it('never of a shape the camera did not bring into the window, or does not see', () => {
    camera.shape = { left: 3000, top: 300, width: 80, height: 60 }
    goToItem('m')
    camera.shape = null
    goToItem('m')
    expect(said()).toBe(0)
  })
})

describe('in hand and out of hand are of the view the going ends in', () => {
  const faded = broughtIntoView(outOfReach('faded', 'Cache', 'Mid'))

  beforeEach(() => {
    useUI.getState().setGhostLayers(['mid'])
    select(['a'])
    // The shape gone to stands in the window: "it is shown" may be said of it.
    Object.assign(camera, { stage: { left: 0, top: 0, width: 1280, height: 720 }, shape: { left: 600, top: 300, width: 80, height: 60 } })
  })

  afterEach(() => {
    Object.assign(camera, { stage: null, shape: null })
    useUI.setState({ presenting: false })
    useUI.getState().setGhostLayers([])
  })

  it.each(['framed', 'whole'] as const)('a layer the zoom has faded is solid again where the camera is sent (%s): the shape is selected and nothing is said', (asks) => {
    frame.asks = asks
    goToItem('m')
    expect(ui().selection.nodeIds).toEqual(['m'])
    expect(ringedForTheRoom()).toBeNull()
    expect(toasts()).not.toContain(faded)
  })

  it.each(['held', null] as const)('where the camera is not sent (%s) the layer stays faded: nothing is selected, and the sentence is true', (asks) => {
    frame.asks = asks
    goToItem('m')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(ringedForTheRoom()).toBe('m')
    expect(toasts().filter((said) => said === faded)).toHaveLength(1)
  })

  it('the fade gives the layers back a frame apart: a layer that comes back before the shape’s own takes nothing from the selection', () => {
    onTestFinished(startStoreSync())
    const other = useDoc.getState().addLayer({ where: 'above' })
    useUI.getState().setGhostLayers(['mid', other])
    goToItem('m')
    useUI.getState().setGhostLayers(['mid'])
    expect(ui().selection.nodeIds).toEqual(['m'])
    useUI.getState().setGhostLayers([])
    expect(ui().selection.nodeIds).toEqual(['m'])
  })

  it('in front of a room nothing is said of a fade that the going’s own move ends', () => {
    useUI.setState({ presenting: true })
    goToItem('m')
    expect(ringedForTheRoom()).toBe('m')
    expect(toasts()).not.toContain(faded)
  })
})

describe('going to a shape while presenting', () => {
  /** The frames the page was asked for and has not drawn yet. */
  const asked = new Map<number, FrameRequestCallback>()
  /** The page draws its next frame. */
  const nextFrame = (): void => {
    const due = [...asked.values()]
    asked.clear()
    for (const draws of due) draws(0)
  }

  beforeEach(() => {
    let frames = 0
    vi.stubGlobal('requestAnimationFrame', (draws: FrameRequestCallback) => (asked.set(++frames, draws), frames))
    vi.stubGlobal('cancelAnimationFrame', (frame: number) => void asked.delete(frame))
    useUI.setState({ presenting: true })
  })

  afterEach(() => {
    useUI.setState({ presenting: false })
    Object.assign(camera, { rests: true, framing: false })
    asked.clear()
    vi.unstubAllGlobals()
  })

  it('rings it, selects nothing, leaves what was selected as it was and says nothing', () => {
    select(['a'])
    const before = { said: toasts().length, selection: ui().selection }
    goToItem('c')
    expect(ui().selection).toBe(before.selection)
    expect(ui().hoveredNodeId).toBe('c')
    expect(toasts()).toHaveLength(before.said)
  })

  it('opens the card of the shape gone to, for the room: at once where the camera does not move for it', () => {
    goToItem('c')
    expect(cardOf()).toEqual({ node: 'c' })
  })

  it('opens the card where the shape RESTS: not while the camera is on its way to it, and in the frame its move is over', () => {
    camera.rests = false
    goToItem('m')
    nextFrame()
    expect(cardOf()).toBeNull()
    camera.rests = true
    nextFrame()
    expect(cardOf()).toEqual({ node: 'm' })
  })

  it('waits for the rig’s framing too: the move a going asks for', () => {
    camera.framing = true
    goToItem('m')
    nextFrame()
    expect(cardOf()).toBeNull()
    camera.framing = false
    nextFrame()
    expect(cardOf()).toEqual({ node: 'm' })
  })

  it('opens no card after a key that came while the camera was on its way: the person has gone on', () => {
    camera.rests = false
    goToItem('m')
    anyKey()
    camera.rests = true
    nextFrame()
    expect(cardOf()).toBeNull()
  })

  it('opens no card in Basic, which has none: the ring is all there', () => {
    // The other interface is presented anew: a switch of interface ends a presenting.
    useUI.setState({ presenting: false })
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ presenting: true })
    goToItem('c')
    expect(cardOf()).toBeNull()
    expect(ui().hoveredNodeId).toBe('c')
  })
})

describe('going to a shape that is not on the stage', () => {
  it('does nothing: its row says why', () => {
    useDoc.getState().updateLayer('mid', { visible: false })
    select(['a'])
    goToItem('m')
    expect(ui().selection.nodeIds).toEqual(['a'])
    expect(ui().hoveredNodeId).toBeNull()
  })
})

describe('going to a shape that the phase in hand leaves out', () => {
  it('selects it, as one in hand: the phases’ hold then moves the phase; left out by a person’s “Show only” it is not gone to', () => {
    const others = Object.keys(doc().nodes).filter((id) => id !== 'm')
    useUI.setState({ shownNodeIds: others, shownBy: 'phase' })
    select(['a'])
    goToItem('m')
    expect(ui().selection).toEqual({ nodeIds: ['m'], edgeIds: [] })
    useUI.setState({ shownNodeIds: others, shownBy: 'person' })
    select(['a'])
    goToItem('m')
    expect(ui().selection.nodeIds).toEqual(['a'])
  })
})
