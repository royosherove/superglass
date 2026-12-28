// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { backgroundOf, settingsInside } from '../model/backgroundOf'
import { BACKGROUNDS, createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { setCanvasColour, turnOnlyThisDiagram } from './canvasColour'
import { turnCanvasGradient } from './defs/canvasGradientCommand'
import { registerAllCommands } from './defs/index'
import { commandHint, commandUnavailable } from './meta'
import { getCommand, isEnabled, runCommand } from './registry'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

beforeAll(() => {
  registerAllCommands()
})

const LINEN = '#f4f1e8'
const COAL = '#14202e'
const RUST = '#8a3b12'
const store = () => useDoc.getState()
const inner = () => Object.values(store().doc.diagrams!)[0].background
/** What the drawing says, what its diagram inside says, and what is seen. */
const colours = () => [store().doc.settings.background, inner(), backgroundOf(store().doc)]
const ticked = () => BACKGROUNDS.filter(({ id }) => getCommand(`view.background.${id}`)!.checked!()).map(({ id }) => id)

/** A linen drawing whose shed has a diagram inside, open or not, with a colour of its own or none. */
function open(own: string | undefined, inside: boolean, words: Partial<ArchDocument['settings']> = {}): void {
  const doc = createDocument('Works')
  const shed = createNode({ layerId: doc.layers[0].id, label: 'Shed' })
  store().setDocument({ ...doc, settings: { ...doc.settings, background: LINEN, ...words }, nodes: { [shed.id]: shed } })
  const id = store().createSubDiagram(shed.id, 'Inside the shed')!
  const { doc: made } = store()
  store().setDocument({ ...made, diagrams: { [id]: { ...made.diagrams![id], ...(own && { background: own }) } } })
  if (inside) store().enterDiagram(shed.id)
}

beforeEach(() => useUI.setState({ toasts: [] }))

describe('the canvas colour that a person changes is the one that is seen', () => {
  const PLACES = [
    { place: 'on the main diagram', own: COAL, inside: false, after: [RUST, COAL, RUST] },
    { place: 'inside a diagram that says none', own: undefined, inside: true, after: [RUST, undefined, RUST] },
    { place: 'inside a diagram with its own', own: COAL, inside: true, after: [LINEN, RUST, RUST] },
  ]
  it.each(PLACES)('$place, in one step that Undo takes back', ({ own, inside, after }) => {
    open(own, inside)
    const before = colours()
    setCanvasColour(RUST)
    expect([colours(), store().past.length]).toEqual([after, 1])
    store().undo()
    expect(colours()).toEqual(before)
  })

  it.each(PLACES)('$place, by a command, which is ticked by the colour that is seen', ({ own, inside, after }) => {
    open(own, inside)
    const { color, id } = BACKGROUNDS.find((preset) => preset.id === 'paper')!
    expect(ticked()).toEqual([])
    runCommand(`view.background.${id}`)
    expect(colours()).toEqual(after.map((one) => (one === RUST ? color : one)))
    expect(ticked()).toEqual([id])
  })

  it('writes the colour of the drawing under a look, which colours every diagram', () => {
    open(COAL, true, { palette: 'dark' })
    setCanvasColour(RUST)
    expect(colours()).toEqual([RUST, COAL, RUST])
  })

  it('makes no step of the colour that stands', () => {
    open(COAL, true)
    setCanvasColour(COAL)
    expect([store().past.length, store().dirty]).toEqual([0, false])
  })

  it('hands on other settings with a new colour of the diagram, for whoever keeps what it made for them', () => {
    open(COAL, true)
    const { settings } = store().doc
    setCanvasColour(RUST)
    expect(store().doc.settings).not.toBe(settings)
    expect(store().doc.settings).toEqual(settings)
    expect(settingsInside(store().doc.settings, Object.values(store().doc.diagrams!)[0]).background).toBe(RUST)
  })
})

describe('"Only this diagram"', () => {
  const ONLY = 'view.background.onlyHere'
  const said = () => useUI.getState().toasts.map((toast) => toast.message)

  it('gives the diagram the colour that is seen, so nothing changes on the stage, and the canvas colours then change it alone', () => {
    open(undefined, true)
    expect([getCommand(ONLY)!.checked!(), commandHint(ONLY)]).toEqual([false, 'Give this diagram a canvas colour of its own'])
    runCommand(ONLY)
    expect([colours(), store().past.length, getCommand(ONLY)!.checked!()]).toEqual([[LINEN, LINEN, LINEN], 1, true])
    setCanvasColour(RUST)
    expect(colours()).toEqual([LINEN, RUST, RUST])
    expect(said()).toEqual(['The canvas colour now changes this diagram alone.'])
  })

  it('takes the colour off again, and the word with it', () => {
    open(COAL, true)
    expect(commandHint(ONLY)).toBe('It takes the canvas colour of the drawing again')
    runCommand(ONLY)
    expect([colours(), 'background' in Object.values(store().doc.diagrams!)[0], store().past.length]).toEqual([[LINEN, undefined, LINEN], false, 1])
    expect(said()).toEqual(['This diagram has the canvas colour of the drawing again.'])
    store().undo()
    expect(colours()).toEqual([LINEN, COAL, COAL])
  })

  it('waits on the main diagram and under a look, and says what to do first', () => {
    open(COAL, false)
    expect([isEnabled(getCommand(ONLY)!), commandUnavailable(ONLY)]).toEqual([false, 'Go into the diagram inside a shape first'])
    for (const [palette, name] of [['dark', 'Dark'], ['neon', 'Neon']] as const) {
      open(COAL, true, { palette })
      expect([isEnabled(getCommand(ONLY)!), commandUnavailable(ONLY)]).toEqual([false, `The look ${name} colours every diagram: choose As drawn first`])
      expect(turnOnlyThisDiagram()).toBe(true)
      expect([colours()[1], store().past.length]).toEqual([COAL, 0])
    }
  })

  it('holds a gradient and a picture of the canvas back where neither would be seen', () => {
    const waits = () => ['view.background.gradient', 'view.background.picture'].map((id) => commandUnavailable(id))
    const why = 'Only this diagram is on: turn it off first'
    open(COAL, true)
    expect(waits()).toEqual([why, why])
    turnCanvasGradient()
    expect(store().past).toEqual([])
    open(COAL, false)
    expect(waits()).toEqual([undefined, undefined])
    open(undefined, true)
    expect(waits()).toEqual([undefined, undefined])
  })
})
