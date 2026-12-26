// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { DID, refusedBecause } from '../api/view'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { layVersion } from '../remote/layVersion'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { beginTake } from './recorder'
import { TAKE_GAP_MS } from './take'
import type { Take } from './take'
import { REST, takeOfScript } from './takeScripted'
import type { ScriptStage, TakeScript } from './takeScripted'

/**
 * The driver of a script, by counts: the recorder is the one of the app on a stand-in camera, the acting moves
 * that camera or refuses, and the rest of the stage is said by the row. No row waits: a pause is counted.
 */

const poseAt = (x: number): CameraPose => ({ position: [x, 55, 0], target: [x, 0, 0], projection: 'orthographic', zoom: 1 })
const saltWorks = (): ArchDocument =>
  applyOps(createDocument('Salt works'), [
    { op: 'addShape', id: 'pan', kind: 'box', label: 'Pan' },
    { op: 'addShape', id: 'rake', kind: 'box', label: 'Rake' },
  ]).doc

/** The drawing of every row: the same object is laid before each take. */
const DRAWING = saltWorks()

/** The pose that the stand-in camera says. */
let pose = poseAt(0)

/** An action of these rows: the camera goes to `x`, or the page refuses in this sentence, or says this word. */
type Acts = { x: number } | { refuses: string } | { says: string }
const to = (x: number): Acts => ({ x })

function says(action: Acts): string {
  if ('refuses' in action) return refusedBecause(action.refuses)
  if ('says' in action) return action.says
  pose = poseAt(action.x)
  return DID.done
}

interface Seen {
  stage: ScriptStage
  /** What happened, in its order: a list that was acted, the take begun, a look with what the clock read, the take ended. */
  went: string[]
  /** Every pause, by its milliseconds. */
  pauses: number[]
}

/** A stage that rests where `rests` says so (asked with how many times it was asked before). */
function stageOf(rests: (asked: number) => boolean = () => true): Seen {
  const went: string[] = []
  const pauses: number[] = []
  let asked = 0
  const stage: ScriptStage = {
    begin(now) {
      went.push('begun')
      const taking = beginTake(now)
      return {
        ...taking,
        look: () => {
          went.push(`look ${now().toFixed(3)}`)
          return taking.look()
        },
        end: (withDrawing) => {
          went.push('ended')
          return taking.end(withDrawing)
        },
      }
    },
    act: (actions) => {
      went.push(`acted ${JSON.stringify(actions)}`)
      return Promise.resolve((actions as Acts[]).map((action) => ({ did: says(action) })))
    },
    atRest: () => rests(asked++),
    pause: (ms) => {
      pauses.push(ms)
      return Promise.resolve()
    },
  }
  return { stage, went, pauses }
}

const acted = (script: TakeScript, seen: Seen = stageOf()): Promise<Take> => takeOfScript(script, seen.stage)
const refusal = (work: Promise<unknown>): Promise<{ message: string; status: unknown }> =>
  work.then(
    () => {
      throw new Error('the script was acted to its end')
    },
    (error: Error & { status?: unknown }) => ({ message: error.message, status: error.status }),
  )

function laid(): void {
  pose = poseAt(0)
  useDoc.getState().setDocument(DRAWING)
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, viewMode: '3d', projection: 'perspective' })
}

beforeEach(() => {
  bridge.camera = { getPose: () => pose } as CameraApi
  laid()
})

afterEach(() => {
  bridge.camera = null
})

