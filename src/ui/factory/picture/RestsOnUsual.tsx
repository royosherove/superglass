import type { FactoryRun } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { loadRestsOn } from './actions'

/**
 * The one sentence that Simulate, Bottleneck and Observe say of the load they read on a drawing in which
 * nothing says how work runs (`loadRestsOn`): a paragraph in the class of the panel's own notes, and nothing on
 * every other drawing. It is drawn again when the drawing changes: the run is the caller's to read.
 */
export function RestsOnUsual({ run, className }: { run: Pick<FactoryRun, 'part' | 'source'> | null; className: string }) {
  const says = useDoc((s) => loadRestsOn(s.doc, run))
  if (says === null) return null
  return (
    <p className={className} data-testid="load-rests-on-usual">
      {says}
    </p>
  )
}
