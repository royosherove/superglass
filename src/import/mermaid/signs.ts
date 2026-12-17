/** Where the walk stands in the text, and where the statement that it reads ends. */
export interface Place {
  readonly text: string
  at: number
  /** The line end or `;` that ends the statement, or the end of the text. Words in quotes may run past it: then it is found anew. */
  stop: number
}

export const isBlank = (sign: string | undefined): boolean => sign === ' ' || sign === '\t'
export const endsLine = (sign: string | undefined): boolean => sign === '\n' || sign === '\r'

/** The first place from here that holds no blank. */
export function pastBlanks(text: string, from: number): number {
  let at = from
  while (isBlank(text[at])) at++
  return at
}

/** The first place from here that holds no blank and no line end. */
export function pastSpace(text: string, from: number): number {
  let at = from
  while (isBlank(text[at]) || endsLine(text[at])) at++
  return at
}

/** The end of the line that holds this place. */
export function lineEndFrom(text: string, from: number): number {
  let at = from
  while (at < text.length && !endsLine(text[at])) at++
  return at
}

/** The end of a statement that holds this place: the next line end or `;`. */
export function stopFrom(text: string, from: number): number {
  let at = from
  while (at < text.length && !endsLine(text[at]) && text[at] !== ';') at++
  return at
}

/** How many times one sign stands in a row from here. */
export function runOf(text: string, from: number, sign: string): number {
  let at = from
  while (text[at] === sign) at++
  return at - from
}

/** Steps over the blanks at the place. */
export function blanks(place: Place): void {
  place.at = pastBlanks(place.text, place.at)
}

/** Where one of the marks next stands before the statement ends, and which: the nearest; null where none does. */
export function seek(place: Place, marks: readonly string[]): { at: number; mark: string } | null {
  for (let at = place.at; at < place.stop; at++) {
    const mark = marks.find((one) => place.text.startsWith(one, at))
    if (mark !== undefined && at + mark.length <= place.stop) return { at, mark }
  }
  return null
}

/**
 * The words in double quotes that begin at the place, to the next quote, over line ends and `;` too; where no quote
 * follows, to the end of the text. The walk then stands after them.
 */
export function quoted(place: Place): string {
  const close = place.text.indexOf('"', place.at + 1)
  const end = close < 0 ? place.text.length : close
  const words = place.text.slice(place.at + 1, end)
  moveTo(place, Math.min(place.text.length, end + 1))
  return words
}

/** Stands the walk at a later place; where that lies past the end of the statement, the statement ends later. */
export function moveTo(place: Place, at: number): void {
  place.at = at
  if (at > place.stop) place.stop = stopFrom(place.text, at)
}

/**
 * The words that stand at the place up to one of the marks that close them: in double quotes, or plain, where they
 * end at the first such mark of the statement. The walk then stands after the mark. Null where no mark closes them;
 * words in quotes that never close are closed by the end of the text.
 */
export function wordsUpTo(place: Place, marks: readonly string[]): { words: string; mark: string } | null {
  const { text } = place
  const first = pastBlanks(text, place.at)
  if (text[first] === '"') {
    place.at = first
    const words = quoted(place)
    blanks(place)
    if (place.at >= text.length) return { words, mark: marks[0] }
    const mark = marks.find((one) => text.startsWith(one, place.at))
    if (mark === undefined) return null
    place.at += mark.length
    return { words, mark }
  }
  const found = seek(place, marks)
  if (!found) return null
  const words = text.slice(place.at, found.at).trim()
  place.at = found.at + found.mark.length
  return { words, mark: found.mark }
}
