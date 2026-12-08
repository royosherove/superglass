import type { KindWork } from '../kinds'
import { checkViewContent } from './check'
import { says, shows } from './text'
import type { ViewContent } from './types'

/**
 * The work of the kind `view`: its check, its sentence for the card that asks, and what a view would show, as
 * text, for an agent's try. Loaded late in the tab (`viewWork` of ./kind.ts): it brings the vocabulary, the fill
 * and Simulate's table of shapes, none of which is in the first download. The server and the command line wait
 * for it once when they start.
 */
export const viewWork: KindWork<ViewContent> = {
  check: checkViewContent,
  says,
  shows,
}
