import { MORE } from '../../factory/words/leanLines'
import { MenuButton } from '../kit'
import { MORE_HOLDER } from './leanCommands'
import { moreList } from './moreRows'

/*
 * THE END OF THE SIMPLE UI's (UI-v2's) PLACE LINE: in every place "More", a button that opens the list of what
 * the place holds deeper than the two lines (./moreRows.ts) and never gives way. Nothing stands before it: the
 * panel under the drawing of a place is a row of that list, with its key, in every place alike (a door to it
 * that stood here in Observe and in Phases came and went with the line's room, and could not be learned).
 */

/** The line's end: "More". */
export function PlaceEnd() {
  return (
    <span className="lean-place__end">
      {/* In a holder that the command "More of this place" finds the button by. */}
      <span className="lean-more" data-testid={MORE_HOLDER}>
        <MenuButton label={MORE} items={moreList} align="end" size="sm" />
      </span>
    </span>
  )
}
