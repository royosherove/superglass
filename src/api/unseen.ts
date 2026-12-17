import { OBEYED } from './fields'

/** A selector chooses how the character before it is drawn and draws nothing itself. */
const SELECTOR = /\p{Variation_Selector}/u

/** A pictograph: right behind one a selector chooses the emoji's coloured form, and one stays there. */
const PICTOGRAPH = /\p{Extended_Pictographic}/u

/** A character of the app's list of invisible ones: the list's own expression, asked of one character. */
const LISTED = new RegExp(OBEYED.source, 'u')

/** What may go: half of a pair that stands alone, a character of the list, a selector. A text that holds none is answered as it is. */
const MAY_GO = new RegExp(`\\p{Cs}|${OBEYED.source}|${SELECTOR.source}`, 'u')

/** A letter, a digit, a sign or a punctuation mark of any script. */
const SEEN = /[\p{L}\p{N}\p{S}\p{P}]/u

const KEPT = 0
const GOES = 1
const A_SELECTOR = 2
const A_PICTOGRAPH = 3

/** What each character of one plane (65,536 of them) is, read once from the expressions: what the list says goes first. */
function kindsOf(plane: number): Uint8Array {
  const kinds = new Uint8Array(0x10000)
  for (let low = 0; low < kinds.length; low += 1) {
    const point = plane * 0x10000 + low
    if (point >= 0xd800 && point <= 0xdfff) continue
    const written = String.fromCodePoint(point)
    kinds[low] = LISTED.test(written) ? GOES : SELECTOR.test(written) ? A_SELECTOR : PICTOGRAPH.test(written) ? A_PICTOGRAPH : KEPT
  }
  return kinds
}

/** The planes that a text has asked for so far: most texts ask for the first alone. */
const planes: Array<Uint8Array | undefined> = []

/** The units that a walk holds before they become a part of the answer. */
const BLOCK = 0x4000

/**
 * A text without its invisible characters, in one walk over its characters: the memory is the text, its parts
 * and the answer, whatever the text is made of (a name may be as long as the file it came in). Half of a pair
 * that stands alone goes, so no two halves meet where a character between them went; then a character of the
 * list; a selector stays right behind a pictograph that stays, and only the first one there.
 */
function walked(text: string): string {
  const parts: string[] = []
  let block: number[] = []
  let pictograph = false
  const length = text.length
  for (let at = 0; at < length; at += 1) {
    const unit = text.charCodeAt(at)
    let second = -1
    let point = unit
    if (unit >= 0xd800 && unit <= 0xdfff) {
      second = unit <= 0xdbff && at + 1 < length ? text.charCodeAt(at + 1) : -1
      if (second < 0xdc00 || second > 0xdfff) continue
      point = 0x10000 + (unit - 0xd800) * 0x400 + (second - 0xdc00)
      at += 1
    }
    const kind = (planes[point >> 16] ??= kindsOf(point >> 16))[point & 0xffff]
    if (kind === GOES || (kind === A_SELECTOR && !pictograph)) continue
    pictograph = kind === A_PICTOGRAPH
    if (block.length >= BLOCK) {
      parts.push(String.fromCharCode.apply(undefined, block))
      block = []
    }
    block.push(unit)
    if (second !== -1) block.push(second)
  }
  parts.push(String.fromCharCode.apply(undefined, block))
  return parts.length === 1 ? parts[0] : parts.join('')
}

/**
 * `text` without its invisible characters: a half of a pair that stands alone, the app's list of them (`OBEYED`)
 * and every variation selector but the one that draws an emoji in colour.
 * For a name on a disk, where an escape cannot stand in for the character.
 */
export function withoutUnseen(text: string): string {
  return text.search(MAY_GO) < 0 ? text : walked(text)
}

/** Whether a person sees nothing in `text`: an accent, a vowel sign or a joiner with no letter is no name. */
export function showsNothing(text: string): boolean {
  return !SEEN.test(text)
}
