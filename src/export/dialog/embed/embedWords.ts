import { VIEWER_BASE } from '../../../embed/block/blockAddress.mjs'
import { VIEWER_NOT_YET } from '../../../embed/block/viewerNotYet.ts'
import { NAME } from '../../../name.mjs'

/**
 * What the Export window says of the row Embed in HTML and of its panel, always. This file imports the name, the
 * address and the sentence of a viewer that is not published, which the command line and the tool of an agent
 * say too, and nothing else, so that whatever quotes a word of the panel reads it here.
 */

/**
 * The stack of the panel: the whole block first, then its two parts in the order in which a block holds them,
 * which is the order in which they stand in a page. `part` names the text of the maker that the card shows and
 * copies; `goes` says where it is pasted.
 */
export const EMBED_STACK = [
  { part: 'block', number: null, name: 'The whole block', goes: 'Paste it where the diagram should show: it is parts 1 and 2 together.', field: 'The block to paste', copy: 'Copy the block' },
  { part: 'div', number: 1, name: 'The diagram', goes: 'Paste it where the diagram should show; a page can hold several diagrams.', field: 'Part 1 to paste', copy: 'Copy part 1' },
  { part: 'scriptLine', number: 2, name: 'The viewer', goes: 'Paste it once, after the last diagram: one line shows every diagram of the page.', field: 'Part 2 to paste', copy: 'Copy part 2' },
] as const

/** The words of the row and of its panel. The name of the product and the host of the viewer are read where they are typed once. */
export const EMBED_WORDS = {
  group: 'Web page',
  row: 'Embed in HTML',
  about: 'A live diagram for your own page',
  lead: 'Paste this into a page of your own. The diagram shows there in 2D and 3D: people can look around and zoom, and cannot change it.',
  /** Said at the head of the panel once the viewer is published; until then `notYet` stands there. */
  loads: `A page with this block needs the internet: it loads the ${NAME.display} viewer from ${new URL(VIEWER_BASE).host} when it opens.`,
  notYet: VIEWER_NOT_YET,
  holds: 'The block holds the whole diagram, also what the page does not show at first (hidden layers, notes, decisions, kept runs and the files of a factory folder it was made from): whoever can read the page can read all of it.',
  opensIn: 'Opens in',
  height: 'Height',
  pastViewer: 'This diagram is too large for the embedded viewer: a page with this block shows a sentence in place of the diagram.',
  field: EMBED_STACK[0].field,
  copyBlock: EMBED_STACK[0].copy,
  sheet: 'Your page',
  savePage: 'Save as an HTML page',
  /** Said by the button that saves a page once the viewer is published; until then `pageNotYet` stands there. */
  pageIs: 'A complete page that already holds this diagram: like the block, it needs the internet to show it.',
  pageNotYet: 'The saved page shows no diagram until the viewer is published.',
  close: 'Close',
} as const

/**
 * What the panel says of the viewer, at its head and by the button that saves a page. While the viewer is not
 * published a page shows no diagram, and both places say so in the place of what they say of a viewer that
 * answers. It is a state of the product and not of the drawing: the block is copied and the page is saved all
 * the same, for whoever prepares a page.
 */
export function viewerSaid(published: boolean): { head: string; byPage: string } {
  return published ? { head: EMBED_WORDS.loads, byPage: EMBED_WORDS.pageIs } : { head: EMBED_WORDS.notYet, byPage: EMBED_WORDS.pageNotYet }
}
