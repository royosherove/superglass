import { onADisk } from '../../src/extend/packs/packPath'
import { SHIPPED_PACKS } from '../../src/model/defaults'

/** Letters of two other scripts that are drawn as an ASCII letter, each small letter by the number of its code point: Cyrillic, then Greek. */
const DRAWN_AS: Readonly<Record<number, string>> = { 0x0430: 'a', 0x0435: 'e', 0x043e: 'o', 0x0440: 'p', 0x0441: 'c', 0x0443: 'y', 0x0445: 'x', 0x0455: 's', 0x0456: 'i', 0x0458: 'j', 0x04bb: 'h', 0x0501: 'd', 0x051b: 'q', 0x051d: 'w', 0x03b1: 'a', 0x03bd: 'v', 0x03bf: 'o', 0x03c1: 'p' }

/** A mark that is set over, under or through a letter. */
const MARKS = /\p{M}/gu

/**
 * A mark that no eye sees in a name: one that a reader of text passes over (a soft hyphen, a mark of no width, a
 * filler), one that only joins or turns the letters round it, the braille pattern of no dots (U+2800), and every
 * blank but the plain one.
 */
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]|(?! )\p{Zs}/gu

/**
 * A name as a person reads it: without the marks that no eye sees, its letters in their plain form (a wide letter
 * is the letter, a letter with a mark the letter alone), without capitals, a letter that another script draws as
 * an ASCII letter as that letter, and no blank at its ends. Two names that read alike share it, as do two that a
 * disk holds as one. The unseen marks go first: the plain form would make a plain blank of some of them.
 */
const asRead = (name: string): string => {
  const plain = name.replace(UNSEEN, '').normalize('NFKD').replace(MARKS, '').toLowerCase()
  return onADisk(Array.from(plain, (letter) => DRAWN_AS[letter.codePointAt(0) ?? 0] ?? letter).join('').trim())
}

/** The packs that come with the app, the icon sets among them, each by its name as it is read: made when the first id is asked. */
let ofTheApp: Map<string, string> | undefined

/**
 * The id of the pack that comes with the app and whose name reads as this id does, capitals aside; undefined
 * where the app comes with no such pack. A pack of a workspace and a pack of the app lie in two folders, so a
 * pack that is installed under such an id stands beside the app's own.
 */
export function packOfTheApp(id: string): string | undefined {
  ofTheApp ??= new Map(SHIPPED_PACKS.map((pack) => [asRead(pack.id), pack.id]))
  return ofTheApp.get(asRead(id))
}
