import { X } from 'lucide-react'
import { countOf } from '../../../../factory/observe'
import { IconButton, Tooltip } from '../../../kit'
import { clearNarrowing } from '../actions'
import type { Listing } from '../reading'
import { useObserve } from '../store'
import { Guarded } from './Rows'
import { Ruler } from './Ruler'
import type { DockColumns } from './window'

export interface HeaderProps {
  list: Listing
  columns: DockColumns
}

/**
 * The header of the Trace dock, 22 px (docs/design/ai-factory-spec.md, 11.3): the column names and, over the
 * bars, the ruler. The first column says "Name"; for the list of all work it says how many pieces of work are
 * listed, and when a finding has narrowed the list, what to, with a cross that takes the narrowing off. The
 * order of the list is chosen in the toolbar.
 */
export function Header({ list, columns }: HeaderProps) {
  const narrowed = useObserve((s) => s.narrowed)
  const inList = list.scope === 'all'

  return (
    <div className="observe-dock__header" role="group" aria-label="Columns">
      <div className="observe-dock__head observe-dock__head--name">
        {!inList ? (
          <span className="observe-dock__head-words">Name</span>
        ) : narrowed ? (
          <Narrowed say={narrowed.say} />
        ) : (
          <span className="observe-dock__head-words" data-observe-count="">
            {countOf(list.cases.length, 'piece of work', 'pieces of work')}
          </span>
        )}
      </div>
      <div className="observe-dock__head observe-dock__head--ended">Ended</div>
      <div className="observe-dock__head observe-dock__head--number">Took</div>
      <div className="observe-dock__head observe-dock__head--number">Cost</div>
      {columns.tokens > 0 && <div className="observe-dock__head observe-dock__head--number">Tokens</div>}
      <div className="observe-dock__head observe-dock__head--bars">
        <Guarded key={list.scope} name="Trace ruler">
          <Ruler rows={inList ? list.work : list.rows} />
        </Guarded>
      </div>
    </div>
  )
}

/** What a finding narrowed the list to, and the cross that shows every piece of work again. */
function Narrowed({ say }: { say: string }) {
  return (
    <>
      <Tooltip content={say}>
        <span className="observe-dock__head-words observe-dock__narrowed" data-observe-narrowed="">
          {say}
        </span>
      </Tooltip>
      <IconButton size="sm" icon={<X />} label="Show the whole list again" onClick={() => clearNarrowing()} />
    </>
  )
}
