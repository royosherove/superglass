// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { DID, refusedBecause } from '../api/view'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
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
