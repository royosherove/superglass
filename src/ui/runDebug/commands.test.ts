// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { press, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { FACTORY_ONLY } from '../../commands/interface'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { chordConflicts, getCommand, installHotkeys, isEnabled, onCommandRan, runCommand } from '../../commands/registry'
import { runBeats, runReader, useRun } from '../../factory'
import { runStandsAtStop } from '../../factory/breakStop'
import { doorway, neverComes } from '../../factory/engine/testcases'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { runInternals, showDiagram } from '../../factory/runStore'
import { DEFAULT_FACTORY_DOC } from '../../model/factory'
import type { ArchDocument, StationId } from '../../model/types'
import { stopFor } from '../../runDebug/moves'
import type { Move } from '../../runDebug/moves'
import type { Stop } from '../../runDebug/stops'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { putCardAway, setBreakpoints, useRunDebug } from '../../store/runDebug'
import { installBreakStops } from '../breakpoints/onStop'
import { A_PICTURE_PLAYS_IN_STORY } from '../factory/picture/words'
import { POV, STEP_BACK, STEP_CARD, STEP_INTO, STEP_OUT, STEP_OVER } from './ids'
import { setCardOpen } from './open'
import { unsay, useSaid } from './said'
import { cardOnStage } from './shown'
import { steppingNow } from './step'
import { beginsHere, CARD_AWAY_TITLE, CARD_TITLE, isDone, NO_PIECE, NOTHING_TO_STEP_OUT_OF, playFirst, runEndsHere, STEP_HINTS, STEP_TITLES, storyDoesNotTell } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
// The stage cannot travel in a page with no scene: the diagram a step asks for is what is held here.
vi.mock('../../factory/runStore', async (original) => ({ ...(await original<typeof import('../../factory/runStore')>()), showDiagram: vi.fn() }))

/**
 * The commands that step a piece of work on the real registry, with every command
 * of the app beside them, on the engine's "doorway": Changes, then Build and Build again, which hold one
 * diagram (Start, Compile for 40 s, Test for 20 s), then Shipped.
 */

const STEPS: Readonly<Record<Move, string>> = { over: STEP_OVER, into: STEP_INTO, out: STEP_OUT, back: STEP_BACK }
const run = () => useRun.getState()
const enabled = (id: string): boolean => isEnabled(getCommand(id)!)
const asked = vi.mocked(showDiagram)
/** The diagram the last step asked the stage for. */
const diagramAsked = (): StationId | undefined => asked.mock.calls.at(-1)?.[0]

/** The doorway with one piece of work, told in three steps that never go into a shape. */
function toldDoorway(): ArchDocument {
  const drawing = theDoorway()
  const told = scenario({ id: 's_told', name: 'One change', steps: [{ id: 's1', hops: [{ edge: 'd1' }], say: 'A change is built.' }, { id: 's2', hops: [{ edge: 'd2' }], say: 'It is built again.' }, { id: 's3', hops: [{ edge: 'd3' }], say: 'It ships.' }] })
  drawing.factory = { scenarios: [told], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  return drawing
}

function theDoorway(): ArchDocument {
  const spec = doorway()
  return factoryDoc(spec.shapes, spec.connectors, spec.inner)
}

function open(view: 'build' | 'story' | 'simulate', drawing: ArchDocument = theDoorway()): void {
  resetApp(drawing)
  // A stage, as far as "bring a shape into view" asks for one.
  bridge.store = { getState: () => ({ invalidate: () => {} }) } as unknown as typeof bridge.store
  ui().setFactoryView(view)
  run().wantPart(view === 'simulate' ? 'load' : 'lead')
  run().ensure()
}

/** The stop a move goes to from where the run stands, by the one place a move is decided. */
function next(move: Move): Stop | null {
  const now = steppingNow()
  return now ? stopFor(move, now.stops, now.place) : null
}

let uninstall: () => void

beforeAll(async () => {
  await registerEveryCommand()
  installBreakStops()
  uninstall = installHotkeys(window)
}, 240_000)
afterAll(() => uninstall())

beforeEach(() => {
  asked.mockClear()
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, cardAway: false })
  // Opened to its three lines: there the card itself says what is said about a step.
  setCardOpen(true)
  unsay()
})
afterEach(() => {
  bridge.store = null
  run().follow(null)
})

