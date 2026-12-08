import { currentDoc } from '../../commands/context'
import { onlyIn } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { BACK_HINT, BACK_KEYWORDS, BACK_TITLE, LANES_HINT, LANES_KEYWORDS, LANES_TITLE, NO_SHAPES } from '../../lanes/words'
import { arrangeInLanes, putShapesBack, whyNotBack } from './actions'
import { LANES_BACK_ID, LANES_TEAM_ID } from './ids'

/**
 * The two commands of the lanes (./actions.ts). Neither has a key: they are found in the list of commands
 * ("lanes", "swimlanes", "by lane"; the way back by "lanes back") and in Factory > Shapes show. Of AI factory alone: in
 * Basic they are greyed and say so.
 */

const hasShapes = (): boolean => Object.keys(currentDoc().nodes).length > 0

export function laneCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: LANES_TEAM_ID,
      title: LANES_TITLE,
      group: 'Factory',
      keywords: LANES_KEYWORDS,
      enabled: hasShapes,
      run: arrangeInLanes,
      meta: { hint: LANES_HINT, unavailable: () => (hasShapes() ? undefined : NO_SHAPES) },
    },
    {
      id: LANES_BACK_ID,
      title: BACK_TITLE,
      group: 'Factory',
      keywords: BACK_KEYWORDS,
      enabled: () => whyNotBack() === null,
      run: putShapesBack,
      meta: { hint: BACK_HINT, unavailable: () => whyNotBack() ?? undefined },
    },
  ])
}
