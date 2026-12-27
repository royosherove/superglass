// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, refusedBecause } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { commandUnavailable } from '../commands/meta'
import { runCommand } from '../commands/registry'
import { factoryDoc, scenario as scenarioOf } from '../factory/engine/testkit'
import { ASKED_WORK_IN_RUN, runReader, useRun } from '../factory/runStore'
import type { ArchDocument } from '../model/types'
import { useTake } from '../record/takeSession'
import { useDoc } from '../store/docStore'
import { chooseShell } from '../store/shellChoice'
import { useUI } from '../store/uiStore'
import { useStory } from '../ui/factory/story/store'
import { notePlayStandsIn } from '../ui/modes/parts'
import { droppedAtOnceSaid, SHOWN_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { SEND_SAID } from './sendAsked'
import { SPEED_SAID } from './speedAsked'
import { applyAndTell } from './uiActions'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * The three verbs of a `playback` action that send one piece of work and light the route of a story, obeyed
 * on a page over the real registry of commands and the real stores: what the store of the run and the store
 * of Story hold afterwards, and what the answer says of it. Counts, and no clock but the wait for a run.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** A print shop: paper comes in, is printed, bound and stacked. One scenario sends four booklets. */
function printShop(): ArchDocument {
  const doc = factoryDoc(
    [
      { id: 'paper', label: 'Paper store', role: 'source', by: 'system', makes: 'task', every: 300, varies: 1 },
      { id: 'press', label: 'Press', by: 'person', workers: 2, takes: 200 },
      { id: 'binder', label: 'Binder', by: 'code', workers: 1, takes: 400 },
      { id: 'stack', label: 'Stack', by: 'system' },
    ],
    [
      { id: 'paperToPress', from: 'paper', to: 'press' },
      { id: 'pressToBinder', from: 'press', to: 'binder' },
      { id: 'binderToStack', from: 'binder', to: 'stack' },
    ],
  )
  const booklets = scenarioOf({ id: 's_booklets', name: 'A day of booklets', starts: [{ at: { node: 'paper' }, when: 0, count: 4, label: 'Booklets' }] })
  doc.factory = { scenarios: [booklets], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

const run = () => useRun.getState()
const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const sendOne = (): Promise<string> => ask({ type: 'playback', do: 'sendOne' })
const route = (): Promise<string> => ask({ type: 'playback', do: 'route' })
const stepOnly = (): Promise<string> => ask({ type: 'playback', do: 'stepOnly' })
/** What the page answers for an action that it did not understand. */
const NOT_UNDERSTOOD = { understood: false, did: 'not understood' }

/** The run on the stage is worked out whole, with whatever was sent into it. */
async function ready(): Promise<void> {
  for (let i = 0; i < 400 && run().status !== 'ready'; i++) await new Promise((resolve) => setTimeout(resolve, 10))
  expect(run().status).toBe('ready')
}

/** A run of the lead on the stage, whole. */
async function made(): Promise<void> {
  run().ensure()
  await ready()
}

/** How many pieces of work the run on the stage holds. */
const pieces = (): number => runReader()?.cases().length ?? 0
/** The moment at which the last piece of the run on the stage has ended. */
const lastEnd = (): number => Math.max(...(runReader()?.cases() ?? []).map((piece) => piece.ended ?? 0))

const startUi = useUI.getState()
const startRun = useRun.getState()
const startStory = useStory.getState()
const startTake = useTake.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, toasts: [], presenting: false, exporting: false, dialog: null, editing: null, gesture: null, showUI: true })
  useDoc.getState().setDocument(printShop())
  useRun.getState().unload()
  useStory.setState({ route: false })
})
afterEach(() => {
  chooseShell('full')
  notePlayStandsIn(false)
  useUI.setState(startUi, true)
  useRun.setState(startRun, true)
  useStory.setState(startStory, true)
  useTake.setState(startTake, true)
})