describe('a step, in a run that goes in time', () => {
  beforeEach(() => {
    open('simulate')
    run().follow(0, { camera: false })
  })

  it.each(['over', 'into', 'out', 'back'] as const)('Step %s puts the playhead at the stop the one rule answers, asks the stage for its diagram and writes the stop', (move) => {
    // From the first shape inside Build, where every move has somewhere to go.
    runCommand(STEP_INTO)
    expect(useRunDebug.getState().stopped?.station).toBe('first/build')
    const stop = next(move)
    expect(stop).not.toBeNull()
    runCommand(STEPS[move])
    expect(run().time).toBe(stop!.at)
    expect(diagramAsked()).toBe(stop!.scope)
    expect(useRunDebug.getState().stopped).toMatchObject({ station: stop!.station, scope: stop!.scope, time: stop!.at, beat: null, case: 0, why: 'step' })
    expect(runStandsAtStop()).toBe(true)
    expect(run().playing).toBe(false)
  })

  it('walks the doorway as a debugger walks code: over passes what is inside, into goes in, out comes out, back goes one shape back', () => {
    const at = (): string => `${useRunDebug.getState().stopped?.station} in “${diagramAsked() ?? ''}”`
    // The run opens with the change at Build already: the first stop is at the playhead.
    runCommand(STEP_INTO)
    expect(at()).toBe('first/build in “first”')
    runCommand(STEP_INTO)
    expect(at()).toBe('first/test in “first”')
    runCommand(STEP_OUT)
    expect(at()).toBe('second in “”')
    runCommand(STEP_BACK)
    expect(at()).toBe('first in “”')
    runCommand(STEP_OVER)
    expect(at()).toBe('second in “”')
    runCommand(STEP_OVER)
    expect(at()).toBe('ok in “”')
  })

  it('of two fast presses of Step into the stage is asked for the second’s diagram: the second step is taken from where the first asked to go', () => {
    runCommand(STEP_INTO)
    runCommand(STEP_INTO)
    expect(useRunDebug.getState().stopped?.station).toBe('first/test')
    expect(asked.mock.calls.map(([scope]) => scope).slice(-2)).toEqual(['first', 'first'])
  })

  it('pauses a run that plays', () => {
    run().play()
    expect(run().playing).toBe(true)
    runCommand(STEP_OVER)
    expect(run().playing).toBe(false)
  })

  it('says no “Paused at …”, and is no stop’s own taking of a piece: the breakpoints’ reader acts for a breakpoint alone', () => {
    setBreakpoints(useDoc.getState().doc, ['second'], true)
    runCommand(STEP_OVER)
    expect(useRunDebug.getState().stopped?.station).toBe('second')
    expect(useRunDebug.getState().stopped?.why).toBe('step')
    expect(toasts().filter((message) => /^(Paused at|Passed|Ended at|Work begins at) /.test(message))).toEqual([])
    expect(useRunDebug.getState().byStop).toBeNull()
  })

  it('brings the stop’s shape into view by the least move where the camera is the person’s, and leaves a held camera to its hold', () => {
    const camera = bridge.camera as unknown as { calls: unknown[] }
    runCommand(STEP_OVER)
    expect(camera.calls).toContainEqual(['fit', ['second'], { least: true }])
    expect(run().cameraHeld).toBe(false)
    camera.calls.length = 0
    run().holdCamera(true)
    runCommand(STEP_OVER)
    expect(camera.calls.filter((call) => Array.isArray(call) && call[0] === 'fit')).toEqual([])
  })

  it('leaves the run’s own step keys as they are: ’ and ; ask the record for its next thing', () => {
    const nextStop = vi.spyOn(runReader()!, 'nextStop')
    press("'")
    press(';')
    expect(nextStop.mock.calls.map((call) => call[1])).toEqual([1, -1])
    // And "the run stands at a stop" is false by itself once they moved the playhead.
    runCommand(STEP_OVER)
    press("'")
    expect(runStandsAtStop()).toBe(false)
  })
})

describe('a step with no piece of work in hand', () => {
  it('takes one in hand first, by “run.follow” and its own choice, then steps it', () => {
    open('simulate')
    const ran: string[] = []
    const stop = onCommandRan((id) => ran.push(id))
    expect(run().followCase).toBeNull()
    runCommand(STEP_OVER)
    stop()
    expect(ran).toEqual(['run.follow', STEP_OVER])
    expect(run().followCase).not.toBeNull()
    expect(useRunDebug.getState().stopped).toMatchObject({ case: run().followCase, why: 'step' })
  })

  it('in Build and Story steps the scenario’s own piece, which nobody has to take in hand', () => {
    open('build')
    expect(run().followCase).toBeNull()
    runCommand(STEP_OVER)
    expect(run().followCase).toBeNull()
    expect(run().beat).toBe(0)
  })
})

