import { JSDOM } from 'jsdom'
import { makeBlock } from './makeBlock'
import type { BlockMade } from './makeBlock'
import type { BlockOptions } from './blockOptions'

/** A text made of characters by their numbers, so that no case types a hostile mark. */
export const marks = (...points: number[]): string => points.map((point) => String.fromCodePoint(point)).join('')

const [LESS, GREATER, AMPERSAND, SINGLE, DOUBLE, BACKSLASH, DOLLAR, BACKTICK, OPEN, CLOSE, PERCENT] = [0x3c, 0x3e, 0x26, 0x27, 0x22, 0x5c, 0x24, 0x60, 0x7b, 0x7d, 0x25].map((point) => marks(point))

/** Texts that a stranger may write into a diagram to leave the place where a block holds them, each with what it is. */
export const HOSTILE: readonly (readonly [what: string, text: string])[] = [
  ['quotation marks of both kinds', `a${SINGLE}b${DOUBLE}c${SINGLE}${SINGLE}${DOUBLE}${DOUBLE}`],
  ['an end of a single-quoted attribute and a tag', `${SINGLE}${GREATER}${LESS}img src=x onerror=alert(1)${GREATER}`],
  ['an end of a double-quoted attribute and a tag', `${DOUBLE}${GREATER}${LESS}img src=x onerror=alert(1)${GREATER}`],
  ['an end of the element and a script', `${LESS}/div${GREATER}${LESS}script${GREATER}alert(1)${LESS}/script${GREATER}`],
  ['a closing script word', `${LESS}/script${GREATER}${LESS}/SCRIPT ${GREATER}`],
  ['the start and the end of a comment', `${LESS}!-- a --${GREATER}${LESS}!--`],
  ['ampersands and references', `${AMPERSAND}#39;${AMPERSAND}apos;${AMPERSAND}lt;${AMPERSAND}amp;${AMPERSAND}#x27;${AMPERSAND}quot;${AMPERSAND}`],
  ['backslashes before quotation marks', `${BACKSLASH}${SINGLE}${BACKSLASH}${BACKSLASH}${DOUBLE}${BACKSLASH}u0027`],
  ['separators of lines and of paragraphs', `a${marks(0x2028)}b${marks(0x2029)}c${marks(0x0a, 0x0d, 0x85)}d`],
  ['halves of a pair that stand alone', `a${marks(0xd800)}b${marks(0xdfff)}${marks(0xdc00, 0xd800)}c`],
  ['a NUL and other controls', `a${marks(0)}b${marks(1, 8, 0x1b, 0x7f, 0x9f)}c`],
  ['marks that turn a line and marks that nobody sees', `a${marks(0x202e)}b${marks(0x202c, 0x200f, 0xfeff, 0x2060)}c`],
  ['letters outside ASCII and a pair', `Caf${marks(0xe9)} ${marks(0x65e5, 0x672c)} ${marks(0x1f600)}`],
  ['the dollar sign and the backtick around a word', `${DOLLAR}a ${DOLLAR}${OPEN}a${CLOSE} ${DOLLAR}(:) ${BACKTICK}:${BACKTICK} ${DOLLAR}${DOLLAR}${BACKTICK}`],
  ['the brackets that a template and a site generator read', `${OPEN}${OPEN} a ${CLOSE}${CLOSE} ${OPEN}${PERCENT} a ${PERCENT}${CLOSE} ${OPEN}${CLOSE}${OPEN}${DOUBLE}${CLOSE}`],
]

/** The equals sign. */
export const EQUALS = marks(0x3d)

/** A text whose words a tag reads as attributes with values, after a mark that ends an attribute in single quotation marks. */
export const AS_ATTRIBUTES = `${SINGLE} src${EQUALS}x onerror${EQUALS}alert(1) onload${EQUALS}alert(2) autofocus onfocus${EQUALS}alert(3) `

/** The text of a page as a block writes it, as the source of a pattern: a letter of ASCII, a digit or a blank as itself, any other character by its number. */
export const WRITTEN_AS_TEXT = '(?:[A-Za-z0-9 ]|&#x[0-9a-f]+;)*'

/** A made-up diagram that holds a text as its name, as a key and as values, at the top and inside. */
export const diagramWith = (text: string): object => ({ name: text, [text]: [text], inner: { [text]: text } })

/** The block of a diagram. It throws where none was made. */
export function blockOf(diagram: object, options?: BlockOptions): BlockMade {
  const made = makeBlock(diagram, options)
  if ('refused' in made) throw new Error(`No block was made: ${made.refused}.`)
  return made
}

/** The body of a page that holds a text, as a real parser of HTML reads it. Nothing of the page runs and nothing is fetched. */
export const bodyOf = (html: string): HTMLElement => new JSDOM(`<!doctype html><title>A report</title><body>${html}</body>`).window.document.body
