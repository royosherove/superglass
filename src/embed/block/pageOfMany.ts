import { cutTo, oneLine } from '../../model/line'
import { UNNAMED } from './blockPage'
import { htmlText } from './blockText'

/** What the page is called where it is given no title. */
export const TITLE_OF_MANY = 'Diagrams'

/** What stands in the place of a diagram that makes a longer block than a block may be. */
export const NOT_ON_THE_PAGE = 'Not on this page: it is too large.'

/** The most that the HTML of several diagrams holds: 50 MB. A page that is longer takes a browser long to read. */
export const MOST_OF_MANY = 50_000_000

/** The most of a name that the list at the head of the page says, in characters. The heading over the diagram has it whole. */
const LONGEST_IN_THE_LIST = 80

/** The one style of the page: light or dark as the reader's computer is, one column as wide as a screen holds, and the list in as many columns as fit. */
const STYLE = [
  ':root{color-scheme:light dark}',
  'body{max-width:72rem;margin:0 auto;padding:1.5rem 1rem;font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}',
  'h1{font-size:1.75rem;line-height:1.25;margin:0 0 1rem}',
  'h2{font-size:1.25rem;line-height:1.25;margin:0 0 .75rem}',
  'ol{columns:16rem;margin:0;padding-left:2rem}',
  'section{margin-top:3rem}',
].join('')

/** A diagram of the page: its name, and the element of its block where the page holds it. */
export interface DiagramOnPage {
  name: string
  element?: string
}

/**
 * A whole page of HTML with several diagrams: a title, a list of the names that jump, each diagram under its
 * name, then the script line, once for all of them. The page has no script of its own and names no address but
 * the one in the script line.
 *
 * A diagram may come from a stranger: each name is written on one line as the text of a page, in plain ASCII,
 * and a place on the page is named by its number, so no name is read as markup or as an address. The elements
 * are plain ASCII already, so the page is too.
 */
export function pageOfMany(title: string, diagrams: readonly DiagramOnPage[], scriptLine: string): string {
  const named = diagrams.map(({ name, element }) => ({ name: oneLine(name) || UNNAMED, element }))
  const titled = htmlText(oneLine(title) || TITLE_OF_MANY)
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${titled}</title>`,
    `<style>${STYLE}</style>`,
    '</head>',
    '<body>',
    `<h1>${titled}</h1>`,
    '<nav aria-label="Diagrams">',
    '<ol>',
    ...named.map(({ name }, at) => `<li><a href="#d-${at + 1}">${htmlText(inTheList(name))}</a></li>`),
    '</ol>',
    '</nav>',
    ...named.flatMap(({ name, element }, at) => [`<section id="d-${at + 1}">`, `<h2>${htmlText(name)}</h2>`, element ?? `<p>${NOT_ON_THE_PAGE}</p>`, '</section>']),
    scriptLine,
    '</body>',
    '</html>',
    '',
  ].join('\n')
}

function inTheList(name: string): string {
  const cut = cutTo(name, LONGEST_IN_THE_LIST)
  return cut.length < name.length ? `${cut}…` : cut
}
