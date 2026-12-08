import { saidInUse } from '../../chrome/leanPlace'
import { Tooltip } from '../../kit'
import { useNotMeantToRun } from './actions'
import { CHIP, CHIP_TIP } from './words'
import './picture.css'

/** The strip's words while the drawing is marked as not meant to run as a factory; nothing for every other drawing. */
export function RestChip() {
  if (!useNotMeantToRun()) return null
  return (
    <Tooltip content={saidInUse(CHIP_TIP)} side="bottom">
      <span className="factory-rest-chip" data-testid="factory-rest-chip" tabIndex={0}>
        {CHIP}
      </span>
    </Tooltip>
  )
}
