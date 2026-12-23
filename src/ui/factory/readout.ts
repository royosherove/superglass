import { formatClock, formatSpan } from '../../factory'
import type { ChipWords, RunState } from '../../factory'
import type { Finding } from '../../factory/advice/types'
import type { FactoryGraph } from '../../factory/engine'
import { stopOf, stopWords } from '../../factory/words/stops'
import type { FactoryRun, ID, Seconds, WhatIf } from '../../model/types'
import { flowHeld } from '../../sim/bar/readout'

/**
 * What the shell says about the run on the stage: whether there is one for the playback bar, where the playhead
 * is and what the scrubber goes over (docs/design/ai-factory-core.md, 1.2; docs/design/ai-factory-spec.md, 2.2),
 * how the run stands for a person who has it in hand (`runStands`), how the data flow of a plain diagram stands
 * (`flowStands`), and which of the run chip's words are its
 * button (docs/design/ai-factory-spec.md, 2.5). Pure: no React, no stores. Times and money are said by
 * src/factory/words, and so is every word of the chip (`chipWords`): nothing here writes a sentence about a run.
 */

type Playhead = Pick<RunState, 'run' | 'motion' | 'time' | 'beat' | 'beats'>

/**
 * Whether a run is on the stage, as the playback bar counts it (docs/design/ai-factory-spec.md, 2.2 and 6.3:
 * the bar is three buttons until the first run, the rest appears with it).
 *
 * A record is a run, with one exception: a whole record in which nothing started, of a drawing in which no
 * shape takes part. That is what a press of Play leaves behind on an empty diagram. Nothing ran there and
 * nothing can, the strip goes on saying "Nothing to run yet" (2.5, the first row: it says nothing where a
 * connector carries data, since dots would play there), and the bar stays the three
 * buttons with it: there is nothing to scrub, follow or compare. A record that is still being worked out has
 * work in it, and a drawing in which a shape takes part has a run even when no work came into it.
 */
export function runOnStage(run: Pick<FactoryRun, 'totals' | 'items'> | null, graph: Pick<FactoryGraph, 'stations'>): boolean {
  if (!run) return false
  if (run.totals.started > 0 || (Array.isArray(run.items) && run.items.length > 0)) return true
  for (const station of graph.stations.values()) if (station.role !== 'none') return true
  return false
}

/** Whether a playhead that goes by the clock is at the start: under half a second in, however the last frame rounded it. */
const atTheStart = (time: Seconds): boolean => time < 0.5

/**
 * Where the playhead is, in words: "Mon 09:42, 42 min in" in time, "Step 4 of 14" in beats, and before the
 * first step "The start, 14 steps". Null when no run is on the stage. The playback bar and the status bar both
 * print this, so it never reads two ways.
 */
export function playheadWords(state: Playhead): string | null {
  const { run } = state
  if (!run) return null
  if (state.motion === 'beats') {
    if (state.beats <= 0) return 'No steps'
    // A story is counted in steps; a scenario nobody told, in the stops of the work's own path.
    const stop = stopWords(run.scenario)
    // Before the first step nothing has moved yet: saying "Step 0" would count a step that does not exist.
    if (state.beat < 0) return `The start, ${state.beats} ${state.beats === 1 ? stop.one : stop.many}`
    return stopOf(stop, Math.min(state.beat + 1, state.beats), state.beats)
  }
  const time = Math.max(0, state.time)
  const clock = formatClock(run, time)
  if (atTheStart(time)) return `${clock}, at the start`
  // The clock counts whole minutes, so within the first hour the time in does too: "09:31, 31 min in", never 32.
  const told = time >= 60 && time < 3600 ? Math.floor(time / 60) * 60 : time
  return `${clock}, ${formatSpan(told)} in`
}

/** How a run stands: it plays, it was paused between its start and its end, or it rests at its end. */
export type RunStands = 'playing' | 'paused' | 'atEnd'

