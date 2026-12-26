import { DID, didSomething } from '../api/view'
import type { ArchDocument } from '../model/types'
import type { Taking } from './recorder'
import { TAKE_GAP_MS } from './take'
import type { Take } from './take'

/**
 * A take made by a script: timed steps are done on the stage while the recorder records, with nobody at the
 * screen. A step is a list of view actions, or a state: the drawing as a batch of operations left it. The time of the take is a count: a tick is a thirtieth of a second, and the clock that
 * the recorder is handed reads the tick that is being acted, however long the acting took. So the same script
 * gives the same take, entry for entry. Every change is a cut: a step is acted, the stage is waited for until it
 * rests, and the recorder looks once.
 *
 * This file notes nothing and lays nothing itself. It is handed the recorder, what acts a list of actions, what
 * lays a state and what says that the stage rests, and calls them in their order.
 */

/** One step: the tick at which it is done, with its view actions as a page takes them, or with the state that it left. */
export type ScriptStep = { readonly tick: number; readonly actions: readonly unknown[] } | { readonly tick: number; readonly document: ArchDocument }

/**
 * A script: the length of its take in ticks, and its steps, none at a smaller tick than the one before. Whoever
 * hands it over has read it: nothing of its form is held here.
 */
export interface TakeScript {
  readonly ticks: number
  readonly steps: readonly ScriptStep[]
}

/** The stage that a script is acted on. */
export interface ScriptStage {
  /** Begins a take on this clock: the recorder's `beginTake`. */
  begin: (now: () => number) => Taking
  /** Does one list of actions and says what became of each: the page's `applyAndTell`. */
  act: (actions: readonly unknown[]) => Promise<ReadonlyArray<{ readonly did: string }>>
  /**
   * Lays the state of a step on the stage, with the inner diagrams open that the stage has open at that moment.
   * False: the stage holds another drawing, and nothing was laid. A stage that is handed view steps alone has none.
   */
  lay?: (state: ArchDocument) => boolean
  /** Whether nothing of the stage is still arriving. */
  atRest: () => boolean
  /** Lets this many milliseconds of real time pass. They are in no take. */
  pause: (ms: number) => Promise<void>
}

/** How the rest of the stage is waited for after a tick: asked every `lookMs`, for `mostMs` at the most. */
export interface RestBound {
  readonly lookMs: number
  readonly mostMs: number
}

export const REST: RestBound = { lookMs: 50, mostMs: 8000 }

/**
 * A tick on the clock of the take, in milliseconds: a thirtieth of a second and a hair more. The recorder notes
 * a pose or a state only a whole gap after the one before, and a plain thirtieth falls under the gap by rounding
 * at about half of all ticks that follow one another. With the hair none does, and every entry is seen in the
 * picture after its tick, all alike.
 */
const TICK_MS = TAKE_GAP_MS + 1e-6

/** An ending that bears its kind: the status by which a server answers it to whoever asked for the film. */
const endedAs = (status: number, sentence: string): Error => Object.assign(new Error(sentence), { status })

/** Whether a page's word for an action says that it went well: done, done after a wait, or nothing to do. */
const wentWell = (word: string): boolean => didSomething(word) || word.startsWith(DID.nothing)

const onOneLine = (sentence: string): string => sentence.replace(/\s+/g, ' ').trim()

/** The status of an ending that is the fault of the page: a server answers it as a failed export and blames nobody who asked. */
const PAGE_FAULT = 500

/** What is said where a state cannot be laid. Fixed words: nothing of a state is in them. */
const SAYS_OF_STATES = {
  noHand: 'This page lays no drawing of a step, so no film was made.',
  another: 'the drawing of this step is not the drawing on the stage, so no film was made.',
}

const bearsState = (step: ScriptStep): step is Extract<ScriptStep, { document: ArchDocument }> => 'document' in step

/** A step with its place in the list of the script, from 0. */
interface Numbered {
  readonly n: number
  readonly step: ScriptStep
}

/** The steps of each tick that holds any, the ticks in rising order, the steps of a tick in the order of the list. */
function byTick(steps: readonly ScriptStep[]): Array<[tick: number, steps: Numbered[]]> {
  const held = new Map<number, Numbered[]>()
  steps.forEach((step, n) => held.set(step.tick, [...(held.get(step.tick) ?? []), { n, step }]))
  return [...held].sort(([one], [other]) => one - other)
}

/** Whether the stage came to rest within the bound: it said so twice in a row. */
async function rested(stage: ScriptStage, { lookMs, mostMs }: RestBound): Promise<boolean> {
  let quiet = 0
  for (let looks = Math.floor(mostMs / lookMs); quiet < 2 && looks > 0; looks -= 1) {
    await stage.pause(lookMs)
    quiet = stage.atRest() ? quiet + 1 : 0
  }
  return quiet === 2
}

/** Does the steps of one tick, each in its turn: a list is acted, a state is laid. Then waits until the stage rests. With no step it waits alone. */
async function actTick(steps: readonly Numbered[], stage: ScriptStage, rest: RestBound): Promise<void> {
  for (const { n, step } of steps) {
    if (bearsState(step)) {
      if (!stage.lay?.(step.document)) throw endedAs(PAGE_FAULT, `steps[${n}]: ${SAYS_OF_STATES.another}`)
      continue
    }
    const words = await stage.act(step.actions)
    const m = words.findIndex(({ did }) => !wentWell(did))
    if (m >= 0) throw endedAs(400, `steps[${n}]: actions[${m}]: ${onOneLine(words[m].did)}`)
  }
  if (await rested(stage, rest)) return
  const where = steps.length > 0 ? `steps[${steps[steps.length - 1].n}]` : 'before any step'
  throw endedAs(504, `${where}: the stage did not come to rest within ${rest.mostMs / 1000} seconds, so no film was made.`)
}

/**
 * Acts `script` on the stage and answers its take. The steps of tick 0 are done before the take begins, so the
 * take begins with them: a state of tick 0 is the drawing of the take. The stage is waited for before the take begins also where tick 0 holds no step: whatever
 * was still arriving there (a drawing just laid, a camera on its way) has arrived. Then, for each tick that holds
 * steps: the clock is set to it, its steps are acted, the stage is waited for and the recorder looks once; a tick
 * that holds none costs nothing. At the end the clock is set to the length of the script. Where the recorder says
 * that the take is full, nothing more is acted.
 *
 * Rejects with an Error that bears a `status`: 400 where the page says of an action anything but that it was
 * done or that there was nothing to do, with the step, the action (each counted from 0) and the page's word;
 * 504 where the stage did not rest within the bound after a tick, with the last step of that tick, or before
 * any step; 500, in fixed words, where a step bears a state and the stage has nothing that lays one (nothing is
 * done then), and where the state of a step is another drawing than the one on the stage (with the step). A
 * take that had begun is ended then, so the recorder listens no more.
 */
export async function takeOfScript(script: TakeScript, stage: ScriptStage, rest: RestBound = REST): Promise<Take> {
  if (!stage.lay && script.steps.some(bearsState)) throw endedAs(PAGE_FAULT, SAYS_OF_STATES.noHand)
  const ticks = byTick(script.steps)
  let tick = 0
  await actTick(ticks[0]?.[0] === 0 ? ticks.shift()![1] : [], stage, rest)
  const taking = stage.begin(() => tick * TICK_MS)
  try {
    for (const [at, steps] of ticks) {
      tick = at
      await actTick(steps, stage, rest)
      if (taking.look()) break
    }
  } catch (ending) {
    taking.end(false)
    throw ending
  }
  tick = script.ticks
  return taking.end()
}
