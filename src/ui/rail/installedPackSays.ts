import { insideCurlyMarks, oneLine } from '../../model/line'
import { plural } from '../chrome/statusText'
import type { InstalledGroup } from './packGroups'

/**
 * What a pack that a person installed says where they meet it in the Library: on its name in the index, on its
 * title over its shapes and on its page. Its sentence is a stranger's, so the app says first whose pack it is and
 * lays the sentence between quotation marks that it cannot close: no word of it reads as a sentence of the app.
 * Inside the marks the sentence stands in an isolate (U+2068 to U+2069), which it cannot end either: the closing
 * mark and what the app says after it are drawn after the sentence, also where it ends in a letter that is
 * written from the right.
 */

const YOURS = 'One of your packs.'
const [ISOLATED, RELEASED] = [0x2068, 0x2069].map((sign) => String.fromCodePoint(sign))

/** Whose the pack is, and its own sentence where it says one: "One of your packs. It says: “A first pack to copy.”". */
export function installedPackSays(pack: Pick<InstalledGroup, 'sentence'>): string {
  const sentence = oneLine(pack.sentence ?? '')
  return sentence ? `${YOURS} It says: “${ISOLATED}${insideCurlyMarks(sentence)}${RELEASED}”` : YOURS
}

/** The same and how many shapes the pack has: "One of your packs. 1 shape.". */
export function installedPackSaysWithCount(pack: Pick<InstalledGroup, 'sentence' | 'concepts'>): string {
  return `${installedPackSays(pack)} ${plural(pack.concepts.length, 'shape')}.`
}

/** What the button of its title is called for a screen reader, told from "About <pack>" of a pack of the app of the same name. */
export const aboutInstalledPack = (name: string): string => `About your pack ${name}`
