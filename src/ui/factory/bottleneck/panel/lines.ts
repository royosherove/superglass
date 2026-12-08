import { baselineReader, useRun } from '../../../../factory'
import { inLineAt } from '../../../../factory/bottleneck'
import type { PlayContext } from '../../../../factory/bottleneck'
import type { FactoryRun } from '../../../../model/types'

/** The two counts last asked for, and the two records they were asked of. */
let last: { run: FactoryRun; other: FactoryRun; lines: { now: number; was: number } | undefined } | null = null

/**
 * Where a line moved: the pieces of work in line at the end of each run at the shape work
 * waited at for longest in the run on the stage, counted as the card counts them (`inLineAt` on both records).
 * One count for the sentence under "5 Look again" (`sayAfter`) and for "Copy the bottleneck as text"
 * (`bottleneckDocument`), so that the tab, the copy, the card and the exported file end one sentence one way:
 * "… The line moved to Coding agents: 546 in line, was 185." Undefined with "No what-if" on the stage and while
 * the record the run is compared with is not held: the sentence then ends at the shape's name. Asked once for
 * the same two records.
 */
export function linesNow(ctx: PlayContext): { now: number; was: number } | undefined {
  const { run, status, comparing } = useRun.getState()
  const other = comparing?.what === 'noWhatIf' ? comparing.run : null
  const at = ctx.run.totals.bottleneck
  const otherReader = baselineReader()
  if (ctx.whatIf === null || run !== ctx.run || status !== 'ready' || !other || at === null || !otherReader) return undefined
  if (last && last.run === ctx.run && last.other === other) return last.lines
  let lines: { now: number; was: number } | undefined
  try {
    lines = { now: inLineAt(ctx.run, ctx.graph, ctx.reader, at, ctx.run.ended), was: inLineAt(other, ctx.graph, otherReader, at, other.ended) }
  } catch {
    lines = undefined
  }
  last = { run: ctx.run, other, lines }
  return lines
}
