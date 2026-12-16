import { useLayoutEffect } from 'react'
import { keyWord } from '../../commands/registry'
import { COPY, NOT_READ_YET, notReadYet, SAID_EARLIER, saidEarlierKeys, saidTimes } from '../../factory/words/leanLines'
import { whenSaid } from '../../model/whenSaid'
import { layDoors } from '../chrome/leanStands'
import { useCommand } from '../chrome/useCommand'
import { Button, Popover } from '../kit'
import { useCopy } from '../kit/useCopy'
import { ToneIcon } from '../Toasts'
import { showSaidEarlier, useSaid } from './hearer'
import { listed } from './lineSays'
import type { Row } from './lineSays'

/*
 * "SAID EARLIER": the list of every saying of this page, each once and whole, with its moment and "Copy". Its
 * button is mounted in the simple UI's (UI-v2's) place line from the first saying of the page on, after what
 * was last said, AND SHOWN THERE ONLY WHILE SOMETHING WAS NOT READ, WHILE THE SAYING THAT STANDS IS CUT (one
 * press then shows it whole, in the first row), OR WHILE THE LIST IS OPEN: at every other time the list is a
 * row of "More" (./moreRows.ts), and the button, unseen, is what the list hangs under.
 * What a person could not have read leads, and the button wears its number. The rows are the model's
 * (./lineSays.ts); the classic UI's command "Show recent messages" opens this same list where the line speaks,
 * through a door laid in the first download (../chrome/leanStands.ts).
 */

/** The classic UI's command that brings messages back: its title is what the button says at a rest of the pointer. */
const RECALL = 'help.messages'

function SaidRow({ row }: { row: Row }) {
  const { says, copy } = useCopy(row.shown)
  const moment = whenSaid(new Date(row.at).toISOString())
  return (
    <li className="lean-said-list__row" data-tone={row.tone}>
      <span className="lean-said-list__when">{row.times > 1 ? `${moment}, ${saidTimes(row.times)}` : moment}</span>
      {/* The picture's cell stands in every row, empty in a plain one: the words of all rows begin on one line. */}
      <span className="lean-said-list__tone">
        <ToneIcon tone={row.tone} />
      </span>
      <span className="lean-said-list__words">{row.shown}</span>
      <Button size="sm" onClick={() => void copy()}>
        {says === null ? COPY : says.split(':', 1)}
      </Button>
    </li>
  )
}

export function SaidEarlier() {
  const said = useSaid((s) => s.said)
  const open = useSaid((s) => s.open)
  const cut = useSaid((s) => s.cut)
  const title = useCommand(RECALL).title
  // The door of "Show recent messages": laid for as long as this button stands.
  useLayoutEffect(() => {
    layDoors({ saidEarlier: () => showSaidEarlier(true) })
    return () => layDoors({ saidEarlier: undefined })
  }, [])

  const { unread, rest } = listed(said)
  const error = unread.some((row) => row.tone === 'error')
  return (
    <Popover
      open={open}
      onOpenChange={showSaidEarlier}
      label={SAID_EARLIER}
      align="end"
      className="lean-said-list"
      trigger={
        <Button size="sm" className={unread.length > 0 || cut || open ? 'lean-said-earlier' : 'lean-said-earlier lean-said-earlier--away'} data-testid="lean-said-earlier" data-unread={unread.length > 0 ? (error ? 'error' : 'plain') : undefined} title={unread.length > 0 ? notReadYet(unread.length) : title} icon={error ? <ToneIcon tone="error" /> : undefined}>
          {SAID_EARLIER}
          {unread.length > 0 && <span className="lean-said-earlier__number"> {unread.length}</span>}
        </Button>
      }
    >
      <div className="lean-said-list__rows" data-status-hint={saidEarlierKeys(keyWord('Enter'))}>
        {unread.length > 0 && (
          <>
            <h3 className="lean-said-list__head">{NOT_READ_YET}</h3>
            <ul>
              {unread.map((row) => (
                <SaidRow key={row.key} row={row} />
              ))}
            </ul>
          </>
        )}
        <ul>
          {rest.map((row) => (
            <SaidRow key={row.key} row={row} />
          ))}
        </ul>
      </div>
    </Popover>
  )
}