/** What `runStands` is handed: what the run's store publishes of the run and its playhead, and three facts of the page. */
export interface RunFacts extends Pick<RunState, 'run' | 'status' | 'motion' | 'time' | 'beat' | 'beats'> {
  /** The command of Play says checked: a run plays, or the loops play alone with no run on the stage. */
  playing: boolean
  /** A person played, stepped or stopped this run, or asked for its card (src/ui/runDebug/shown.ts). */
  inHand: boolean
  /** A stop at a breakpoint is said beside the answer, with the way on: the stop says where the run stands. */
  stopSpeaks: boolean
}

/** What tells the end of a run from a pause in it: the run and its playhead, as the run's store publishes them. */
export type EndFacts = Pick<RunState, 'run' | 'motion' | 'time' | 'beat' | 'beats'>

/**
 * Whether the playhead rests at the end of the run: by the clock the time is at the end of the run or past it, by
 * steps the step is the last one. The ONE answer for whoever tells the end of a run from a pause in it: the word
 * of `runStands` and the status region that a screen reader hears (../chrome/useAnnouncement.ts).
 */
export function restsAtEnd({ run, motion, time, beat, beats }: EndFacts): boolean {
  if (!run) return false
  return motion === 'time' ? time >= run.ended : beats > 0 && beat >= beats - 1
}

/**
 * How the run stands, as one word for whoever says it; null where there is nothing to say of it. The ONE answer:
 * a sentence about the state of a run asks here and adds no rule of its own.
 *
 * While it plays it is playing, whatever else is so. Otherwise only a run that a person has in hand says
 * anything: a view that puts the playhead somewhere by itself as it opens has paused nothing. Nothing is said
 * at the start (nothing was played yet, or it was taken back), of a run with no step where it goes by steps,
 * while a stop is said, and while the run is worked out or out of date. Where the run goes by steps the start
 * is before the first step and the end is the last step, as the store publishes them. Where it goes by the
 * clock the start is what the run bar calls the start (`playheadWords`) and the end is the end of the run.
 */
export function runStands(facts: RunFacts): RunStands | null {
  if (facts.playing) return 'playing'
  if (!facts.run || !facts.inHand || facts.stopSpeaks || facts.status !== 'ready') return null
  if (facts.motion === 'time') {
    if (atTheStart(facts.time)) return null
    return restsAtEnd(facts) ? 'atEnd' : 'paused'
  }
  if (facts.beats <= 0 || facts.beat < 0) return null
  return restsAtEnd(facts) ? 'atEnd' : 'paused'
}

/** How the data flow of a plain diagram stands: it plays, or it was played and paused. A data flow has no end. */
export type FlowStands = Exclude<RunStands, 'atEnd'>

/** What `flowStands` is handed: the counters that the flow's store publishes, as the flow bar asks them, and two facts of the page. */
export interface FlowFacts {
  /** The command of "Play data flow" says checked. */
  playing: boolean
  /** A stop at a breakpoint is said beside the answer, with the way on: the stop says where the flow stands. */
  stopSpeaks: boolean
  stats: Parameters<typeof flowHeld>[1]
}

/**
 * How the data flow stands, as one word for whoever says it; null where there is nothing to say of it. The ONE
 * answer: a sentence about the state of the data flow asks here and adds no rule of its own.
 *
 * While it plays it is playing, whatever else is so. Otherwise it is paused exactly while the flow bar says so
 * and no stop is said: both ask `flowHeld` of src/sim/bar/readout.ts, so that the two never say two states.
 * Nothing is said of a flow at rest, of packets that a burst or a live event sent while nothing played, nor once
 * every packet was delivered.
 */
export function flowStands({ playing, stopSpeaks, stats }: FlowFacts): FlowStands | null {
  if (playing) return 'playing'
  return !stopSpeaks && flowHeld(playing, stats) ? 'paused' : null
}

/** What the scrubber goes over, as a kit `Slider` takes it. */
export interface Scrubber {
  min: number
  max: number
  step: number
  value: number
  /** How many notches to draw: one a beat. 0 in time, and where there would be too many to tell apart. */
  notches: number
  disabled: boolean
}