describe('one piece of work sent by an action', () => {
  it('goes into the run that stands: the run is old after it, and the answer says sent and names no shape', async () => {
    await made()
    const before = useDoc.getState()
    expect(await sendOne()).toBe(SEND_SAID.sent)
    expect(run().status).toBe('old')
    expect(SEND_SAID.sent).not.toMatch(/Paper|paper store/)
    expect([useDoc.getState().doc, useDoc.getState().past, useDoc.getState().revision]).toEqual([before.doc, before.past, before.revision])
  })

  it('makes a run first where none stands, and says so', async () => {
    expect(run().run).toBeNull()
    expect(await sendOne()).toBe(SEND_SAID.sentIntoNewRun)
    expect(run().status).toBe('old')
  })

  it('answers sent for a second piece while the run is still old from the first', async () => {
    await made()
    await sendOne()
    expect(await sendOne()).toBe(SEND_SAID.sent)
  })

  it('answers the sentence of the page, never done, on a drawing where no shape starts work, also when it is asked again', async () => {
    // A drawing with no shape at all: a run is made of it, and it has nowhere to send work from.
    useDoc.getState().setDocument(factoryDoc([], []))
    const answer = await sendOne()
    expect(answer.startsWith(DID.done)).toBe(false)
    expect(answer).toBe(refusedBecause(useUI.getState().toasts.at(-1)?.message ?? ''))
    expect(answer).toContain('no shape of this diagram starts work')
    expect(await sendOne()).toBe(refusedBecause(SEND_SAID.notSent))
    expect(run().status).toBe('ready')
  })

  it('says sent for each of three pieces within a quarter of a second in the simple UI, where the page tells the person a sentence of its own', async () => {
    chooseShell('lean')
    notePlayStandsIn(true)
    useUI.setState({ factoryView: 'build' })
    await made()
    const before = pieces()
    expect([await sendOne(), await sendOne(), await sendOne()]).toEqual([SEND_SAID.sent, SEND_SAID.sent, SEND_SAID.sent])
    expect(useUI.getState().toasts.at(-1)?.message).toBeDefined()
    await ready()
    expect(pieces()).toBe(before + 3)
  })

  it('is refused with the reason of the greyed command while a recorded run is open', async () => {
    await made()
    const record = run().run
    expect(record).not.toBeNull()
    run().unload()
    expect(run().load(record!)).toBe(true)
    const why = commandUnavailable('run.sendOne')
    expect(why).toBeDefined()
    expect(await sendOne()).toBe(refusedBecause(why!))
    expect(run().handed).toBe(true)
  })

  it('answers a sentence in Basic, never done', async () => {
    useUI.setState({ appMode: 'basic' })
    expect(await sendOne()).toBe(SEND_SAID.basicWork)
    expect(run().run).toBeNull()
  })

  it('is refused while a film or a picture of the stage is made, and dropped under a busy hand and over a window', async () => {
    await made()
    useUI.setState({ exporting: true })
    expect(await sendOne()).toBe(SEND_SAID.filming)
    useUI.setState({ exporting: false, editing: { type: 'node', id: 'press' } })
    expect(await sendOne()).toBe(`${DID.busy}. ${handBusySaid('typing')}`)
    useUI.setState({ editing: null })
    useUI.getState().openDialog('settings')
    expect(await sendOne()).toBe(WINDOW_STANDS_SAID)
    expect(run().status).toBe('ready')
  })

  it('is not understood beside a step, which the server refuses before any page', async () => {
    await made()
    expect((await ask({ type: 'playback', do: 'sendOne', beat: 1 })).startsWith(DID.done)).toBe(false)
    expect(run().status).toBe('ready')
  })

  it('is not understood beside a piece of work to follow: nothing is sent and nothing is followed', async () => {
    await made()
    const before = pieces()
    expect(await applyAndTell([{ type: 'playback', do: 'sendOne', follow: 'lead' }])).toEqual([NOT_UNDERSTOOD])
    expect([run().status, run().followCase, pieces()]).toEqual(['ready', null, before])
  })
})

