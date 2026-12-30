import { currentDoc } from '../../../commands/context'
import type { CommandDef } from '../../../commands/meta'
import { CHECK_HINT, CHECK_TITLE, FIX_HINT, FIX_TITLE, NO_SHAPES } from './foundSaid'

export const CHECK_COMMAND = 'arrange.checkPicture'
export const FIX_COMMAND = 'arrange.fixLines'

const hasShapes = (): boolean => Object.keys(currentDoc().nodes).length > 0

/** The two rows of the list of commands; what they do comes when one is run (./pictureCheck.ts). */
export function pictureCheckCommands(): CommandDef[] {
  return [
    {
      id: CHECK_COMMAND,
      title: CHECK_TITLE,
      group: 'Arrange',
      keywords: 'check problems warnings hard to read',
      run: async () => (await import('./pictureCheck')).checkPicture(),
      enabled: hasShapes,
      meta: { hint: CHECK_HINT, unavailable: NO_SHAPES },
    },
    {
      id: FIX_COMMAND,
      title: FIX_TITLE,
      group: 'Arrange',
      keywords: 'fix repair mend connectors',
      run: async () => (await import('./pictureCheck')).fixLinesAndLayers(),
      enabled: hasShapes,
      meta: { hint: FIX_HINT, unavailable: NO_SHAPES },
    },
  ]
}
