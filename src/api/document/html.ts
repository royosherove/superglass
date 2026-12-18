import { explanationHtml } from '../../model/explanationWords'
import type { DesignDocument, DocBlock, PictureAsked } from './types'
import { othersLine } from './words'

/**
 * The design document as ONE HTML file with everything inside: the words, each picture as inline SVG, a print
 * style. Pure. No script, and no address of anything outside but the links a person wrote in an explanation.
 * `htmlText` is THE ONE FUNCTION through which a person's words, and a line of the app, enter HTML.
 */

const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** A person's words, or a line of the app, as HTML text that reads as typed and makes no element; a line break is a `<br>`. */
export function htmlText(words: string): string {
  return words
    .replace(/[&<>"']/g, (mark) => ENTITIES[mark])
    .replace(/\r\n?|\n/g, '<br>')
}

/** The pictures of a document, each as the text of one SVG, by the key the document asks for it with. */
type DocumentPictures = Readonly<Record<string, string>>

/**
 * The markup of an SVG that is no text: a declaration that a file of its own begins with (with the space after
 * it), then what passes as it is (a comment, a stretch of character data), then an opening tag (its name, then
 * its attributes, each with a value in quotes). The text between tags and a closing tag are no match.
 */
const MARKUP = /(<\?xml[^<>]*\?>\s*|<!DOCTYPE[^<>]*>\s*)|(<!--[^]*?(?:-->|$)|<!\[CDATA\[[^]*?(?:\]\]>|$))|<[^\s/!?<>"'=]+(?:\s+[^\s/<>"'=]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*\/?>/gi
/** One attribute of an opening tag: the space before it, its name, its equals sign, its quote and its value. */
const ATTRIBUTE = /(\s+)([^\s/<>"'=]+)(\s*=\s*)(["'])([^]*?)\4/g
/** The attributes the page leaves out: the namespaces' addresses and what an SVG file carries for the tools that read it. */
const LEFT_OUT = /^(?:xmlns(?::[a-z]+)?|data-[a-z-]+)$/
/** The attributes that name another element of the picture by `url(#id)`. */
const NAMES_BY_URL: ReadonlySet<string> = new Set(['clip-path', 'fill', 'filter', 'marker-end', 'marker-mid', 'marker-start', 'mask', 'stroke', 'style'])

/** The value of an attribute as the page lays it, every id that it holds marked as this picture's; null where the page leaves the attribute out. */
function valueLaid(name: string, value: string, mark: string): string | null {
  if (LEFT_OUT.test(name)) return null
  if (name === 'id') return value === '' ? value : `${mark}${value}`
  if (name === 'href' || name === 'xlink:href') return /^#./.test(value) ? `#${mark}${value.slice(1)}` : value
  return NAMES_BY_URL.has(name) ? value.replace(/url\(#([^)]+)\)/g, `url(#${mark}$1)`) : value
}

/**
 * A picture's SVG as it stands inside the page: without the declaration a file of its own begins with, without
 * the namespaces' addresses (inside HTML an `<svg>` needs none: the file names no address a person did not
 * write), without the `data-` attributes an SVG file carries for the tools that read it (they hold the ids of
 * shapes and layers: a document holds none), and with every id of its own made this picture's, so that two
 * pictures in one page never share one. It is taken in tag by tag: the words between tags, and the value of
 * every attribute that names no id, stand as they are.
 */
export function inlineSvg(svg: string, index: number): string {
  const mark = `p${index}-`
  return svg.replace(MARKUP, (piece: string, declared?: string, aside?: string) => {
    if (declared !== undefined) return ''
    if (aside !== undefined) return piece
    return piece.replace(ATTRIBUTE, (_whole, space: string, name: string, equals: string, quote: string, value: string) => {
      const laid = valueLaid(name, value, mark)
      return laid === null ? '' : `${space}${name}${equals}${quote}${laid}${quote}`
    })
  })
}

/** The sizes of the words of a picture, as its tags name them. */
function wordSizes(svg: string): number[] {
  return [...svg.matchAll(MARKUP)]
    .flatMap(([piece, declared, aside]) => (declared === undefined && aside === undefined ? [...piece.matchAll(ATTRIBUTE)] : []))
    .filter(([, , name, , , value]) => name === 'font-size' && /^[\d.]+$/.test(value))
    .map(([, , , , , value]) => Number(value))
    .filter((size) => size > 0)
}

/** The width of the page's column on a screen, in px. */
const COLUMN = 820
/** The least a word inside a picture may stand tall in the column, in px: the app's own floor for a shape's name (src/scene/names). */
const WORD_FLOOR = 11
/** What two neighbouring parts of a cut picture both show, in the drawing's units: a shape at one part's edge stands whole in the next. */
const SHARED = 170

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The box a picture shows, in the drawing's units, read from its opening tag; null where it names none. */
function boxOf(open: string): Box | null {
  const numbers = /\sviewBox="([^"]+)"/.exec(open)?.[1].trim().split(/[\s,]+/).map(Number)
  if (numbers?.length !== 4 || !numbers.every(Number.isFinite) || numbers[2] <= 0) return null
  const [x, y, width, height] = numbers
  return { x, y, width, height }
}

/**
 * Where the parts of a picture `width` units wide begin, and how wide each is, for its smallest word (`least`
 * units tall as drawn) to stand at the floor in the column: ONE part where it does so whole, else as few as
 * keep it there, left to right, each sharing a stretch with the next.
 */
export function partsAcross(width: number, least: number): { starts: number[]; part: number } {
  const widest = (COLUMN * least) / WORD_FLOOR
  const count = Math.ceil(width / widest)
  if (count <= 1) return { starts: [0], part: width }
  const part = Math.min(widest, width / count + SHARED)
  const step = (width - part) / (count - 1)
  return { starts: Array.from({ length: count }, (_, at) => at * step), part }
}

const rounded = (value: number): number => Number(value.toFixed(2))

/** A picture's opening tag as a figure's: named by what it shows (a reader who cannot see it is told), and of `box` where it shows a part. */
function openingTag(open: string, says: string, box?: Box): string {
  const sized = box
    ? `width="${rounded(box.width)}" height="${rounded(box.height)}" viewBox="${[box.x, box.y, box.width, box.height].map(rounded).join(' ')}"${open.slice(4).replace(/\s(width|height|viewBox)="[^"]*"/g, '')}`
    : open.slice(5)
  return `<svg role="img" aria-label="${htmlText(says)}" ${sized}`
}

const figure = (svg: string, says: string): string => `<figure>${svg}<figcaption>${htmlText(says)}</figcaption></figure>`

/**
 * A picture as the page lays it: one figure, or, where it is too wide for its smallest word to be read at the
 * column's width, its parts from the left, each a figure. The drawing is written ONCE: the first part holds
 * it, the others show another stretch of that same one. An overview stands whole: its layers follow it, larger. Its own `<title>` (the drawing's name, the same for
 * every layer) gives way to what the figure shows.
 */
function figures(svg: string, index: number, { shows, overview }: Pick<PictureAsked, 'shows' | 'overview'>): string[] {
  const inline = inlineSvg(svg, index)
  const open = /<svg\b[^>]*>/.exec(inline)
  const end = inline.lastIndexOf('</svg>')
  if (!open || end < 0) return [figure(inline, shows)]
  const body = inline.slice(open.index + open[0].length, end).replace(/^\s*<title>[^<]*<\/title>\s*/, '')
  const box = boxOf(open[0])
  const sizes = wordSizes(body)
  const { starts, part } = box && sizes.length > 0 && !overview ? partsAcross(box.width, Math.min(...sizes)) : { starts: [0], part: 0 }
  if (!box || starts.length === 1) return [figure(`${openingTag(open[0], shows)}${body}</svg>`, shows)]
  const whole = `p${index}-whole`
  return starts.map((from, at) => {
    const says = `${shows} Part ${at + 1} of ${starts.length}, from the left.`
    const drawn = at === 0 ? `<g id="${whole}">${body}</g>` : `<use href="#${whole}"/>`
    return figure(`${openingTag(open[0], says, { ...box, x: box.x + from, width: part })}${drawn}</svg>`, says)
  })
}

/** The page's style: quiet type on white for the screen; in print upright A4, a layer on a new page, a shape's block kept whole. */
const STYLE = `
:root { color-scheme: light; }
body { margin: 0; background: #fff; color: #1b1f24; font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
main { max-width: ${COLUMN}px; margin: 0 auto; padding: 40px 28px 64px; }
h1 { font-size: 2.1em; line-height: 1.2; margin: 0 0 0.2em; }
h2 { font-size: 1.5em; line-height: 1.25; margin: 2em 0 0.5em; padding-top: 0.5em; border-top: 1px solid #d5dae0; }
h3 { font-size: 1.2em; margin: 1.6em 0 0.4em; }
h4, h5, h6 { font-size: 1em; margin: 1.3em 0 0.3em; }
p { margin: 0.5em 0; }
ul, ol { margin: 0.5em 0; padding-left: 1.5em; }
table { border-collapse: collapse; width: 100%; margin: 1em 0; font-size: 0.92em; }
th, td { border: 1px solid #d5dae0; padding: 6px 9px; text-align: left; vertical-align: top; }
th { background: #f2f4f7; }
figure { margin: 1em 0; }
figure svg { display: block; width: 100%; height: auto; border: 1px solid #d5dae0; border-radius: 4px; }
figcaption { font-size: 0.88em; color: #57606a; margin-top: 0.4em; }
img { max-width: 100%; height: auto; }
a { color: #0b57d0; }
.together { break-inside: avoid; }
.sheet { width: 100%; margin: 0; font-size: inherit; }
.sheet > thead > tr > td, .sheet > tfoot > tr > td, .sheet > tbody > tr > td { border: 0; padding: 0; }
@page { size: A4 portrait; margin: 0; }
@media print {
  main { max-width: none; padding: 0 16mm; }
  .sheet > thead > tr > td, .sheet > tfoot > tr > td { height: 15mm; }
  h2 { border-top: 0; }
  h2.page, h3.page { break-before: page; }
  h2.page + h3.page { break-before: avoid; }
  h1, h2, h3, h4, h5, h6 { break-after: avoid; }
  figure, tr { break-inside: avoid; }
  figure svg { max-height: 230mm; }
  a { color: inherit; }
}
`.trim()

interface Writer {
  pictures: DocumentPictures
  /** How many pictures were laid so far: each gets ids of its own. */
  laid: number
}

function table(head: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const cells = (tag: 'th' | 'td', row: readonly string[]): string => `<tr>${row.map((cell) => `<${tag}>${htmlText(cell)}</${tag}>`).join('')}</tr>`
  return `<table><thead>${cells('th', head)}</thead><tbody>${rows.map((row) => cells('td', row)).join('')}</tbody></table>`
}

/** One block as elements. A picture that was not handed in is left out: its words stand around it all the same. */
function elements(block: DocBlock, writer: Writer): string[] {
  switch (block.block) {
    case 'heading':
      return [`<h${block.level}${block.page ? ' class="page"' : ''}>${htmlText(block.words)}</h${block.level}>`]
    case 'words':
      return [`<p>${htmlText(block.words)}</p>`]
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul'
      return [`<${tag}>${block.items.map((item) => `<li>${htmlText(item)}</li>`).join('')}</${tag}>`]
    }
    case 'table':
      return [table(block.head, block.rows)]
    case 'others':
      return [`<p>${htmlText(othersLine(block))}</p>`]
    case 'picture': {
      if (!Object.hasOwn(writer.pictures, block.key)) return []
      writer.laid += 1
      return figures(writer.pictures[block.key], writer.laid, block)
    }
    case 'explanation':
      return explanationHtml(block.blocks, { level: block.level, text: htmlText })
    case 'together':
      return [`<div class="together">\n${block.blocks.flatMap((inner) => elements(inner, writer)).join('\n')}\n</div>`]
  }
}

/**
 * The whole document as one HTML file. `pictures` holds the SVG of each picture the document asks for (the page
 * and the server make them with the export's `renderSvg`); one that is absent is left out.
 *
 * The body is one table of one cell with an empty head and foot: in print a browser repeats those on every
 * page, which gives each page its upper and lower margin while `@page` has none, so that the browser has no
 * room for a head and a foot of its own.
 */
export function documentHtml(document: DesignDocument, pictures: DocumentPictures = {}): string {
  const writer: Writer = { pictures, laid: 0 }
  const body = document.sections.map((section) => `<section>\n${section.blocks.flatMap((block) => elements(block, writer)).join('\n')}\n</section>`).join('\n')
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${htmlText(`${document.name}: design document`)}</title>`,
    `<style>\n${STYLE}\n</style>`,
    '</head>',
    '<body>',
    '<table class="sheet"><thead><tr><td></td></tr></thead><tbody><tr><td>',
    '<main>',
    body,
    '</main>',
    '</td></tr></tbody><tfoot><tr><td></td></tr></tfoot></table>',
    '</body>',
    '</html>',
    '',
  ].join('\n')
}