describe('the pieces of work that a program sent into a run', () => {
  /** A run that holds as many pieces of a program as one run takes, each answered sent. Returns how many pieces it held before them. */
  async function full(): Promise<number> {
    await made()
    const before = pieces()
    for (let i = 0; i < ASKED_WORK_IN_RUN; i++) expect(await sendOne()).toBe(SEND_SAID.sent)
    return before
  }

  /** The same run, worked out whole, with its playhead at its end. */
  async function fullAtItsEnd(): Promise<void> {
    await full()
    await ready()
    run().seek(lastEnd())
    expect(run().time).toBe(lastEnd())
  }

  it('are bounded: the next is refused in one fixed sentence that says the bound, and it does not enter the run', async () => {
    const before = await full()
    expect([await sendOne(), await sendOne()]).toEqual([SEND_SAID.full, SEND_SAID.full])
    await ready()
    expect(pieces()).toBe(before + ASKED_WORK_IN_RUN)
    expect(SEND_SAID.full.startsWith(`${DID.refused}: `)).toBe(true)
    expect(SEND_SAID.full).toContain(`${ASKED_WORK_IN_RUN} pieces of work`)
    expect(SEND_SAID.full.length).toBeLessThan(200)
  })

  it('are refused in the sentence that the page of the API quotes (./neverWaitsPage.test.ts)', () => {
    expect(SEND_SAID.full).toBe('refused: 50 pieces of work that a program sent are in this run, which is the most for one run. They stay in it however it is played: tell the person that another scenario or a reload makes room.')
  })

  it('do not count the key of the person: their own command sends past the bound, and frees no room for a program', async () => {
    await full()
    await ready()
    const before = pieces()
    expect(runCommand('run.sendOne')).toBe(true)
    await ready()
    expect(pieces()).toBe(before + 1)
    expect(await sendOne()).toBe(SEND_SAID.full)
  })

  it('stay in the run wherever an action moves its playhead: at its end the next is refused, as at its start', async () => {
    await full()
    await ready()
    const before = pieces()
    await ask({ type: 'playback', do: 'seek', time: lastEnd() })
    expect(run().time).toBe(lastEnd())
    expect(await sendOne()).toBe(SEND_SAID.full)
    await ask({ type: 'playback', do: 'seek', time: 0 })
    expect(await sendOne()).toBe(SEND_SAID.full)
    await ready()
    expect(pieces()).toBe(before)
  })

  it.each<[string, object]>([
    ['played', { type: 'playback', do: 'play' }],
    ['paused', { type: 'playback', do: 'pause' }],
    ['given another speed', { type: 'playback', do: 'speed', speed: 16 }],
    ['started over', { type: 'playback', do: 'restart' }],
  ])('stay in a run that stands at its end and is %s: the next is refused', async (_act, action) => {
    await fullAtItsEnd()
    await ask(action)
    expect(await sendOne()).toBe(SEND_SAID.full)
  })

  it.each<[string, () => void]>([
    ['another scenario is taken in hand', () => useUI.getState().setScenario(useDoc.getState().addScenario({ name: 'A night of posters' }))],
    ['another drawing comes on the stage', () => useDoc.getState().setDocument(printShop())],
    ['a recorded run is opened and closed again', () => {
      const record = run().run
      expect(record !== null && run().load(record)).toBe(true)
      run().unload()
    }],
    ['what was sent by hand is taken out', () => run().clearExtra()],
  ])('are gone with their run once %s: a program sends as many again, and no more', async (_act, anew) => {
    await fullAtItsEnd()
    anew()
    for (let i = 0; i < ASKED_WORK_IN_RUN; i++) expect(await sendOne(), `piece ${i + 1}`).toMatch(/^done; /)
    expect(await sendOne()).toBe(SEND_SAID.full)
  })
})

