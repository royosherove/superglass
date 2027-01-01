// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { doc, press, resetApp, select, toasts, ui } from '../../../commands/defs/testkit'
import { getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../../../commands/registry'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { startShell } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome } from '../../chrome/leanStands'
import type { ToWorker } from './arrange.worker'
import { STOP_ARRANGING } from './besidePage'
import { mayTakeLong, planAsked } from './planAsked'
import { ARRANGE_CHANGED, ARRANGE_LEFT, arrangedToast, arrangingNow, STOPPED, stoppedByUndo, TIDY_CHANGED, TIDY_LEFT, tidyingNow } from './sentences'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
/** The stage of the page: these tests have none, and say when a person looks at one. */
const stage = vi.hoisted(() => ({ shown: true }))
vi.mock('../../../scene/bridge', async (original) => ({ ...(await original<typeof import('../../../scene/bridge')>()), stageOnPage: () => (stage.shown ? {} : null) }))

/** The workers that were made, each with what it was sent. It answers when a test says so. */
class StandIn extends EventTarget {
  static made: StandIn[] = []
  sent: ToWorker | null = null
  ended = false
  constructor() {
    super()
    StandIn.made.push(this)
  }
  postMessage(message: ToWorker): void {
    // As a real one is handed it: a copy.
    this.sent = structuredClone(message)
  }
  terminate(): void {
    this.ended = true
  }
  answer(): void {
    this.dispatchEvent(new MessageEvent('message', { data: structuredClone(planAsked(this.sent!.asked)) }))
  }
}

const RIGHT = 'arrange.shapes.right'
const DOWN = 'arrange.shapes.down'
const TIDY = 'arrange.tidyConnectors'
const SHAPES = 16

/** A bakery whose ovens stand in a heap, each handing on to the next and to one further on. */
function bakery(shapes = SHAPES): ArchDocument {
  const drawing = createDocument('Bakery')
  const layerId = drawing.layers[0].id
  for (let n = 0; n < shapes; n++) drawing.nodes[`oven${n}`] = createNode({ id: `oven${n}`, kind: 'box', layerId, label: `Oven ${n}`, x: ((n * 7) % 5) * 220, z: ((n * 3) % 4) * 200 })
  for (let n = 0; n < shapes; n++) for (const on of [1, 3]) if (n + on < shapes) drawing.edges[`e${n}-${on}`] = createEdge({ id: `e${n}-${on}`, source: `oven${n}`, target: `oven${n + on}` })
  return drawing
}

const steps = () => useDoc.getState().past.length
const places = () => Object.values(doc().nodes).map(({ id, position }) => [id, position.x, position.z])
const line = () => ui().toasts.find(({ message }) => message.endsWith('…'))
const worker = () => StandIn.made[StandIn.made.length - 1]

let uninstall = () => {}
beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => {
  uninstall()
  vi.unstubAllGlobals()
})
beforeEach(() => {
  // A plan that a test left under way is over before the next begins.
  if (isEnabled(getCommand(STOP_ARRANGING)!)) runCommand(STOP_ARRANGING)
  resetApp()
  useDoc.getState().setDocument(bakery())
  useUI.setState({ toasts: [], gesture: null })
  stage.shown = true
  StandIn.made = []
  vi.stubGlobal('Worker', StandIn)
})
afterEach(() => {
  startShell(null)
  asWhereNoFolderCame()
})

