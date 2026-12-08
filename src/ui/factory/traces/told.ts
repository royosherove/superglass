import type { FactoryGraph } from '../../../factory/engine'
import { holdsForRecorded, sayFailedAt, sayLength, sayNotKnown, sayRecorded, sayRecordedFrom, WORDS } from '../../../factory/traces'
import type { RecordedFacts } from '../../../factory/traces'
import { formatMoney, formatTokens, runHeadline } from '../../../factory/words'
import type { FactoryRun, RunMark, StationId } from '../../../model/types'

/**
 * How a recorded run on the stage is told apart from a simulated one (docs/traces.md), read off the run itself
 * (`FactoryRun.recorded`): the band on the Trace dock, the first line of the card and the status bar say when it
 * was recorded, and where a sum of money or a count of tokens is not in the trace, nothing says "$0" or "none".
 * Pure: no React, no store. Every sentence is the trace reader's, but the strip's headline, which is the app's
 * own for every run ("Done in …") with the record's own figures in it.
 */

/** What these sentences need of a record's facts. */
export type Told = Pick<RecordedFacts, 'startedAt' | 'madeUp' | 'file' | 'unknown'>

/** What is asked of a run here: whether it was recorded, the facts it carries, and the two sums that stand in for them where it carries none. */
type MaybeRecorded = (Pick<FactoryRun, 'source' | 'recorded'> & { totals: Pick<FactoryRun['totals'], 'cost' | 'tokens'> }) | null | undefined

/**
 * What a run says of itself when it is a recorded one; null for a run the engine worked out, and for none.
 *
 * A recorded run that says nothing of itself (saved before a record carried its facts) has no instant and no
 * file, and what its totals do not hold is not known: nobody can tell a trace that said 0 from one that said
 * nothing. This is the answer the reader's `reportOf` gives of such a run, which the tab's block says: one
 * record says one thing of its cost in the block, on the card, in a row's facts and in the Summary.
 */
export function recordedFacts(run: MaybeRecorded): Told | null {
  if (!run || run.source !== 'recorded') return null
  if (run.recorded) return run.recorded
  const unknown: Told['unknown'] = []
  if (!(run.totals.cost > 0)) unknown.push('cost')
  if (!(run.totals.tokens > 0)) unknown.push('tokens')
  return { startedAt: null, file: '', unknown }
}

/** "Recorded 21 Nov, 14:02 UTC" ("Made up, dated …"): what the dock's band and the card's first line say; null for a simulated run. */
export function recordedBand(run: MaybeRecorded): string | null {
  const facts = recordedFacts(run)
  return facts ? sayRecorded(facts) : null
}

/** "Recorded 21 Nov, 14:02 UTC, read from {file}. Nothing here is simulated.": Observe's sentence for the status bar; null for a simulated run. */
export function recordedHint(run: MaybeRecorded): string | null {
  const facts = recordedFacts(run)
  return facts ? sayRecordedFrom(facts) : null
}

/**
 * The strip's chip for a recorded run on the stage: what stands before the headline ("Recorded 21 Nov, 14:02
 * UTC"; "Made up, dated …") and the headline with the record's own figures. One piece of work that ended: the
 * time it really took, to the tenth of a second, the trace's own count of tokens, and money only where the trace
 * says it: "Done in 42.5 s, 7,040 tokens". Anything else (a file of many runs, work that failed or never ended)
 * reads as the app says any run, where a sum of nothing is left out: so money that is not in the trace is never
 * said, and never as "$0". Null for a run the engine worked out, and for none: the chip is then what it was.
 *
 * One run, one figure: the time and the tokens are the ones the tab's block says of the same record with the
 * reader's `sayFigures`. The time is the record's own length (`run.ended`: from the first span of the trace,
 * placed or not, to the end of the last placed one), not the age of the piece of work, which is born with its
 * first PLACED span and is younger where the trace's first span has no shape. The tokens are the record's facts,
 * and for a record saved before it carried them the one sum its totals hold, as `reportOf` reads such a run.
 */