describe('a talk and a take', () => {
  const VERBS = [{ type: 'playback', do: 'sendOne' }, { type: 'playback', do: 'route' }, { type: 'playback', do: 'stepOnly' }, { type: 'flow', do: 'burst' }]

  /** The Story view at a step, with the route lit. */
  async function told(): Promise<void> {
    useUI.setState({ factoryView: 'story' })
    run().wantPart('lead')
    await made()
    run().seekBeat(2)
    await route()
  }

  it('change nothing while the person presents: no piece is sent and the route stays, and each answer says why', async () => {
    await told()
    useUI.setState({ presenting: true })
    expect([await sendOne(), await route(), await stepOnly()]).toEqual([SHOWN_SAID.presenting, SHOWN_SAID.presenting, SHOWN_SAID.presenting])
    expect([run().status, useStory.getState().route]).toEqual(['ready', true])
  })

  it('change nothing while the person records a take', async () => {
    await told()
    useTake.setState({ phase: 'recording' })
    expect([await sendOne(), await route(), await stepOnly()]).toEqual([SHOWN_SAID.recording, SHOWN_SAID.recording, SHOWN_SAID.recording])
    expect([run().status, useStory.getState().route]).toEqual(['ready', true])
    useTake.setState({ phase: 'taken' })
    expect(await stepOnly()).toBe(SEND_SAID.stepLit)
  })

  it('drop a list that holds one of the verbs whole as it arrives, a speed beside it too; a speed alone is taken', () => {
    useUI.setState({ presenting: true })
    for (const verb of VERBS) expect(droppedAtOnceSaid([{ type: 'playback', do: 'speed', speed: 2 }, verb], 'free', false), verb.do).toBe(SHOWN_SAID.presenting)
    expect(droppedAtOnceSaid([{ type: 'playback', do: 'speed', speed: 2 }], 'free', false)).toBeNull()
    expect(droppedAtOnceSaid([{ type: 'raiseLayer', do: 'raise', layer: 'a' }], 'free', false)).toBeNull()
    useUI.setState({ presenting: false })
    useTake.setState({ phase: 'recording' })
    for (const verb of VERBS) expect(droppedAtOnceSaid([verb], 'free', false), verb.do).toBe(SHOWN_SAID.recording)
    // The hand of the person comes first, as for every such list.
    expect(droppedAtOnceSaid([VERBS[0]], 'typing', false)).toBe(`${DID.busy}. ${handBusySaid('typing')}`)
  })

  it('say why in one sentence each, short enough for the line of a chat', () => {
    for (const said of Object.values(SHOWN_SAID)) {
      expect(said.startsWith(`${DID.held}: `)).toBe(true)
      expect(said.length).toBeLessThan(200)
    }
  })
})

