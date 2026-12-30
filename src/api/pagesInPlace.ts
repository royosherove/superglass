import { show } from './fields'
import { NONE_REPLACED, saidThen, withoutEnd } from './refusedEnds'

/** A page of a file of which several diagrams are made: its place among the pages of the file, from 1, and the name of its diagram. */
export interface PageMade {
  number: number
  name: string
}

/** That the words after it are about one page. What a refusal says of the one diagram that it was about is left out: the file has an end of its own. */
const ofPage = ({ number, name }: PageMade, why: string): string => `Page ${number} (${show(name)}): ${withoutEnd(why)}`

/** Said where every page was asked before the first was written, and one is refused. */
export const pageRefused = (page: PageMade, why: string): string => saidThen(ofPage(page, why), NONE_REPLACED)

/** That a page which was refused has no diagram, nor have the `after` pages that follow it. */
const notMade = (after: number): string => `This page was not made${after === 0 ? '' : `, nor the ${after === 1 ? 'one' : after} after it`}.`

/**
 * Said where a page failed once others were written: why, then what was said of each of those, with the way back
 * of one that was replaced. `after`: how many pages were to follow, left out where it is not known what came of
 * this one, as where the server went away. `again`: what is to be done once more, where the pages before it are
 * left as they are.
 */
export const pageFailed = (page: PageMade, why: string, before: readonly string[], { after, again }: { after?: number; again?: string }): string =>
  [
    after === undefined ? ofPage(page, why) : saidThen(ofPage(page, why), notMade(after)),
    'The pages before it:',
    ...before,
    ...(again === undefined ? [] : [`Once that is cured, ${again} again leaves these as they are.`]),
  ].join('\n')
