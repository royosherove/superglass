import { useMemo } from 'react'
import { tagOf } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import { consideredLine, headLine, signedLine } from '../../model/decisionsText'
import '../../scene/decisions/tag.css'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cx } from '../kit'
import type { WhatIsItem } from '../whatIs/when'
import { decidedAbout } from './card'
import './decisions.css'
import { openDecisions } from './store'
import { andMore, PART } from './words'

/** How many records the card that hovers names before it says how many more there are. */
const ON_HOVER = 2

function useDecided(item: WhatIsItem): Decision[] {
  const doc = useDoc((s) => s.doc)
  return useMemo(() => decidedAbout(doc, item), [doc, item])
}

/**
 * A record's line, "D1 Decided: {title}": a press opens the list at it. In front of a room nothing in a card is
 * pressed, and the line is words.
 */
function Line({ record }: { record: Decision }) {
  const says = useDoc((s) => headLine(s.doc, record))
  const presenting = useUI((s) => s.presenting)
  const tag = tagOf(record)
  const words = (
    <>
      <span className={cx('decision-tag', `decision-tag--${record.state}`)}>{tag}</span>
      <span>{says.slice(tag.length + 1)}</span>
    </>
  )
  if (presenting) return <span className="decisions-card__line">{words}</span>
  return (
    <button type="button" className="decisions-card__line" aria-label={says} onClick={() => openDecisions({ record: record.id })}>
      {words}
    </button>
  )
}

/**
 * The decisions on the card that hovers, under a person's own words: a line a record, two at the most, then how
 * many more; under the first one its why, cut to two lines, and one line of what else was considered (a
 * hover shows why a thing was chosen and what else was considered). Nothing for an item with no decision.
 */
export function DecisionLines({ item }: { item: WhatIsItem }) {
  const records = useDecided(item)
  if (records.length === 0) return null
  const [first] = records
  const considered = consideredLine(first)
  return (
    <div className="decisions-card" data-decisions-card="hover">
      <Line record={first} />
      {first.why && <span className="decisions-card__why">{first.why}</span>}
      {considered && <span className="decisions-card__considered">{considered}</span>}
      {records.slice(1, ON_HOVER).map((record) => (
        <Line key={record.id} record={record} />
      ))}
      {records.length > ON_HOVER && <span className="decisions-card__more">{andMore(records.length - ON_HOVER)}</span>}
    </div>
  )
}

/**
 * The decisions on the card that is open, the one an audience reads: every record whole: why, each thing
 * considered with its why not, what follows, who decided and when.
 */
export function DecisionsWhole({ item }: { item: WhatIsItem }) {
  const records = useDecided(item)
  if (records.length === 0) return null
  return (
    <div className="decisions-card" data-decisions-card="whole">
      {records.map((record) => {
        const signed = signedLine(record)
        return (
          <div key={record.id} className="decisions-card__record">
            <Line record={record} />
            {record.why && <span className="decisions-card__whole">{record.why}</span>}
            {record.considered && (
              <>
                <span className="decisions-card__considered">{PART.considered}</span>
                <ul className="decisions-card__options">
                  {record.considered.map((one) => (
                    <li key={one.what} className="decisions-card__whole">
                      {one.what}
                      {one.why ? `: ${one.why}` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {record.follows && (
              <span className="decisions-card__whole">
                {PART.follows}: {record.follows}
              </span>
            )}
            {signed && <span className="decisions-card__signed">{signed}</span>}
          </div>
        )
      })}
    </div>
  )
}
