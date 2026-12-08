import { onlyIn } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { useDoc } from '../../store/docStore'
import { LEAST_PERCENT, MOST_PERCENT, setStepBack, stepBackOf } from './stepBack'
import { AT_ITS_END, standsAt, TITLES } from './words'

/** One press of "more" or "less" moves the level by this many per cent. */
const PRESS = 10
const KEYWORDS = 'dim dimmed fade faint spotlight step back level contrast story lit readable background'

const now = () => stepBackOf(useDoc.getState().doc)
const says = (): string => standsAt(now().percent, now().byHand)

/**
 * How far the rest steps back while a step is lit, in the list of commands under the words a person would type
 * ("dim", "step back", "spotlight"): automatic, further, less. Each is one undo step; the row of the Diagram panel
 * ("While a step is lit") is the same setting for the pointer. AI factory's alone: in Basic nothing steps back.
 */
export function stepBackCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: 'look.stepBack.auto',
      title: TITLES.auto,
      group: 'Style',
      keywords: `${KEYWORDS} automatic auto`,
      run: () => setStepBack('auto'),
      checked: () => !now().byHand,
      meta: { hint: says },
    },
    {
      id: 'look.stepBack.more',
      title: TITLES.more,
      group: 'Style',
      keywords: `${KEYWORDS} darker fainter`,
      run: () => setStepBack(now().percent - PRESS),
      enabled: () => now().percent > LEAST_PERCENT,
      meta: { hint: says, unavailable: AT_ITS_END.more },
    },
    {
      id: 'look.stepBack.less',
      title: TITLES.less,
      group: 'Style',
      keywords: `${KEYWORDS} brighter stronger`,
      run: () => setStepBack(now().percent + PRESS),
      enabled: () => now().percent < MOST_PERCENT,
      meta: { hint: says, unavailable: AT_ITS_END.less },
    },
  ])
}
