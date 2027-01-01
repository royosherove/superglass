import { oneLine } from '../../model/line'
import { htmlText } from './blockText'

/** What the page says in the place of a name where the drawing has none to say. */
export const UNNAMED = 'Untitled diagram'

/** The line in the head of a page that lays it out as wide as the screen: without it a phone lays the page out as wide as a computer's and shrinks it. */
export const AS_WIDE_AS_THE_SCREEN = '<meta name="viewport" content="width=device-width, initial-scale=1">'

/**
 * A whole page of HTML that already holds a block: the doctype, the language, the charset and the viewport,
 * the name of the drawing as the title and as a heading, then the block to the letter, and nothing else. The
 * page brings no style sheet and no script of its own, and names no address but the one in the block.
 *
 * A drawing may come from a stranger: its name is written on one line as the text of a page, in plain ASCII,
 * so that the page reads no mark of it as markup. The block is plain ASCII already, so the page is too.
 */
export function blockPage(name: string, block: string): string {
  const said = htmlText(oneLine(name) || UNNAMED)
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    AS_WIDE_AS_THE_SCREEN,
    `<title>${said}</title>`,
    '</head>',
    '<body>',
    `<h1>${said}</h1>`,
    block,
    '</body>',
    '</html>',
    '',
  ].join('\n')
}