describe('what cannot be done says why, to the command, the button and the list of commands alike', () => {
  const says = (id: string): string | undefined => (enabled(id) ? undefined : commandUnavailable(id))

  it('with no run: “Play a run first: press Space”', () => {
    resetApp(theDoorway())
    for (const id of [STEP_OVER, STEP_INTO, STEP_OUT, STEP_BACK, STEP_CARD, POV]) expect(says(id), id).toBe(playFirst('Space'))
    expect(playFirst('Space')).toBe('Play a run first: press Space')
  })

  it('with no run on a drawing marked as a picture: Step over and Step into are not grey, as Next step is; the others say where its stories play, with no key of Play', () => {
    resetApp(theDoorway())
    useDoc.getState().updateFactory({ picture: true })
    for (const id of [STEP_OVER, STEP_INTO]) expect(says(id), id).toBeUndefined()
    for (const id of [STEP_OUT, STEP_BACK, STEP_CARD, POV]) expect(says(id), id).toBe(A_PICTURE_PLAYS_IN_STORY)
    useDoc.getState().updateFactory({ picture: false })
    expect(says(STEP_OVER)).toBe(playFirst('Space'))
  })

  it('a press of Step over or Step into on such a drawing makes no run and says once, in one message, where its stories play', () => {
    resetApp(theDoorway())
    useDoc.getState().updateFactory({ picture: true })
    for (const id of [STEP_OVER, STEP_INTO, STEP_OVER]) runCommand(id)
    expect(run().run).toBeNull()
    expect(toasts()).toEqual([`${A_PICTURE_PLAYS_IN_STORY}.`])
  })

  it('Step out on the main diagram: there is nothing to step out of', () => {
    open('simulate')
    run().follow(0, { camera: false })
    expect(says(STEP_OUT)).toBe(NOTHING_TO_STEP_OUT_OF)
    runCommand(STEP_INTO)
    expect(says(STEP_OUT)).toBeUndefined()
  })

  it('Step back at the first stop: “This is where task 1 begins”', () => {
    open('simulate')
    run().follow(0, { camera: false })
    expect(says(STEP_BACK)).toBe(beginsHere('task 1'))
    expect(beginsHere('task 1')).toBe('This is where task 1 begins')
  })

  it('Step over and Step into after the last stop of a piece that has ended: it is done', () => {
    open('simulate')
    run().follow(0, { camera: false })
    for (let presses = 0; presses < 40 && enabled(STEP_OVER); presses++) runCommand(STEP_OVER)
    expect(says(STEP_OVER)).toBe(isDone('Task 1'))
    expect(says(STEP_INTO)).toBe('Task 1 is done: nothing more happens to it')
    // No jump back to the start: the playhead stays at the end.
    const at = run().time
    runCommand(STEP_OVER)
    expect(run().time).toBe(at)
  })

  it('after the last stop of a piece that is still open where the record stops: “The run ends here: … is still at …”', () => {
    const stalled = neverComes()
    const drawing = factoryDoc(stalled.shapes, stalled.connectors)
    drawing.factory = { scenarios: [scenario({ id: 's_stalled', name: 'Audit is away', ...stalled.scenario })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
    open('simulate', drawing)
    run().follow(0, { camera: false })
    for (let presses = 0; presses < 40 && enabled(STEP_OVER); presses++) runCommand(STEP_OVER)
    expect(says(STEP_OVER)).toBe(runEndsHere('pull request 1', 'Join'))
  })

  it('in Story, Step into at a shape whose diagram the story does not tell says so; Step over goes on', () => {
    open('story', toldDoorway())
    runCommand(STEP_OVER)
    expect(run().beat).toBe(0)
    expect(says(STEP_INTO)).toBe(storyDoesNotTell('Build'))
    expect(says(STEP_OVER)).toBeUndefined()
  })

  it('in Build the same press takes the scenario’s own piece in hand: its steps become its hops, it goes in, and says how to have the story’s steps back', () => {
    open('build', toldDoorway())
    runCommand(STEP_OVER)
    expect(runBeats()).toHaveLength(3)
    expect(says(STEP_INTO)).toBeUndefined()
    runCommand(STEP_INTO)
    expect(run().followCase).toBe(0)
    expect(runBeats().length).toBeGreaterThan(3)
    expect(runBeats()[run().beat]?.scope).toBe('first')
    // The first shape inside that the work stands at, not one further in: the playhead stood on the hop that brought it to Build.
    expect(steppingNow()?.stops[run().beat]?.station).toBe('first/build')
    // The card is on the stage with the step: it says so itself, and no message of the app lies on it.
    expect(useSaid.getState().said).toBe('Stepping task 1 through every hop now, inside Build too. “Back to the start” gives the scenario’s own steps back.')
    expect(toasts().some((message) => message.startsWith('Stepping '))).toBe(false)
    runCommand('run.restart')
    expect(run().followCase).toBeNull()
    expect(runBeats()).toHaveLength(3)
  })

  it('with the card put away the same is said as a message of the app', () => {
    open('build', toldDoorway())
    runCommand(STEP_OVER)
    putCardAway(true)
    runCommand(STEP_INTO)
    expect(useSaid.getState().said).toBeNull()
    expect(toasts().some((message) => message.includes('“Back to the start” gives the scenario’s own steps back.'))).toBe(true)
  })

  it('with the card folded, as it comes, the same is said as a message of the app', () => {
    setCardOpen(false)
    open('build', toldDoorway())
    runCommand(STEP_OVER)
    runCommand(STEP_INTO)
    expect(useSaid.getState().said).toBeNull()
    expect(toasts().some((message) => message.includes('“Back to the start” gives the scenario’s own steps back.'))).toBe(true)
  })

  it('in Build, at a step that is told at the shape after the work arrived there, the press goes into that same shape', () => {
    const drawing = toldDoorway()
    // A caption that moves nothing: it is told at Build still, at the moment the work leaves it.
    drawing.factory!.scenarios[0].steps!.splice(1, 0, { id: 's1b', hops: [], say: 'It compiles, then it is tested.' })
    open('build', drawing)
    runCommand(STEP_OVER)
    runCommand(STEP_OVER)
    expect(steppingNow()?.stops[run().beat]?.station).toBe('first')
    expect(run().time).toBeGreaterThan(runBeats()[0].start)
    runCommand(STEP_INTO)
    expect(run().followCase).toBe(0)
    expect(runBeats()[run().beat]?.scope).toBe('first')
    expect(steppingNow()?.stops[run().beat]?.station).toBe('first/build')
  })

  it('a run of a tour has no piece of work to step', () => {
    const drawing = theDoorway()
    drawing.factory = { scenarios: [scenario({ id: 's_tour', name: 'A tour', starts: [], steps: [{ id: 't1', hops: [], say: 'This is where changes come in.' }] })], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
    open('story', drawing)
    run().stepForward()
    expect(says(STEP_OVER)).toBe(NO_PIECE)
  })

  it('belongs to AI factory: in Basic each is greyed and says where it belongs', () => {
    open('simulate')
    ui().setAppMode('basic')
    for (const id of [STEP_OVER, STEP_INTO, STEP_OUT, STEP_BACK, STEP_CARD, POV]) expect(says(id), id).toBe(FACTORY_ONLY)
  })
})

describe('a step forward is seen, in a run that goes in steps', () => {
  beforeEach(() => open('build', toldDoorway()))

  it('forward plays the step’s own glide: the work is seen travelling in', () => {
    runCommand(STEP_OVER)
    expect([run().beat, runInternals.head.progress]).toEqual([0, 0])
    runCommand(STEP_OVER)
    expect([run().beat, runInternals.head.progress]).toEqual([1, 0])
  })

  it('back lands at once, as the step stood when everything of it had arrived', () => {
    runCommand(STEP_OVER)
    runCommand(STEP_OVER)
    runCommand(STEP_BACK)
    expect([run().beat, runInternals.head.progress]).toEqual([0, 1])
  })

  it('with less motion asked every step lands at once', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    runCommand(STEP_OVER)
    expect([run().beat, runInternals.head.progress]).toEqual([0, 1])
    vi.unstubAllGlobals()
  })
})

describe('the keys', () => {
  beforeEach(() => {
    open('simulate')
    run().follow(0, { camera: false })
  })

  it.each(['F8', 'Alt+.'])('%s steps over, and the key is taken from the browser', (chord) => {
    expect(press(chord).defaultPrevented).toBe(true)
    expect(useRunDebug.getState().stopped?.station).toBe('second')
  })

  it.each(['F7', 'Alt+Shift+.'])('%s steps into, and the key is taken from the browser (F7 is its caret question)', (chord) => {
    expect(press(chord).defaultPrevented).toBe(true)
    expect(useRunDebug.getState().stopped?.station).toBe('first/build')
  })

  it.each(['Shift+F8', 'Alt+Shift+,'])('%s steps out', (chord) => {
    press('F7')
    expect(press(chord).defaultPrevented).toBe(true)
    expect(useRunDebug.getState().stopped?.station).toBe('second')
  })

  it.each(['Shift+F7', 'Alt+,'])('%s steps back', (chord) => {
    press('F8')
    expect(press(chord).defaultPrevented).toBe(true)
    expect(useRunDebug.getState().stopped?.station).toBe('first')
  })

  it('are held by no other command: `chordConflicts()` names none of these ids', () => {
    const mine = [STEP_OVER, STEP_INTO, STEP_OUT, STEP_BACK, STEP_CARD, POV]
    expect(chordConflicts().filter((conflict) => conflict.ids.some((id) => mine.includes(id)))).toEqual([])
  })

  it('are read from the commands: the chord every keyboard reaches first, then the function key', () => {
    expect(getCommand(STEP_OVER)?.keys).toEqual(['Alt+.', 'F8'])
    expect(getCommand(STEP_INTO)?.keys).toEqual(['Alt+Shift+.', 'F7'])
    expect(getCommand(STEP_OUT)?.keys).toEqual(['Alt+Shift+,', 'Shift+F8'])
    expect(getCommand(STEP_BACK)?.keys).toEqual(['Alt+,', 'Shift+F7'])
    expect(getCommand(STEP_CARD)?.keys).toEqual(['Alt+L'])
    expect(getCommand(POV)?.keys).toEqual(['Alt+V'])
  })

  it('each step says its name and what it does, and runs while the stage swaps diagrams', () => {
    for (const move of ['over', 'into', 'out', 'back'] as const) {
      expect(getCommand(STEPS[move])).toMatchObject({ title: STEP_TITLES[move], group: 'Factory', duringSwap: true })
      expect(commandHint(STEPS[move])).toBe(STEP_HINTS[move])
    }
  })
})

describe('“Step through a piece of work”: the card’s own command', () => {
  beforeEach(() => open('simulate'))

  it('brings the card onto the stage of a run that nobody has played yet, and puts it away again, for the tab', () => {
    expect(getCommand(STEP_CARD)?.title).toBe(CARD_TITLE)
    expect(cardOnStage()).toBe(false)
    press('Alt+L')
    expect(cardOnStage()).toBe(true)
    expect(commandHint(STEP_CARD)).toBe(`Again: ${CARD_AWAY_TITLE.toLowerCase()}`)
    press('Alt+L')
    expect(cardOnStage()).toBe(false)
    expect(useRunDebug.getState().cardAway).toBe(true)
  })

  it('the card comes by itself when the run plays, when it is stepped and when it stops; it goes when the run is taken back to its start', () => {
    run().play()
    expect(cardOnStage()).toBe(true)
    run().pause()
    runCommand('run.restart')
    expect(cardOnStage()).toBe(false)
    runCommand('run.stepForward')
    expect(cardOnStage()).toBe(true)
    runCommand('run.restart')
    runCommand(STEP_OVER)
    expect(cardOnStage()).toBe(true)
  })

  it('once put away it stays away while the run plays on, until its command brings it back', () => {
    run().play()
    press('Alt+L')
    run().pause()
    run().play()
    expect(cardOnStage()).toBe(false)
    press('Alt+L')
    expect(cardOnStage()).toBe(true)
  })

  it('is no card before a room, and none in Basic', () => {
    run().play()
    ui().setPresenting(true)
    expect(cardOnStage()).toBe(false)
    ui().setPresenting(false)
    ui().setAppMode('basic')
    expect(cardOnStage()).toBe(false)
  })
})

describe('“Follow its point of view”, until the camera comes nearer for it', () => {
  it('holds the camera on the piece of work in hand and lets it go again; the piece stays in hand', () => {
    open('simulate')
    run().follow(0, { camera: false })
    runCommand(POV)
    expect([run().cameraHeld, run().followCase]).toEqual([true, 0])
    expect(getCommand(POV)?.checked?.()).toBe(true)
    runCommand(POV)
    expect([run().cameraHeld, run().followCase]).toEqual([false, 0])
  })

  it('with none in hand takes one in hand with the camera, by “run.follow”', () => {
    open('simulate')
    runCommand(POV)
    expect(run().followCase).not.toBeNull()
    expect(run().cameraHeld).toBe(true)
  })
})
