import { cutTo, insideCurlyMarks, oneLine } from '../../model/line'

/**
 * The two texts of a block that hold words of a diagram: the JSON inside the attribute and the sentence inside
 * the element. A diagram may come from a stranger, and the block stands in a page of a person's own: both
 * texts are written so that no word of the diagram is read by the page as anything but text.
 */

/** A text of JSON as it is written: from its quotation mark to the next one that no backslash stands before. */
const TEXT_OF_JSON = /"[^"\\]*(?:\\.[^"\\]*)*"/g

/**
 * Inside a text of JSON, what is not written as itself: what is no plain character of ASCII, the five that HTML
 * reads as more than a letter (the ampersand, the single quotation mark, the two angle brackets and the equals
 * sign), and the five that a shell, a template or a site generator reads as more than one (the dollar sign, the
 * backtick, the two curly brackets and the percent sign).
 */
const NOT_PLAIN = /[^ -~]|[&'<>=$`{}%]/g

/** A unit of a text as JSON escapes it by its number. */
const jsonEscape = (unit: string): string => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`

/**
 * A value as JSON in plain ASCII. Inside its texts every character outside ASCII and every mark that a page, a
 * shell, a template or a site generator reads as more than a letter is written as the escape of JSON for it:
 * the same JSON to every reader of JSON. So HTML reads every character of it inside single quotation marks as
 * itself, and it holds no equals sign, no dollar sign, no backtick and no percent sign at all. The curly
 * brackets that stay are those of the JSON's own objects: after an opening one stands a quotation mark or a
 * closing one.
 */
export function asciiJson(value: unknown): string {
  return JSON.stringify(value).replace(TEXT_OF_JSON, (text) => text.replace(NOT_PLAIN, jsonEscape))
}

/** What the text of a page may not hold as a reference to its number: a control, and a half of a pair that stands alone. */
const noLetter = (point: number): boolean => point < 0x20 || (point >= 0x7f && point <= 0x9f) || (point >= 0xd800 && point <= 0xdfff)

/** The mark that stands where a character cannot be shown. */
const REPLACEMENT = 0xfffd

/**
 * A character as the text of a page: a letter of ASCII, a digit or a blank as it is, any other by its number.
 * So the text holds no mark that HTML reads as markup, and none that Markdown reads where the page is written in it.
 */
function asHtml(character: string): string {
  if (/^[A-Za-z0-9 ]$/.test(character)) return character
  const point = character.codePointAt(0) ?? REPLACEMENT
  return `&#x${(noLetter(point) ? REPLACEMENT : point).toString(16)};`
}

/** A text as the text of an HTML page, in plain ASCII: the page shows its characters and reads none of them as markup. */
export function htmlText(text: string): string {
  return Array.from(text, asHtml).join('')
}

/** The most of a diagram's name that the sentence says, in characters. */
const LONGEST_NAME_SAID = 80

/** A diagram's name as a sentence says it: on one line, without the marks that turn a line or that nobody sees, cut to its bound. Empty where the diagram has no name to say. */
function nameSaid(diagram: object): string {
  const name: unknown = Object.hasOwn(diagram, 'name') ? (diagram as { name?: unknown }).name : undefined
  if (typeof name !== 'string') return ''
  const line = oneLine(name)
  const cut = cutTo(line, LONGEST_NAME_SAID)
  return insideCurlyMarks(cut.length < line.length ? `${cut}…` : cut)
}

/**
 * The sentence that stands inside the element of a block, as the text of an HTML page: it says which diagram
 * belongs there until the viewer has drawn it, and for good where the page runs no script.
 */
export function sentenceOf(diagram: object): string {
  const name = nameSaid(diagram)
  return htmlText(name === '' ? 'A diagram shows here when this page runs its script.' : `The diagram “${name}” shows here when this page runs its script.`)
}
