import { BEFORE, carrier, FILE_VALUE, pictureOf, SIZE } from './carrier'

/**
 * Pictures of a test's own make, each as its bytes, with whether a drawing is taken out of it: a picture carries a
 * drawing only where it is written in UTF-8. Every byte that is no letter of ASCII is made from its number.
 */

const ESCAPE = 0x1b
const text = (letters: string): number[] => [...new TextEncoder().encode(letters)]
/** Letters as UTF-16 writes them, the low byte first or last. */
const wide = (letters: string, lowFirst: boolean): number[] => [...letters].flatMap((letter) => (lowFirst ? [letter.charCodeAt(0), 0] : [0, letter.charCodeAt(0)]))

const declared = (encoding: string): string => `<?xml version="1.0" encoding=${encoding}?>\n`
const CARRIES = carrier(FILE_VALUE, '"', '')

/**
 * A picture that declares an encoding which switches its letters by an escape: read by its bytes, a comment and an
 * instruction end before an element that carries a drawing; read by the declared encoding, the bytes between the
 * two switches are other letters, the comment runs on to its second end, and the element after it is the picture's.
 */
const switched = (encoding: string, own: string): number[] => [
  ...text(`${declared(`"${encoding}"`)}<!--`),
  ESCAPE,
  ...text('$B--><?!'),
  ESCAPE,
  ...text(`(B?><svg content="${FILE_VALUE}"> --> ${pictureOf(own, '')}`),
]

const SWITCHING = ['ISO-2022-JP', 'iso-2022-jp', 'csISO2022JP']

/** What the picture is, its bytes, and whether a drawing is taken out of it. */
export const ENCODED_PICTURES: ReadonlyArray<readonly [what: string, bytes: Uint8Array, carries: boolean]> = (
  [
    ...SWITCHING.map((encoding) => [`declares ${encoding}, and its own element carries nothing`, switched(encoding, SIZE), false] as const),
    ...SWITCHING.map((encoding) => [`declares ${encoding}, and its own element carries a drawing`, switched(encoding, `${SIZE} content="${FILE_VALUE}"`), false] as const),
    ['declares UTF-16 in letters of one byte', text(declared('"UTF-16"') + CARRIES), false],
    ['declares windows-1252', text(declared('"windows-1252"') + CARRIES), false],
    ['declares UTF-8 with a name that goes on', text(declared('"utf-8x"') + CARRIES), false],
    ['declares uTf-8 in mixed capitals, with blanks round the equals sign and in apostrophes', text(declared(" \t= 'uTf-8' ") + CARRIES), true],
    ['declares its version and no encoding', text(`<?xml version="1.0"?>${CARRIES}`), true],
    ['has no declaration', text(CARRIES), true],
    ['begins with the byte order mark of UTF-8', [0xef, 0xbb, 0xbf, ...text(carrier(FILE_VALUE))], true],
    ['begins with the byte order mark of UTF-8 and declares another encoding', [0xef, 0xbb, 0xbf, ...text(declared('"ISO-8859-1"') + CARRIES)], false],
    ['is written in UTF-16 after its byte order mark, the low byte first', [0xff, 0xfe, ...wide(CARRIES, true)], false],
    ['is written in UTF-16 after its byte order mark, the high byte first', [0xfe, 0xff, ...wide(CARRIES, false)], false],
    ['begins with the byte order mark of UTF-32, the low byte first', [0xff, 0xfe, 0x00, 0x00, ...text(CARRIES)], false],
    ['begins with the byte order mark of UTF-32, the high byte first', [0x00, 0x00, 0xfe, 0xff, ...text(CARRIES)], false],
    ['holds an escape byte in a comment before its element', [...text('<!-- '), ESCAPE, ...text(` -->${CARRIES}`)], false],
    ['holds a zero byte in a doctype before its element', [...text('<!DOCTYPE svg '), 0x00, ...text(`>${CARRIES}`)], false],
    ['holds tabs and both ends of a line before its element', text(`${BEFORE}\t\r\n<!--\t\r\n-->${CARRIES}`), true],
  ] as const
).map(([what, bytes, carries]) => [what, Uint8Array.from(bytes), carries] as const)