describe('a script of view steps acted on a count', () => {
  it('gives two takes that are equal entry for entry where the same script is acted twice', async () => {
    const script: TakeScript = { ticks: 90, steps: [{ tick: 0, actions: [to(3)] }, { tick: 12, actions: [to(8), to(9)] }, { tick: 13, actions: [to(21)] }, { tick: 77, actions: [to(34)] }] }
    const first = await acted(script)
    laid()
    const second = await acted(script)
    expect(first.poses.map(({ is }) => is.position[0])).toEqual([9, 21, 34])
    expect(second).toEqual(first)
    expect(second.poses.map(({ ms }) => ms)).toEqual(first.poses.map(({ ms }) => ms))
  })

  it('notes 3,600 poses of 3,600 ticks in a row that each bring a new pose, each a whole gap after the one before', async () => {
    const ticks = 3600
    const take = await acted({ ticks, steps: Array.from({ length: ticks }, (_, at) => ({ tick: at + 1, actions: [to(at + 1)] })) })
    expect(take.poses).toHaveLength(ticks)
    expect(take.poses.map(({ is }) => is.position[0])).toEqual(Array.from({ length: ticks }, (_, at) => at + 1))
    const early = take.poses.filter(({ ms }, at) => ms < (at + 1) * TAKE_GAP_MS || ms > (at + 1) * TAKE_GAP_MS + 0.01)
    expect(early).toEqual([])
  })

  it('acts the steps of tick 0 before the take begins: they make no entry and stand in what the take begins with', async () => {
    const seen = stageOf()
    const take = await acted({ ticks: 30, steps: [{ tick: 0, actions: [to(5)] }, { tick: 0, actions: [to(6)] }] }, seen)
    expect(seen.went).toEqual(['acted [{"x":5}]', 'acted [{"x":6}]', 'begun', 'ended'])
    expect(take.pose).toEqual(poseAt(6))
    expect([take.poses, take.states, take.looks]).toEqual([[], [], []])
    // The stage rested before the take began: asked twice in a row, as before every look.
    expect(seen.pauses).toEqual([REST.lookMs, REST.lookMs])
  })

  it('looks at no tick that holds no step: the clock jumps from one step to the next and to the end', async () => {
    const seen = stageOf()
    const take = await acted({ ticks: 90, steps: [{ tick: 30, actions: [to(1)] }, { tick: 60, actions: [to(2)] }] }, seen)
    const looks = seen.went.filter((what) => what.startsWith('look'))
    expect(looks).toEqual(['look 1000.000', 'look 2000.000'])
    expect(Math.round(take.length)).toBe(3000)
  })

  it('does two steps of one tick in the order of the list and looks once', async () => {
    const seen = stageOf()
    const take = await acted({ ticks: 20, steps: [{ tick: 10, actions: [to(4)] }, { tick: 10, actions: [to(7)] }] }, seen)
    expect(seen.went).toEqual(['begun', 'acted [{"x":4}]', 'acted [{"x":7}]', expect.stringMatching(/^look 333\.333$/), 'ended'])
    expect(take.poses.map(({ is }) => is)).toEqual([poseAt(7)])
  })

  it.each([
    ['refused', { refuses: 'the shape “kiln” is not\n  on this drawing.' }, 'refused: the shape “kiln” is not on this drawing.'],
    ['not understood', { says: 'not understood' }, 'not understood'],
    ['dropped', { says: `${DID.busy}. Try again.` }, `${DID.busy}. Try again.`],
  ] as const)('ends at an action that the page says is %s, with its step, its action and the sentence on one line', async (_, action, sentence) => {
    const seen = stageOf()
    const ended = await refusal(acted({ ticks: 60, steps: [{ tick: 0, actions: [to(1)] }, { tick: 5, actions: [to(2), action] }, { tick: 9, actions: [to(3)] }] }, seen))
    expect(ended).toEqual({ message: `steps[1]: actions[1]: ${sentence}`, status: 400 })
    // Nothing after it is acted, and the take that had begun is ended: the recorder listens no more.
    expect(seen.went).toEqual(['acted [{"x":1}]', 'begun', `acted ${JSON.stringify([to(2), action])}`, 'ended'])
  })

  it.each([DID.done, DID.waited, DID.nothing, `${DID.done}; the phase in hand is “Ebb”`])('goes on after an action of which the page says: %s', async (word) => {
    const seen = stageOf()
    await acted({ ticks: 10, steps: [{ tick: 2, actions: [{ says: word }] }] }, seen)
    expect(seen.went.filter((what) => what.startsWith('look'))).toHaveLength(1)
  })

  it('waits for the stage to rest before the take begins where no step stands at tick 0', async () => {
    // Not rested three times, then rested twice: five pauses, and only then the take.
    const seen = stageOf((asked) => asked >= 3)
    const pausesAtBegin: number[] = []
    const stage: ScriptStage = { ...seen.stage, begin: (now) => (pausesAtBegin.push(seen.pauses.length), seen.stage.begin(now)) }
    await takeOfScript({ ticks: 10, steps: [{ tick: 4, actions: [to(1)] }] }, stage)
    expect(pausesAtBegin).toEqual([5])
    expect(seen.went[0]).toBe('begun')
  })

  it('begins no take where no step stands at tick 0 and the stage never rests', async () => {
    const seen = stageOf(() => false)
    const ended = await refusal(acted({ ticks: 10, steps: [{ tick: 4, actions: [to(1)] }] }, seen))
    expect(ended).toEqual({ message: 'before any step: the stage did not come to rest within 8 seconds, so no film was made.', status: 504 })
    expect(seen.went).toEqual([])
    expect(seen.pauses).toHaveLength(160)
  })

  it('ends at a step of tick 0 that is refused before any take has begun', async () => {
    const seen = stageOf()
    const ended = await refusal(acted({ ticks: 10, steps: [{ tick: 0, actions: [{ refuses: 'no.' }] }] }, seen))
    expect(ended).toEqual({ message: 'steps[0]: actions[0]: refused: no.', status: 400 })
    expect(seen.went).toEqual(['acted [{"refuses":"no."}]'])
  })

  it('ends with its step where the stage never rests, after the bound that it was handed', async () => {
    const seen = stageOf(() => false)
    const ended = await refusal(takeOfScript({ ticks: 40, steps: [{ tick: 0, actions: [to(1)] }, { tick: 8, actions: [to(2)] }] }, { ...seen.stage, atRest: (() => { let asked = 0; return () => asked++ < 2 })() }, { lookMs: 50, mostMs: 300 }))
    expect(ended).toEqual({ message: 'steps[1]: the stage did not come to rest within 0.3 seconds, so no film was made.', status: 504 })
    // Two pauses until tick 0 rested, then six of fifty milliseconds and no seventh.
    expect(seen.pauses).toEqual(Array.from({ length: 8 }, () => 50))
    expect(seen.went.at(-1)).toBe('ended')
    expect(seen.went.some((what) => what.startsWith('look'))).toBe(false)
  })

  it('waits 8 seconds at the most for one tick, and names the last step of a tick that did not rest', async () => {
    const seen = stageOf(() => false)
    const ended = await refusal(acted({ ticks: 40, steps: [{ tick: 0, actions: [] }, { tick: 0, actions: [to(2)] }] }, seen))
    expect(ended).toEqual({ message: 'steps[1]: the stage did not come to rest within 8 seconds, so no film was made.', status: 504 })
    expect(seen.pauses).toHaveLength(160)
  })

  it('takes a stage for rested only where it says so twice in a row', async () => {
    // Before the take: rested, not rested, rested, rested: four pauses. After the step: rested twice, then the look.
    const seen = stageOf((asked) => asked !== 1)
    await acted({ ticks: 10, steps: [{ tick: 3, actions: [to(1)] }] }, seen)
    expect(seen.pauses).toHaveLength(6)
    expect(seen.went.filter((what) => what.startsWith('look'))).toHaveLength(1)
  })

  it('acts nothing more once the recorder says that the take is full', async () => {
    const seen = stageOf()
    const full: ScriptStage = { ...seen.stage, begin: (now) => ({ ...seen.stage.begin(now), look: () => true }) }
    await takeOfScript({ ticks: 30, steps: [{ tick: 4, actions: [to(1)] }, { tick: 6, actions: [to(2)] }] }, full)
    expect(seen.went).toEqual(['begun', 'acted [{"x":1}]', 'ended'])
  })
})

