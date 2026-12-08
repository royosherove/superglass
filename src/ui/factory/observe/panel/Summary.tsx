import { useRun } from '../../../../factory'
import { caseInHand, reading, traceOfCase } from '../reading'
import { useObserve } from '../store'
import { summaryOf } from './facts'
import { Facts } from './LookTable'

/**
 * The Summary (docs/design/ai-factory-spec.md, 11.4): what the tab's third section holds while no row is picked
 * and nothing is selected. For all work: the lead time, typical and slow; where the time went, in the words of
 * the engine's `TimeSplit`; money; who touched the work; what escaped. For one piece of work (`caseId`, else the
 * one in hand) it begins with its story in a sentence, then says the same of that piece of work alone. Every
 * figure is the reader's (`totals()`, `cases()`): nothing is measured here.
 */
export function Summary({ caseId }: { caseId?: number }) {
  useObserve((s) => s.revision)
  useRun((s) => s.followCase)
  const read = reading()
  if (!read) return null

  const inHand = caseId ?? caseInHand()
  const lines = summaryOf(read, inHand, inHand === null ? null : traceOfCase(inHand))
  if (!lines) {
    return (
      <div className="observe-panel__block" data-testid="observe-summary" data-of="none">
        <p className="observe-panel__muted">No work entered the factory in this run, so there is nothing to sum up.</p>
      </div>
    )
  }
  return (
    <div className="observe-panel__block" data-testid="observe-summary" data-of={lines.of}>
      {lines.say !== null && (
        <p className="observe-panel__figures" data-testid="observe-summary-say">
          {lines.say}
        </p>
      )}
      <Facts facts={lines.facts} />
      {lines.notes.map((note) => (
        <p key={note} data-testid="observe-summary-note">
          {note}
        </p>
      ))}
    </div>
  )
}
