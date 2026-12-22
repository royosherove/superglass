import { VIEWER_BASE } from '../../../embed/block/blockAddress.mjs'
import { NAME } from '../../../name.mjs'

/**
 * What the Export window says of the row Embed in HTML and of its panel, always. This file imports the name and
 * the address alone, so that whatever quotes a word of the panel reads it here.
 */

/** The words of the row and of its panel. The name of the product and the host of the viewer are read where they are typed once. */
export const EMBED_WORDS = {
  group: 'Web page',
  row: 'Embed in HTML',
  about: 'A live diagram for your own page',
  lead: 'Paste this into a page of your own. The diagram shows there in 2D and 3D: people can look around and zoom, and cannot change it.',
  loads: `A page with this block needs the internet: it loads the ${NAME.display} viewer from ${new URL(VIEWER_BASE).host} when it opens.`,
  holds: 'The block holds the whole diagram, also what the page does not show at first (hidden layers, notes, decisions, kept runs): whoever can read the page can read all of it.',
  opensIn: 'Opens in',
  height: 'Height',
  pastViewer: 'This diagram is too large for the embedded viewer: a page with this block shows a sentence in place of the diagram.',
  field: 'The block to paste',
  copyBlock: 'Copy the block',
  copyScriptLine: 'Copy the script line',
  copyDiv: 'Copy the div',
  close: 'Close',
} as const