/** A stage as `stageOf` makes it that also lays the drawing of a step, by the one place that a tab lays a sent version with. */
function layingStage(rests?: (asked: number) => boolean): Seen {
  const seen = stageOf(rests)
  const lay: ScriptStage['lay'] = (state) => {
    seen.went.push(`laid ${state.name}`)
    return layVersion(state) !== null
  }
  return { ...seen, stage: { ...seen.stage, lay } }
}

/** A later state of the drawing of every row: the same shapes under another name. A new object at every call. */
const stateNamed = (name: string): ArchDocument => ({ ...DRAWING, name })

/** The salt works with a diagram inside the pan: a `brine` tank and a `fire` under it. */
const worksWithInside = (ops: readonly unknown[] = []): ArchDocument =>
  applyOps(DRAWING, [
    { op: 'createSubDiagram', shape: 'pan', name: 'Inside the pan' },
    { op: 'addShape', id: 'brine', kind: 'box', label: 'Brine', diagram: 'g1' },
    { op: 'addShape', id: 'fire', kind: 'box', label: 'Fire', diagram: 'g1' },
    ...ops,
  ]).doc

const NO_HAND = 'This page lays no drawing of a step, so no film was made.'
const ANOTHER_DRAWING = 'the drawing of this step is not the drawing on the stage, so no film was made.'