describe('the route of a story lit by an action', () => {
  /** The Story view with a step on the stage; `turns` counts how often the switch of the route was turned. */
  async function told(): Promise<{ turns: () => number }> {
    useUI.setState({ factoryView: 'story' })
    run().wantPart('lead')
    await made()
    run().seekBeat(2)
    let turns = 0
    let was = useStory.getState().route
    useStory.subscribe((state) => {
      if (state.route !== was) turns++
      was = state.route
    })
    return { turns: () => turns }
  }

  it('lights everything told so far, and only the step again', async () => {
    const story = await told()
    expect(await route()).toBe(SEND_SAID.routeLit)
    expect(useStory.getState().route).toBe(true)
    expect(await stepOnly()).toBe(SEND_SAID.stepLit)
    expect([useStory.getState().route, story.turns()]).toEqual([false, 2])
  })

  it('is not understood beside a step or a shape: the switch is not turned and the step stays', async () => {
    const story = await told()
    const beat = run().beat
    expect(await applyAndTell([{ type: 'playback', do: 'route', beat: 1 }])).toEqual([NOT_UNDERSTOOD])
    useStory.setState({ route: true })
    expect(await applyAndTell([{ type: 'playback', do: 'stepOnly', pick: 'press' }])).toEqual([NOT_UNDERSTOOD])
    expect([useStory.getState().route, story.turns(), run().beat, useUI.getState().selection.nodeIds]).toEqual([true, 1, beat, []])
  })

  it('has nothing to do where the switch stands as asked, and does not turn it', async () => {
    const story = await told()
    expect(await stepOnly()).toBe(SEND_SAID.stepStands)
    await route()
    expect(await route()).toBe(SEND_SAID.routeStands)
    expect([useStory.getState().route, story.turns()]).toEqual([true, 1])
  })

  it('is refused with the reason of the greyed command where no step is on the stage', async () => {
    const story = await told()
    run().restart()
    const why = commandUnavailable('story.route')
    expect(why).toBeDefined()
    expect(await route()).toBe(refusedBecause(why!))
    expect(story.turns()).toBe(0)
  })

  it.each(['build', 'simulate', 'observe'] as const)('is refused in the view %s with a sentence that names the Story view', async (view) => {
    await told()
    useUI.setState({ factoryView: view })
    expect([await route(), await stepOnly()]).toEqual([SEND_SAID.notStory, SEND_SAID.notStory])
    expect(SEND_SAID.notStory).toContain('Story view')
    expect(useStory.getState().route).toBe(false)
  })

  it('is refused in Basic, while a film is made, and dropped under a busy hand and over a window', async () => {
    const story = await told()
    useUI.setState({ appMode: 'basic' })
    expect(await route()).toBe(SEND_SAID.notStory)
    useUI.setState({ appMode: 'factory', exporting: true })
    expect(await route()).toBe(SEND_SAID.filming)
    useUI.setState({ exporting: false, editing: { type: 'node', id: 'press' } })
    expect(await route()).toBe(`${DID.busy}. ${handBusySaid('typing')}`)
    useUI.setState({ editing: null })
    useUI.getState().openDialog('settings')
    expect(await route()).toBe(WINDOW_STANDS_SAID)
    expect(story.turns()).toBe(0)
  })
})

describe('the verbs of a playback that stood', () => {
  it('answer as they answered', async () => {
    await made()
    const table: Array<[object, string]> = [
      [{ type: 'playback', do: 'play' }, DID.done],
      [{ type: 'playback', do: 'pause' }, DID.done],
      [{ type: 'playback', do: 'step' }, DID.done],
      [{ type: 'playback', do: 'back' }, DID.done],
      [{ type: 'playback', do: 'seek', beat: 1 }, DID.done],
      [{ type: 'playback', do: 'restart' }, DID.done],
      [{ type: 'playback', do: 'speed', speed: 2 }, SPEED_SAID.now(2)],
      [{ type: 'playback', do: 'allWork' }, SPEED_SAID.noneFollowed],
    ]
    for (const [action, word] of table) expect(await ask(action), JSON.stringify(action)).toBe(word)
  })

  it('answer done in Basic as before, where the three new verbs answer a sentence', async () => {
    useUI.setState({ appMode: 'basic' })
    expect(await ask({ type: 'playback', do: 'play' })).toBe(DID.done)
    expect([await sendOne(), await route(), await stepOnly()].every((word) => word.startsWith(`${DID.refused}: `))).toBe(true)
  })
})

describe('what the three verbs say', () => {
  it('is short, and says sent, not that the run stands with the piece', () => {
    const all = [SEND_SAID.sent, SEND_SAID.sentIntoNewRun, SEND_SAID.basicWork, refusedBecause(SEND_SAID.notSent), SEND_SAID.routeLit, SEND_SAID.stepLit, SEND_SAID.routeStands, SEND_SAID.stepStands, SEND_SAID.notStory, SEND_SAID.filming]
    expect(Math.max(...all.map((one) => one.length))).toBeLessThan(200)
    expect(SEND_SAID.sent).toBe('done; one piece of work was sent, and the run is worked out again with it.')
  })
})
