import { toast, untoast } from '../../commands/context'
import { useDoc } from '../../store/docStore'

/**
 * Says what was just done to the decisions, and takes the sentence back the moment the decisions are no longer
 * as that left them (the step undone, the next one saved): what was said of something that is over goes with it.
 * An edit of anything else leaves the table as it is (`followDecisions` hands the same one back), and the sentence up.
 */
export function sayOfDecisions(message: string, tone?: 'success'): void {
  const table = useDoc.getState().doc.decisions
  toast(message, tone)
  const stop = useDoc.subscribe(({ doc }) => {
    if (doc.decisions === table) return
    untoast(message)
    stop()
  })
}
