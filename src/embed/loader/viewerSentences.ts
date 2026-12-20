import { NAME } from '../../name.mjs'
import type { Unshown } from './loaderStates.ts'

/**
 * What a person reads where a diagram is not shown: one sentence for each state that says why. The frame of
 * a block shows the sentence in the place of the diagram; where the script of the page finds the state
 * before it lays a frame, it lays the same sentence into the block.
 */
export const SENTENCES: Readonly<Record<Unshown, string>> = {
  'no JSON': 'This diagram is damaged and cannot be shown.',
  'no diagram': `This cannot be shown as ${NAME.article} ${NAME.display} diagram.`,
  'too long': 'This diagram is too large to show in a page.',
  newer: `This diagram was made by a newer ${NAME.display} and cannot be shown here.`,
  'no graphics': 'This browser has no 3D graphics, so the diagram cannot be shown.',
}
