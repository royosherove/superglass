// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, refusedBecause } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { commandUnavailable } from '../commands/meta'
import { factoryDoc, scenario as scenarioOf } from '../factory/engine/testkit'
import { runReader, useRun } from '../factory/runStore'
import { MOVIE_SPEEDS } from '../model/movie'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useObserve } from '../ui/factory/observe/store'
import { SPEED_SAID } from './speedAsked'
import { applyAndTell } from './uiActions'

/*
 * The two verbs of a `playback` action that play nothing, obeyed on a page over the real registry of commands
 * and the real stores: what the store of the run holds afterwards, and what the answer says of it.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** A pottery: clay comes in, is thrown on a wheel and fired. One scenario sends five bowls, the other one bowl alone. */
function pottery(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'clay', label: 'Clay', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 },
      { id: 'wheel', label: 'Wheel', by: 'person', workers: 2, takes: 200 },
      { id: 'kiln', label: 'Kiln', by: 'code', workers: 1, takes: 400 },
      { id: 'shelf', label: 'Shelf', by: 'system' },
    ],
    [
      { id: 'clayToWheel', from: 'clay', to: 'wheel' },
      { id: 'wheelToKiln', from: 'wheel', to: 'kiln' },
      { id: 'kilnToShelf', from: 'kiln', to: 'shelf' },
    ],
  )
  const firing = scenarioOf({ id: 's_firing', name: 'A firing day', starts: [{ at: { node: 'clay' }, when: 0, count: 5, label: 'Bowls' }] })
  doc.factory = { scenarios: [firing], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

const run = () => useRun.getState()
const speed = (): number => run().speed
/** What the page answers to one action. */
const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const setSpeed = (asked: unknown): Promise<string> => ask({ type: 'playback', do: 'speed', speed: asked })
const letGo = (): Promise<string> => ask({ type: 'playback', do: 'allWork' })

/** A run of the part on the stage, whole. */
async function made(part: 'lead' | 'load'): Promise<void> {
  useRun.setState({ part })
  run().ensure()
  for (let i = 0; i < 400 && run().status !== 'ready'; i++) await new Promise((resolve) => setTimeout(resolve, 10))
  expect(run().status).toBe('ready')
}

/** Follows the piece of work with that number, 1 the first that entered. */
async function follow(number: number): Promise<number> {
  await ask({ type: 'playback', do: 'pause', follow: number })
  const followed = runReader()?.cases()[number - 1].case
  expect(followed).toBeDefined()
  expect(run().followCase).toBe(followed)
  return followed!
}

const startUi = useUI.getState()
const startRun = useRun.getState()
const startObserve = useObserve.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, toasts: [], presenting: false, exporting: false, dialog: null, editing: null, showUI: true })
  useDoc.getState().setDocument(pottery())
  useRun.setState({ speed: 1 })
})
afterEach(() => {
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useObserve.setState(startObserve, true)
})