/** A step for a scrubber over `length` seconds: about three hundred stops, on a round number of seconds. */
export function scrubStep(length: Seconds): number {
  if (!(length > 0)) return 1
  const rough = length / 300
  if (rough <= 0.1) return 0.1
  const steps = [0.1, 0.5, 1, 5, 10, 30, 60, 300, 600, 1800, 3600, 6 * 3600, 86_400]
  return steps.find((step) => step >= rough) ?? 86_400
}

/** More notches than this in one scrubber are a grey band, not notches. */
export const MOST_NOTCHES = 60

/**
 * The scrubber for the playback as it stands. In time it goes over the run's length, with the playhead; in
 * beats it has one stop a beat, and one before the first (the start), so its value is the beat plus one.
 * `length` is how far the run is known (less than its end while it is still being worked out).
 */
export function scrubberOf(state: Playhead, length: Seconds): Scrubber {
  if (!state.run) return { min: 0, max: 1, step: 1, value: 0, notches: 0, disabled: true }
  if (state.motion === 'beats') {
    const beats = Math.max(0, state.beats)
    return {
      min: 0,
      max: Math.max(1, beats),
      step: 1,
      value: Math.max(0, Math.min(beats, state.beat + 1)),
      notches: beats > 0 && beats <= MOST_NOTCHES ? beats : 0,
      disabled: beats === 0,
    }
  }
  const max = length > 0 ? length : 0
  return { min: 0, max: Math.max(max, 1), step: scrubStep(max), value: Math.max(0, Math.min(max, state.time)), notches: 0, disabled: max <= 0 }
}

/** A speed as the bar prints it: "1×", "0.25×", "16×". */
export function speedLabel(speed: number): string {
  return `${Number.isFinite(speed) ? Number(speed.toFixed(2)) : 1}×`
}

/* ------------------------------------------------------------------ the run chip */

/** A what-if as the chip needs it: its id and its name. */
type NamedWhatIf = Pick<WhatIf, 'id' | 'name'>

/**
 * The name of the what-if on the stage, as the chip is told it (`ChipState.whatIf`): the name the scenario in
 * hand gives the what-if `id`; null for none on the stage, and for an id the scenario does not have.
 */
export function whatIfName(scenario: { whatIfs?: readonly NamedWhatIf[] }, id: ID | null): string | null {
  if (id === null) return null
  return scenario.whatIfs?.find((whatIf) => whatIf.id === id)?.name ?? null
}

/** Which words of the chip are a button, and the finding a press on it opens in Build. */
export interface ChipButton {
  /** The words that say there is something to fix: the chip's `text` ("2 will not run") or its `after` ("3 worth fixing"). */
  part: 'text' | 'after'
  /** The finding Build's dock opens on: the first of that level in the advice. */
  finding: string
  level: 'error' | 'warning'
}

/**
 * The button of the chip (docs/design/ai-factory-spec.md, 2.5): where `chipWords` says a click opens Build's
 * dock (`toFix`), the words that say so are a button on the first finding of their level. Before a run, what
 * will not run is said in the headline's place, in the bad tone ("2 will not run"): those words, and the first
 * finding that will not run. Otherwise what stands after the headline ("3 worth fixing"), and the first finding
 * worth fixing. `onStage`: a run is on the stage. Null where nothing is to fix, and where the advice holds no
 * finding to open.
 */
export function chipButton(
  words: Pick<ChipWords, 'toFix' | 'tone' | 'after'>,
  advice: readonly Pick<Finding, 'id' | 'level'>[],
  onStage: boolean,
): ChipButton | null {
  if (!words.toFix) return null
  const first = (level: ChipButton['level']) => advice.find((finding) => finding.level === level)
  const part: ChipButton['part'] = (!onStage && words.tone === 'bad') || words.after === '' ? 'text' : 'after'
  // The first of the level the words speak of; the other level only when the advice has none of that one.
  const levels: Array<ChipButton['level']> = part === 'text' ? ['error', 'warning'] : ['warning', 'error']
  for (const level of levels) {
    const finding = first(level)
    if (finding) return { part, finding: finding.id, level }
  }
  return null
}
