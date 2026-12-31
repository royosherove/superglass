// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { doc, press, resetApp, select, toasts, ui } from '../../../commands/defs/testkit'
import { getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../../../commands/registry'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { ToWorker } from './arrange.worker'
import { STOP_ARRANGING } from './besidePage'
import { mayTakeLong, planAsked } from './planAsked'
import { ARRANGE_CHANGED, arrangedToast, arrangingNow, STOPPED, TIDY_CHANGED, tidyingNow } from './sentences'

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
