import { parseArtwork, serializeArtwork } from '../art/parse'
import type { Fields } from './fields'

/**
 * The one judge of a picture that was sent: the text an operation brings in "artSvg", for a new shape
 * (`addShape`) and for a shape that gets a new picture (`updateShape`). What the artwork format takes is
 * `src/art/parse.ts`'s to say; this says what an operation does with it: the limit, the refusal, the warnings,
 * and that the document keeps the picture as it was understood. The limit holds the text that came and the text
 * that is kept: a drawing opens a picture again only within it.
 */

/** The same limit the document validator holds a shape's own artwork to. */
const ARTWORK_MAX = 300_000

/** How many of a picture's problems an answer spells out, from the first on. */
const PROBLEMS_SAID = 4

/** The one warning of a picture whose gradient the drawing keeps while every painter draws it in one colour. */
const ONE_COLOUR = '"artSvg": a gradient is kept and drawn in its middle colour.'

/** The picture an operation was sent, as text; undefined when it brought none. A text over the limit is refused here. */
export function readSentArtwork(f: Fields): string | undefined {
  return f.text('artSvg', { max: ARTWORK_MAX, empty: false })
}

/** A sent picture as judged: what the document keeps and what the answer warns of, or why it cannot be used. */
export type JudgedArtwork = { artSvg: string; warnings: string[] } | { refusal: string }

/**
 * Why a picture cannot be used, in a few sentences however many problems it has: a picture may hold as many
 * as it has elements. The first of them, how many are not listed, and the last, which is the parser's reason
 * that nothing can be drawn.
 */
function whyRefused(problems: readonly string[]): string {
  const unlisted = problems.length - PROBLEMS_SAID - 1
  if (unlisted <= 0) return problems.join(' ') || 'nothing in it can be drawn.'
  return [...problems.slice(0, PROBLEMS_SAID), `${unlisted} more ${unlisted === 1 ? 'problem is' : 'problems are'} not listed.`, problems[problems.length - 1]].join(' ')
}

export function judgeSentArtwork(sent: string): JudgedArtwork {
  const parsed = parseArtwork(sent)
  if (!parsed.artwork) {
    return {
      refusal:
        `"artSvg" cannot be used as artwork: ${whyRefused(parsed.problems)} ` +
        'Artwork is SVG text with a viewBox and plain shapes (path, rect, circle, ellipse, polygon, polyline, line) with fills; docs/api.md shows one.',
    }
  }
  // What is kept is the picture as it was understood, written out plain: the document holds what the answer
  // says it holds, and nothing that was ignored (a script, an event handler, a picture from elsewhere).
  const artSvg = serializeArtwork(parsed.artwork)
  if (artSvg.length > ARTWORK_MAX) {
    return {
      refusal:
        `"artSvg" is too long as it would be kept (${artSvg.length} characters; the limit is ${ARTWORK_MAX}): ` +
        'the drawing keeps a picture written out plain, which can be longer than the text that was sent.',
    }
  }
  const runs = parsed.artwork.elements.some((element) => element.run) ? [ONE_COLOUR] : []
  return {
    artSvg,
    warnings: [...runs, ...parsed.problems.slice(0, PROBLEMS_SAID).map((problem) => `"artSvg": ${problem}`)],
  }
}
