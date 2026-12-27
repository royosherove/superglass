/**
 * The letters of Cyrillic, of Greek and of Armenian that are drawn as a Latin letter or as a digit, capitals and
 * small letters, each by its number under the letter or digit that it draws as. The table is closed: a letter
 * that is not in it is no other letter. The plan of a pack's members asks it for the names that ship alone
 * (./planMembers.ts); nothing that draws reads it.
 */
const DRAWN_AS: Readonly<Record<string, readonly number[]>> = {
  a: [0x0410, 0x0430, 0x0391, 0x03b1],
  b: [0x0412, 0x0432, 0x042c, 0x044c, 0x0392, 0x03b2],
  c: [0x0421, 0x0441, 0x03c2],
  d: [0x0500, 0x0501],
  e: [0x0415, 0x0435, 0x0401, 0x0451, 0x04bd, 0x0395, 0x03b5],
  f: [0x03dc, 0x03dd],
  g: [0x050c, 0x050d, 0x0581],
  h: [0x041d, 0x043d, 0x04ba, 0x04bb, 0x0397, 0x0570],
  i: [0x0406, 0x0456, 0x0407, 0x0457, 0x0399, 0x03b9],
  j: [0x0408, 0x0458, 0x037f, 0x03f3, 0x0575],
  k: [0x041a, 0x043a, 0x039a, 0x03ba],
  l: [0x04c0, 0x04cf, 0x053c],
  m: [0x041c, 0x043c, 0x039c],
  n: [0x039d, 0x03b7, 0x0578, 0x057c],
  o: [0x041e, 0x043e, 0x039f, 0x03bf, 0x03c3, 0x0555, 0x0585],
  p: [0x0420, 0x0440, 0x03a1, 0x03c1],
  q: [0x051a, 0x051b, 0x0563, 0x0566],
  r: [0x0433, 0x0580],
  s: [0x0405, 0x0455, 0x054f],
  t: [0x0422, 0x0442, 0x03a4, 0x03c4],
  u: [0x054d, 0x057d, 0x03c5, 0x03bc],
  v: [0x0474, 0x0475, 0x03bd],
  w: [0x051c, 0x051d, 0x0428, 0x0448, 0x03c9, 0x0561],
  x: [0x0425, 0x0445, 0x03a7, 0x03c7],
  y: [0x0423, 0x0443, 0x04ae, 0x04af, 0x03a5, 0x03b3],
  z: [0x0396],
  2: [0x0536, 0x0577],
  3: [0x0417, 0x0437, 0x04e0, 0x0545],
  4: [0x0427],
  6: [0x0431],
}

/** Each letter of the table by its number, with the Latin letter or digit that it draws as. */
export const LETTERS_DRAWN_AS_LATIN: readonly (readonly [number, string])[] = Object.entries(DRAWN_AS).flatMap(([latin, numbers]) => numbers.map((number) => [number, latin] as const))

const BY_NUMBER: ReadonlyMap<number, string> = new Map(LETTERS_DRAWN_AS_LATIN)

/**
 * A name with each letter of the table turned to the Latin letter or digit that it draws as; every other letter
 * and sign stays. The name is asked in its plain form (NFKC), so a letter of a wide or a mathematical form is
 * the letter. One walk of the name, with one look into the table a letter.
 */
export function drawnAsLatin(name: string, table: Pick<ReadonlyMap<number, string>, 'get'> = BY_NUMBER): string {
  let turned = ''
  for (const letter of name.normalize('NFKC')) turned += table.get(letter.codePointAt(0) ?? 0) ?? letter
  return turned
}
