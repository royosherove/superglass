import { runCommand } from '../../commands/registry'
import './case.css'
import { CASE_OPEN } from './commands'
import { OPEN_TITLE } from './words'

/**
 * The way into the business case from Simulate's card: the command's own title, one press. It stands in the
 * card's line of "More" and is a link of the card's own kind (`sim-card-link`), so the card keeps its height.
 */
export function CaseButton() {
  return (
    <button type="button" data-k-control="" className="sim-card-link case-link" data-part="case" onClick={() => runCommand(CASE_OPEN)}>
      {OPEN_TITLE}
    </button>
  )
}
