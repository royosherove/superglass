import type { MouseEvent } from 'react'
import type { WayOn } from '../../../factory/engine/types'
import { Button } from '../../kit'
import { dropFocus } from '../../kit/focus'
import { takeWay } from './actions'
import { WHERE_TO } from './question'
import type { Question } from './question'

/**
 * The question of a press that added no step, on the stage card where the press was made
 * (a person who looks at the button they pressed must see it answer): what to choose, and
 * under it one button for each way that counts, by the name its row has in the Story tab. The way Return takes
 * wears the key, as the ring marks its row. A press on a way is the row's own deed.
 *
 * It stands for as long as the question does (./question.ts), which is while the tab's rows hold the keyboard.
 * So a press here leaves the keyboard with the rows until the click has landed: the buttons would else be gone
 * from under the pointer.
 */

/** The most ways the card offers; of more it offers one fewer, and says where the others are. */
const MOST = 5

function keepKeyboardInRows(e: MouseEvent): void {
  e.preventDefault()
}

/** The step along the way, as its row adds it; the keyboard is the stage's again, as after a press on a row. */
function take(way: WayOn): void {
  takeWay(way)
  dropFocus()
}

export function AskedOnCard({ question }: { question: Question }) {
  const { ways, takes } = question
  const offered = ways.length > MOST ? ways.slice(0, MOST - 1) : ways
  const more = ways.length - offered.length
  return (
    <div className="story-work__ask" role="group" aria-label={WHERE_TO} data-testid="work-ask" onMouseDown={keepKeyboardInRows}>
      <p className="story-work__asks">{WHERE_TO}:</p>
      {offered.map((row, at) => (
        <Button key={at} size="sm" shortcut={row === takes ? 'Enter' : undefined} onClick={() => take(row.way)}>
          {row.name}
        </Button>
      ))}
      {more > 0 && <p className="story-work__line">{more} more are listed in the Story tab.</p>}
    </div>
  )
}
