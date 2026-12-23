import { without } from './parse'

/**
 * What the text of a picture can say that the artwork format does not read. The strict reader takes such a text
 * with no word, and a browser may draw it as something else or as nothing. So the importer redraws such a
 * picture, and a check of a pack says a line of it.
 *
 * Every look here is one walk over the text: no pattern goes back over letters that it has read.
 */

/** Root attributes that change nothing about how the picture is drawn. */
const HARMLESS_ROOT = /^(xmlns(:.*)?|viewbox|width|height|version|id|class|x|y|preserveaspectratio|baseprofile|xml:space|xml:lang|role|focusable|enable-background|aria-.*|data-.*)$/

/** Where an svg element begins. */
const SVG_BEGINS = /<svg\b/i

/** A name of an attribute, taken whole, with "=" after it or without: no letter of it is read as the start of another name. */
const NAME = /([A-Za-z_:][-A-Za-z0-9_:.]*)(\s*=)?/g

const CDATA_BEGINS = '<![CDATA['

/** The root of a picture: what it says between its tag and the first ">" after it, and where its inside begins. None where no root is closed. */
function rootOf(source: string): { says: string; inside: number } | null {
  const begins = SVG_BEGINS.exec(source)
  if (!begins) return null
  const ends = source.indexOf('>', begins.index)
  return ends < 0 ? null : { says: source.slice(begins.index + begins[0].length, ends), inside: ends + 1 }
}

/** True where every attribute with a value among these is one of the harmless list. */
function onlyHarmless(says: string): boolean {
  for (const [, name, valued] of says.matchAll(NAME)) {
    if (valued && !HARMLESS_ROOT.test(name.toLowerCase())) return false
  }
  return true
}

/** True where the picture has a root and its root says harmless attributes alone. `source` is the text without its comments. */
export function rootIsHarmless(source: string): boolean {
  const root = rootOf(source)
  return root !== null && onlyHarmless(root.says)
}

/** What a picture can say past the format, in the order in which it is looked for: on its root, an svg element inside, a CDATA section. */
export type SaysPastFormat = 'root' | 'inner' | 'cdata'

/** The first of the three that the text of a picture says, or null where it says none. A comment says nothing. */
export function saysPastFormat(text: string): SaysPastFormat | null {
  const source = without(text, /<!--/g, '-->')
  const root = rootOf(source)
  if (root === null) return null
  if (!onlyHarmless(root.says)) return 'root'
  if (SVG_BEGINS.test(source.slice(root.inside))) return 'inner'
  return source.includes(CDATA_BEGINS) ? 'cdata' : null
}