export function chipOfRecorded(run: FactoryRun | null | undefined, graph: FactoryGraph): { before: string; text: string } | null {
  const facts = recordedFacts(run)
  if (!run || !facts) return null
  const { totals } = run
  if (totals.started !== 1 || totals.done < 1) return { before: sayRecorded(facts), text: runHeadline(run, graph) }
  const parts = [`Done in ${sayLength(run.ended)}`]
  const tokens = run.recorded ? run.recorded.tokens.in + run.recorded.tokens.out + run.recorded.tokens.other : totals.tokens
  if (!facts.unknown.includes('tokens') && tokens > 0) parts.push(formatTokens(tokens))
  const money = !facts.unknown.includes('cost') && totals.cost > 0 ? formatMoney(totals.cost) : '$0'
  if (money !== '$0') parts.push(money)
  return { before: sayRecorded(facts), text: parts.join(', ') }
}

/**
 * "Worth a look" of a recorded run: only what is true of a trace (the reader's `holdsForRecorded`: how work
 * ended, what is still open, what went round, the longest visit, and the costliest only where cost is in the
 * trace), and no finding brings a fix or a thing to try: a record cannot follow a change of the drawing, and a
 * trace says no wait and no bottleneck. For a run the engine worked out, and for none: the list that was handed
 * in, the same object.
 */
export function worthALookOf<Finding extends { code: string; advice?: unknown; play?: unknown }>(run: MaybeRecorded, list: readonly Finding[]): readonly Finding[] {
  const facts = recordedFacts(run)
  if (!facts) return list
  return list.filter((one) => holdsForRecorded(one.code, facts)).map((one) => ({ ...one, advice: undefined, play: undefined }))
}

/**
 * The failures a recorded run holds with the trace's own words for them (the record's problem marks): those of one
 * piece of work, or of all. None for a run the engine worked out.
 */
export function failuresSaid(run: Pick<FactoryRun, 'source' | 'marks' | 'items'>, caseId: number | null = null): Array<RunMark & { at: StationId; item: number }> {
  if (run.source !== 'recorded') return []
  return run.marks.filter((mark): mark is RunMark & { at: StationId; item: number } => mark.kind === 'problem' && mark.at !== undefined && mark.item !== undefined && (caseId === null || run.items[mark.item]?.case === caseId))
}

/** The most failures "Worth a look" says one by one. */
const FAILURES_SAID = 5

/**
 * The rows of "Worth a look" that say what failed in a recorded run, each with the trace's words and the shape
 * to show; failures of one shape with the same words are one row that says how many, and the same words from the
 * shapes above it are the same failure passed up: said once for a piece of work, at the shape it began at.
 */
export function failuresWorthALook(run: Pick<FactoryRun, 'source' | 'marks' | 'items'>, graph: FactoryGraph, caseId: number | null) {
  const alike = new Map<string, { mark: RunMark & { at: StationId }; times: number }>()
  /** By piece of work and words: the shape a failure was first said at. */
  const began = new Map<string, StationId>()
  for (const mark of failuresSaid(run, caseId)) {
    const origin = `${run.items[mark.item]?.case}\n${mark.say}`
    if ((began.get(origin) ?? mark.at) !== mark.at) continue
    began.set(origin, mark.at)
    const key = `${mark.at}\n${mark.say}`
    const said = alike.get(key)
    if (said) said.times++
    else alike.set(key, { mark, times: 1 })
  }
  return [...alike.values()].slice(0, FAILURES_SAID).map(({ mark, times }, index) => ({
    id: `failureSaid:${index}`,
    code: 'failureSaid' as const,
    level: 'bad' as const,
    say: sayFailedAt(graph.stations.get(mark.at)?.label || 'A shape with no name', sayLength(mark.time), mark.say, times),
    show: { select: mark.at },
  }))
}

/** True where no span of the trace says a cost: the record's sums of money are 0 and nobody may say them. */
export function costUnknown(run: MaybeRecorded): boolean {
  return recordedFacts(run)?.unknown.includes('cost') ?? false
}

/** The same for tokens. */
export function tokensUnknown(run: MaybeRecorded): boolean {
  return recordedFacts(run)?.unknown.includes('tokens') ?? false
}

/** "cost not in the trace", "tokens not in the trace", "cost and tokens not in the trace"; '' where both are known, and for a simulated run. */
export function notKnownOf(run: MaybeRecorded): string {
  const facts = recordedFacts(run)
  return facts ? sayNotKnown(facts) : ''
}

/** The reader's words as a line that stands alone, or as the reason of a greyed control: "Cost not in the trace". */
export function capital(words: string): string {
  return words === '' ? '' : words[0].toUpperCase() + words.slice(1)
}

/** Why the bars cannot show cost while such a run is on the stage: the reason of the greyed "Bars show cost". */
export const COST_NOT_KNOWN = capital(WORDS.costNotKnown)