describe('a speed asked of a page', () => {
  it.each(MOVIE_SPEEDS)('lays the step %s in the store, and the answer says it', async (step) => {
    useRun.setState({ speed: step === 2 ? 4 : 2 })
    expect(await setSpeed(step)).toBe(SPEED_SAID.now(step))
    expect(speed()).toBe(step)
  })

  it('says the speed that the store holds, by its number', () => {
    expect(SPEED_SAID.now(0.25)).toBe('done; the scenario plays at 0.25× now.')
    expect(SPEED_SAID.stands(16)).toBe('nothing to do; the scenario plays at 16× already.')
  })

  it('goes faster six times from the slowest and is refused the seventh time, in the words of the command', async () => {
    useRun.setState({ speed: MOVIE_SPEEDS[0] })
    const answers: string[] = []
    for (let press = 0; press < 7; press++) answers.push(await setSpeed('faster'))
    expect(answers.slice(0, 6)).toEqual(MOVIE_SPEEDS.slice(1).map((step) => SPEED_SAID.now(step)))
    const fastest = commandUnavailable('run.faster')
    expect(fastest).toBeTypeOf('string')
    expect(answers[6]).toBe(refusedBecause(fastest!))
    expect(speed()).toBe(16)
  })

  it('goes slower one step, and is refused at the slowest in the words of the command', async () => {
    useRun.setState({ speed: 0.5 })
    expect(await setSpeed('slower')).toBe(SPEED_SAID.now(0.25))
    expect(await setSpeed('slower')).toBe(refusedBecause(commandUnavailable('run.slower')!))
    expect(speed()).toBe(0.25)
  })

  it('has nothing to do where the same number is asked twice', async () => {
    expect(await setSpeed(8)).toBe(SPEED_SAID.now(8))
    expect(await setSpeed(8)).toBe(SPEED_SAID.stands(8))
    expect(speed()).toBe(8)
  })

  it('is refused in Basic with where the speed of the data flow is set, and the store is not moved', async () => {
    useUI.setState({ appMode: 'basic' })
    const answers = [await setSpeed(4), await setSpeed('faster')]
    expect(answers).toEqual([SPEED_SAID.basic, SPEED_SAID.basic])
    expect(SPEED_SAID.basic).toContain('"setSettings"')
    expect(speed()).toBe(1)
  })

  it('is refused while a film or a picture of the stage is made, and the store is not moved', async () => {
    useUI.setState({ exporting: true })
    const answers = [await setSpeed(4), await setSpeed('slower')]
    expect(answers).toEqual([SPEED_SAID.filming, SPEED_SAID.filming])
    expect(speed()).toBe(1)
  })

  it('changes nothing where the page is handed a speed that the reader would refuse', async () => {
    const handed: object[] = [3, 0, 2.0000001, '2', [2], 'fast', null].map((asked) => ({ type: 'playback', do: 'speed', speed: asked }))
    handed.push({ type: 'playback', do: 'speed' }, { type: 'playback', do: 'play', speed: 4 }, { type: 'playback', do: 'speed', speed: 4, beat: 2 }, { type: 'playback', do: 'allWork', follow: 'lead' })
    const answers = await applyAndTell(handed)
    expect(answers.filter((answer) => !answer.understood)).toHaveLength(handed.length)
    expect(speed()).toBe(1)
    expect(run().playing).toBe(false)
    expect(run().run).toBeNull()
  })

  it('is not done while a window of the person stands: the answer is that of a busy hand', async () => {
    useUI.setState({ dialog: 'settings' })
    const [answer] = await applyAndTell([{ type: 'playback', do: 'speed', speed: 4 }], { free: true, was: 'free' })
    expect(answer.did.startsWith(DID.busy)).toBe(true)
    expect(speed()).toBe(1)
  })
})

describe('a piece of work let go on a page', () => {
  it('in Observe: none is followed, the list shows all work and keeps its place', async () => {
    await made('load')
    useUI.setState({ factoryView: 'observe' })
    const third = await follow(3)
    expect(await letGo()).toBe(SPEED_SAID.letGoInObserve)
    expect(run().followCase).toBeNull()
    expect(useObserve.getState().scope).toBe('all')
    expect(useObserve.getState().picked?.case).toBe(third)
  })

  it('in Simulate: the store lets go', async () => {
    await made('load')
    await follow(2)
    expect(await letGo()).toBe(SPEED_SAID.letGo)
    expect(run().followCase).toBeNull()
  })

  it('has nothing to do where none is followed: in Observe with the sentence of its command', async () => {
    await made('load')
    expect(await letGo()).toBe(SPEED_SAID.noneFollowed)
    useUI.setState({ factoryView: 'observe' })
    useObserve.setState({ scope: 'all' })
    const why = commandUnavailable('observe.allWork')
    expect(why).toBeTypeOf('string')
    expect(await letGo()).toBe(`${DID.nothing}; ${why}`)
  })

  it('in Observe with no run yet: the refusal with the reason of the command', async () => {
    useUI.setState({ factoryView: 'observe' })
    const why = commandUnavailable('observe.allWork')
    expect(why).toBeTypeOf('string')
    expect(await letGo()).toBe(refusedBecause(why!))
  })

  it('in Observe, a run of one piece of work that is followed: refused with the reason of the command, and it is followed still', async () => {
    await made('lead')
    useUI.setState({ factoryView: 'observe' })
    const only = await follow(1)
    expect(runReader()?.cases()).toHaveLength(1)
    const answer = await letGo()
    expect(answer).toBe(refusedBecause(commandUnavailable('observe.allWork')!))
    expect(answer.startsWith(DID.done)).toBe(false)
    expect(run().followCase).toBe(only)
  })

  it('is refused in Basic', async () => {
    useUI.setState({ appMode: 'basic' })
    expect(await letGo()).toBe(SPEED_SAID.basicWork)
  })
})