describe('a large drawing that is arranged', () => {
  it('stays as it is while a worker plans, and a line says how many shapes are arranged', () => {
    const was = doc()
    runCommand(RIGHT)

    expect(doc()).toBe(was)
    expect(line()).toMatchObject({ message: 'Arranging 16 shapes…', action: STOP_ARRANGING })
    expect(StandIn.made).toHaveLength(1)
  })

  it('is written in one step of Undo when the plan is there, as the plan of the page has it', () => {
    const drawing = structuredClone(doc())
    stage.shown = false
    runCommand(RIGHT)
    const atOnce = structuredClone([doc().nodes, doc().edges])
    useDoc.getState().setDocument(drawing)
    useUI.setState({ toasts: [] })
    stage.shown = true
    const before = steps()

    runCommand(RIGHT)
    worker().answer()

    expect([doc().nodes, doc().edges]).toEqual(atOnce)
    expect(steps()).toBe(before + 1)
    expect(line()).toBeUndefined()
    expect(toasts()[0]).toBe(arrangedToast(SHAPES, 1, 'right', shortcutLabel('edit.undo')))
    expect(worker().ended).toBe(true)
  })

  it.each([
    ['the button of the line', () => void runCommand(STOP_ARRANGING)],
    ['Esc', () => void press('Escape')],
  ])('is left as it was by %s', (_, stop) => {
    const was = doc()
    runCommand(RIGHT)
    stop()

    expect(worker().ended).toBe(true)
    expect(toasts()).toEqual([STOPPED])
    expect(doc()).toBe(was)
    expect(isEnabled(getCommand(STOP_ARRANGING)!)).toBe(false)
  })

  it('keeps its selection at the Esc that stops the plan', () => {
    select(['oven1', 'oven2', 'oven3', 'oven4', 'oven5', 'oven6'])
    runCommand(RIGHT)
    press('Escape')
    expect(ui().selection.nodeIds).toHaveLength(6)
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('leaves Esc to the tool in hand first', () => {
    runCommand(RIGHT)
    ui().setTool('hand')
    press('Escape')
    expect(ui().tool).toBe('select')
    expect(line()).toBeDefined()
  })

  it('is not written over a change that came meanwhile, and the line says so', () => {
    runCommand(RIGHT)
    useDoc.getState().apply((draft) => void (draft.nodes.oven3.position.x += 40))
    const changed = doc()

    expect(toasts()).toEqual([ARRANGE_CHANGED])
    expect(worker().ended).toBe(true)
    expect(doc()).toBe(changed)
  })

  it('is written all the same where only its name changed', () => {
    runCommand(RIGHT)
    useDoc.getState().apply((draft) => void (draft.name = 'Bakery by the river'))
    const was = places()
    worker().answer()

    expect(places()).not.toEqual(was)
    expect(doc().name).toBe('Bakery by the river')
  })

  it('goes on at the same press again, and starts anew at another', () => {
    runCommand(RIGHT)
    runCommand(RIGHT)
    expect(StandIn.made).toHaveLength(1)

    runCommand(DOWN)
    expect(StandIn.made.map(({ ended }) => ended)).toEqual([true, false])
    expect(toasts()).toEqual([arrangingNow(SHAPES)])
  })

  it.each([
    ['anew in the simple UI, where another message may have its place', 'lean', 1],
    ['as the one pop-up that it is in the full UI', 'full', 0],
  ] as const)('says its line again at the same press, %s', (_, shell, newer) => {
    startShell(shell)
    folderHasCome()
    runCommand(RIGHT)
    const first = line()!.id
    runCommand(RIGHT)
    expect(toasts()).toEqual([arrangingNow(SHAPES)])
    expect([line()!.id - first, line()!.action]).toEqual([newer, STOP_ARRANGING])
  })

  it('is not moved under a hand: the plan is written once the gesture is over', () => {
    const was = doc()
    runCommand(RIGHT)
    ui().setGesture('orbit')
    worker().answer()
    expect(doc()).toBe(was)
    ui().setGesture(null)
    expect(doc()).not.toBe(was)
  })
})

describe('Undo while a plan is under way', () => {
  const rename = (name: string) => useDoc.getState().apply((draft) => void (draft.nodes.oven3.label = name))

  it.each([
    ['its keys', () => void press('Mod+Z')],
    ['the command, as the menu and the buttons run it', () => void runCommand('edit.undo')],
  ])('by %s stops the plan and takes nothing back; the next one takes the last change back', (_, undo) => {
    rename('Pay desk')
    const was = doc()
    runCommand(RIGHT)
    undo()

    expect(worker().ended).toBe(true)
    expect(toasts()).toEqual([stoppedByUndo(shortcutLabel('edit.undo'))])
    expect(doc()).toBe(was)
    undo()
    expect(doc().nodes.oven3.label).toBe('Oven 3')
  })

  it.each([
    ['the next undo', () => void press('Mod+Z')],
    ['a change', () => rename('Till')],
    ['a redo', () => void press('Shift+Mod+Z')],
  ])('says that the next one takes the last change back until %s, and leaves what else is said', (_, step) => {
    rename('Pay desk')
    rename('Counter')
    press('Mod+Z')
    runCommand(RIGHT)
    press('Mod+Z')
    const says = stoppedByUndo(shortcutLabel('edit.undo'))
    ui().toast('The bakery is open.')
    select(['oven1'])
    expect(toasts()).toEqual([says, 'The bakery is open.'])

    step()
    expect(toasts()).toEqual(['The bakery is open.'])
  })

  it('can run where there is no change to take back, and only while the plan is under way', () => {
    const undo = () => isEnabled(getCommand('edit.undo')!)
    expect(undo()).toBe(false)
    runCommand(RIGHT)
    expect(undo()).toBe(true)
    press('Mod+Z')
    expect(toasts()).toEqual([STOPPED])
    expect(undo()).toBe(false)
  })

  it('leaves Redo what it is: the change comes back, and the plan of the drawing before it is let go', () => {
    rename('Pay desk')
    press('Mod+Z')
    runCommand(RIGHT)
    press('Shift+Mod+Z')
    expect(doc().nodes.oven3.label).toBe('Pay desk')
    expect(toasts()).toEqual([ARRANGE_CHANGED])
  })
})

describe('a drawing that is left while a plan of it is under way', () => {
  /** Another drawing comes to the front, and the page has done all that it does of itself. */
  const open = async (drawing: ArchDocument): Promise<void> => {
    useDoc.getState().setDocument(drawing)
    await new Promise((done) => setTimeout(done, 0))
  }

  it('ends the plan and says so, and says it once more when it is back', async () => {
    const left = doc()
    runCommand(RIGHT)
    await open(createDocument('Another'))
    expect(worker().ended).toBe(true)
    expect(toasts()).toEqual([ARRANGE_LEFT])

    useUI.setState({ toasts: [] })
    await open(createDocument('A third'))
    expect(toasts()).toEqual([])
    await open(left)
    expect(toasts()).toEqual([ARRANGE_LEFT])

    useUI.setState({ toasts: [] })
    await open(createDocument('Another'))
    await open(left)
    expect(toasts()).toEqual([])
  })

  it('has a sentence of its own for each of two drawings that were left', async () => {
    const shapes = doc()
    runCommand(RIGHT)
    const connectors = bakery(24)
    await open(connectors)
    runCommand(TIDY)
    useUI.setState({ toasts: [] })
    await open(createDocument('Another'))
    expect(toasts()).toEqual([TIDY_LEFT])
    useUI.setState({ toasts: [] })
    await open(shapes)
    expect(toasts()).toEqual([ARRANGE_LEFT])
    useUI.setState({ toasts: [] })
    await open(connectors)
    expect(toasts()).toEqual([TIDY_LEFT])
  })
})

describe('the connectors of a large drawing', () => {
  // 45 connectors: more than a tidy in the press takes.
  const wide = () => useDoc.getState().setDocument(bakery(24))

  it('are tidied beside the page too', () => {
    wide()
    runCommand(TIDY)
    expect(toasts()).toEqual([tidyingNow(44)])
    useDoc.getState().apply((draft) => void delete draft.edges['e0-1'])
    expect(toasts()).toEqual([TIDY_CHANGED])
  })
})

describe('where no worker plans', () => {
  const reckoned = () => vi.waitFor(() => expect(line()).toBeUndefined(), 20_000)

  it.each([
    ['none can be made', () => vi.stubGlobal('Worker', class { constructor() { throw new Error('not from a file') } }), () => {}],
    ['it ends with an error', () => {}, () => worker().dispatchEvent(new Event('error'))],
  ])('because %s, the line stands before the page plans', async (_, before, after) => {
    before()
    const was = doc()
    runCommand(RIGHT)
    after()
    expect(line()?.message).toBe(arrangingNow(SHAPES))
    expect(doc()).toBe(was)

    await reckoned()
    expect(doc()).not.toBe(was)
    expect(toasts()[0]).toContain('Arranged 16 shapes')
  })

  it('a small drawing is arranged in the press, and so is any with no stage to look at', () => {
    useDoc.getState().setDocument(bakery(6))
    let was = doc()
    runCommand(RIGHT)
    expect(doc()).not.toBe(was)

    useDoc.getState().setDocument(bakery())
    stage.shown = false
    was = doc()
    runCommand(RIGHT)
    expect(doc()).not.toBe(was)
    expect(StandIn.made).toEqual([])
  })
})

describe('whether a plan may take long', () => {
  it('is told by the shapes that may move and by what the drawing holds', () => {
    const large = bakery()
    const all = { direction: 'right', selection: null, movable: new Set(Object.keys(large.nodes)), reach: new Set(Object.keys(large.edges)) } as const
    const asks = (request: object) => mayTakeLong({ of: 'arrangement', doc: large, request: { ...all, ...request }, instead: null })

    expect(asks({})).toBe(true)
    expect(asks({ selection: ['oven1', 'oven2'] })).toBe(false)
    expect(asks({ movable: new Set(['oven1']) })).toBe(false)
    expect(mayTakeLong({ of: 'tidy', doc: large, ids: ['e0-1'], whole: true })).toBe(false)
  })
})