describe('a script whose steps bear the drawing that they left', () => {
  it('notes 600 states of 600 ticks in a row that each bring a new state, each a whole gap after the one before, and the same take twice', async () => {
    const ticks = 600
    const states = Array.from({ length: ticks }, (_, at) => stateNamed(`Salt works, state ${at + 1}`))
    const script: TakeScript = { ticks, steps: states.map((document, at) => ({ tick: at + 1, document })) }
    const first = await acted(script, layingStage())
    expect(first.states).toHaveLength(ticks)
    expect(first.states.filter(({ is }, at) => is !== states[at])).toEqual([])
    expect(first.states.filter(({ ms }, at) => ms < (at + 1) * TAKE_GAP_MS || ms > (at + 1) * TAKE_GAP_MS + 0.01)).toEqual([])
    laid()
    const second = await acted(script, layingStage())
    expect(second.states.map(({ ms }) => ms)).toEqual(first.states.map(({ ms }) => ms))
    expect(second.states.filter(({ is }, at) => is !== first.states[at].is)).toEqual([])
    expect(second.poses).toEqual(first.poses)
  })

  it('lays a state of tick 0 before the take begins: it makes no entry and is the drawing that the take begins with', async () => {
    const state = stateNamed('Salt works at low water')
    const seen = layingStage()
    const take = await acted({ ticks: 30, steps: [{ tick: 0, document: state }] }, seen)
    expect(seen.went).toEqual(['laid Salt works at low water', 'begun', 'ended'])
    expect(take.drawing).toBe(state)
    expect(take.states).toEqual([])
  })

  it('notes the very object that it laid: on the main diagram the one that the step bore, which the store then holds', async () => {
    const state = stateNamed('Salt works at high water')
    const take = await acted({ ticks: 30, steps: [{ tick: 6, document: state }] }, layingStage())
    expect(take.states).toHaveLength(1)
    expect(take.states[0].is).toBe(state)
    expect(useDoc.getState().doc).toBe(state)
  })

  it('lays a state along the way that the stage has: the inner diagram stays open, with what the state says of it', async () => {
    useDoc.getState().setDocument(worksWithInside())
    expect(useDoc.getState().enterDiagram('pan')).toBe(true)
    const state = worksWithInside([{ op: 'updateShape', shape: 'fire', diagram: 'g1', label: 'Embers' }])
    expect(state.openDiagramId ?? null).toBeNull()
    const take = await acted({ ticks: 30, steps: [{ tick: 6, document: state }] }, layingStage())
    const { doc } = useDoc.getState()
    expect(doc.openDiagramId).toBe('g1')
    expect(Object.values(doc.nodes).map((node) => node.label)).toEqual(['Brine', 'Embers'])
    expect(take.states.map(({ is }) => is)).toEqual([doc])
    expect(take.states[0].is).toBe(doc)
  })

  it('stands where the way ends once a state has no shape of the way, and throws nothing', async () => {
    useDoc.getState().setDocument(worksWithInside())
    expect(useDoc.getState().enterDiagram('pan')).toBe(true)
    const state = worksWithInside([{ op: 'removeShape', shape: 'pan' }])
    const take = await acted({ ticks: 30, steps: [{ tick: 6, document: state }] }, layingStage())
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    expect(take.states[0].is).toBe(state)
  })

  it('does a state and the view steps of one tick in the order of the list and looks once', async () => {
    const seen = layingStage()
    const take = await acted({ ticks: 20, steps: [{ tick: 10, actions: [to(4)] }, { tick: 10, document: stateNamed('Salt works, raked') }, { tick: 10, actions: [to(7)] }] }, seen)
    expect(seen.went).toEqual(['begun', 'acted [{"x":4}]', 'laid Salt works, raked', 'acted [{"x":7}]', expect.stringMatching(/^look 333\.333$/), 'ended'])
    expect([take.states.length, take.poses.map(({ is }) => is)]).toEqual([1, [poseAt(7)]])
  })

  it('makes no step of Undo and no word of unsaved work by the states that it lays', async () => {
    const before = [useDoc.getState().past.length, useDoc.getState().future.length, useDoc.getState().dirty]
    await acted({ ticks: 30, steps: [{ tick: 0, document: stateNamed('One') }, { tick: 5, document: stateNamed('Two') }, { tick: 9, document: stateNamed('Three') }] }, layingStage())
    expect([useDoc.getState().past.length, useDoc.getState().future.length, useDoc.getState().dirty]).toEqual(before)
    expect(useDoc.getState().doc.name).toBe('Three')
  })

  it('ends with its step where the stage never rests after a state: the take is ended and nothing is looked at', async () => {
    const seen = layingStage((asked) => asked < 2)
    const ended = await refusal(acted({ ticks: 40, steps: [{ tick: 0, actions: [to(1)] }, { tick: 8, document: stateNamed('Salt works, never still') }] }, seen))
    expect(ended).toEqual({ message: 'steps[1]: the stage did not come to rest within 8 seconds, so no film was made.', status: 504 })
    expect(seen.went).toEqual(['acted [{"x":1}]', 'begun', 'laid Salt works, never still', 'ended'])
  })

  it('never lays a state of another drawing: the script ends with its step in fixed words, as a fault of the page', async () => {
    const other: ArchDocument = { ...stateNamed('Zq7 herring smokehouse'), id: 'd_zq7_smokehouse' }
    const stood = useDoc.getState().doc
    const seen = layingStage()
    const ended = await refusal(acted({ ticks: 40, steps: [{ tick: 3, actions: [to(1)] }, { tick: 8, document: other }, { tick: 9, actions: [to(2)] }] }, seen))
    expect(ended).toEqual({ message: `steps[1]: ${ANOTHER_DRAWING}`, status: 500 })
    expect(seen.went).toEqual(['begun', 'acted [{"x":1}]', expect.stringMatching(/^look /), 'laid Zq7 herring smokehouse', 'ended'])
    expect(useDoc.getState().doc).toBe(stood)
  })

  it('acts nothing of a script that bears a state on a stage that lays none: a fault of the page, in fixed words', async () => {
    const seen = stageOf()
    const ended = await refusal(acted({ ticks: 40, steps: [{ tick: 0, actions: [to(1)] }, { tick: 8, document: stateNamed('Zq7 salt works') }] }, seen))
    expect(ended).toEqual({ message: NO_HAND, status: 500 })
    expect([seen.went, seen.pauses]).toEqual([[], []])
  })
})
