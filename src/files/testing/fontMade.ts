/**
 * Makes small font files for the rows of the font reader: letters that are plain boxes, for the characters that
 * a row names. Each part can be said otherwise, so a row makes a font that is wrong in one place. No font of
 * anybody is in here.
 */

const LATIN = Array.from({ length: 95 }, (_, n) => 0x20 + n)

/** Numbers as big-endian bytes: `[value, bytes]` each. */
const bytes = (...fields: Array<readonly [value: number, size: number]>): number[] =>
  fields.flatMap(([value, size]) => Array.from({ length: size }, (_, n) => Math.floor(value / 256 ** (size - 1 - n)) & 0xff))
export const u16 = (...values: number[]): number[] => bytes(...values.map((value) => [value & 0xffff, 2] as const))
export const u32 = (...values: number[]): number[] => bytes(...values.map((value) => [value, 4] as const))
const tag = (name: string): number[] => Array.from(name, (letter) => letter.charCodeAt(0))

/** A letter that is one box. */
export const BOX = [...u16(1, 0, 0, 500, 700), ...u16(3), ...u16(0), 1, 1, 1, 1, ...u16(0, 500, 0, -500), ...u16(0, 0, 700, 0), 0]
/** A letter of so many points in one place, in as few bytes as the format has. */
export function heap(points: number): number[] {
  const marks = Array.from({ length: Math.ceil(points / 256) }, (_, n) => [0x39, Math.min(256, points - n * 256) - 1]).flat()
  const letter = [...u16(1, 0, 0, 0, 0), ...u16(points - 1), ...u16(0), ...marks]
  return letter.length % 2 === 0 ? letter : [...letter, 0]
}
/** A letter of so many points in one place, with five bytes for each. */
export const heavy = (points: number): number[] => [...u16(1, 0, 0, 0, 0), ...u16(points - 1), ...u16(0), ...Array.from({ length: points }, () => 1), ...Array.from({ length: points * 4 + (points % 2) }, () => 0)]
/** The list of characters of a font in which all of them have the first letter. */
export const allOneLetter = (first: number, last: number): number[] => {
  const body = [...u16(4, 0, 0, 0), ...u16(last, 0xffff), ...u16(0), ...u16(first, 0xffff), ...u16(0, 1), ...u16(4, 0)]
  const letters = Array.from({ length: last - first + 1 }, () => u16(1)).flat()
  return [...u16(0, 1, 3, 1), ...u32(12), ...u16(4, 6 + body.length + letters.length, 0), ...body, ...letters]
}
/** A font of 25 KB that has one heavy letter for the whole keyboard: with a letter for each character it is more than 2 MB. */
export function oneHeavyLetter(): Uint8Array {
  const letters = [BOX, heavy(5_000)]
  return madeTtf({ characters: [0x20], tables: { cmap: allOneLetter(0x20, 0x7e), glyf: letters.flat(), loca: u32(0, BOX.length, BOX.length + letters[1].length) } })
}
/** A letter that is made of others. */
export const madeOf = (...parts: number[]): number[] => [...u16(-1, 0, 0, 0, 0), ...parts.flatMap((part, n) => [...u16(n < parts.length - 1 ? 0x22 : 0x2, part), 0, 0])]

export interface FontAsked {
  /** The characters that have a letter, the first of them letter 1. */
  characters?: readonly number[]
  /** How wide each letter is, of 1,000. */
  width?: (character: number) => number
  family?: string
  allows?: number
  unit?: number
  /** More letters behind those of the characters, as bytes of `glyf`. */
  more?: readonly number[][]
  /** Tables that are said otherwise, and null for one that is left out. */
  tables?: Readonly<Record<string, readonly number[] | null>>
}

/** Format 12, a group for each character. */
export const listOf = (characters: readonly number[]): number[] => [...u16(0, 1, 3, 10), ...u32(12), ...u16(12, 0), ...u32(16 + characters.length * 12, 0, characters.length), ...characters.flatMap((code, n) => u32(code, code, n + 1))]
/** Format 4, a segment for each character: the list that most fonts have. */
export function segmentsOf(characters: readonly number[]): number[] {
  const all = [...characters, 0xffff]
  const zeros = all.map(() => 0)
  const body = [...u16(all.length * 2, 0, 0, 0), ...u16(...all), ...u16(0), ...u16(...all), ...u16(...all.map((code, n) => (code === 0xffff ? 1 : n + 1 - code))), ...u16(...zeros)]
  return [...u16(0, 1, 3, 1), ...u32(12), ...u16(4, 6 + body.length, 0), ...body]
}

/** The tables of a font, by their names. */
export function tablesMade({ characters = LATIN, width = () => 550, family = 'Kettle Sans', allows = 0, unit = 1000, more = [], tables = {} }: FontAsked = {}): Map<string, number[]> {
  const letters = [BOX, ...characters.map(() => BOX), ...more]
  const offsets = letters.reduce<number[]>((all, letter) => [...all, (all.at(-1) ?? 0) + letter.length], [0])
  const name = Array.from(family, (letter) => u16(letter.charCodeAt(0))).flat()
  const made: Record<string, readonly number[] | null> = {
    'OS/2': [...u16(4, 500, 400, 5, allows), ...Array.from({ length: 86 }, () => 0)],
    cmap: segmentsOf(characters),
    glyf: letters.flat(),
    head: [...u32(0x00010000, 0x00010000, 0, 0x5f0f3cf5), ...u16(0, unit), ...u32(0, 0, 0, 0), ...u16(0, 0, 500, 700, 0, 8, 2, 1, 0)],
    hhea: [...u32(0x00010000), ...u16(800, -200, 0, 1000), ...Array.from({ length: 22 }, () => 0), ...u16(letters.length)],
    hmtx: letters.flatMap((_, n) => u16(n >= 1 && n <= characters.length ? width(characters[n - 1]) : 500, 0)),
    loca: u32(...offsets),
    maxp: [...u32(0x00010000), ...u16(letters.length), ...Array.from({ length: 26 }, () => 0)],
    name: [...u16(0, 1, 18), ...u16(3, 1, 0x409, 1, name.length, 0), ...name],
    post: [...u32(0x00030000), ...Array.from({ length: 28 }, () => 0)],
    ...tables,
  }
  return new Map(Object.entries(made).flatMap(([key, table]) => (table === null ? [] : [[key, [...table]]])))
}

/** A .ttf of these tables, each at a multiple of four. */
export function ttfOf(tables: ReadonlyMap<string, readonly number[]>): Uint8Array {
  let at = 12 + tables.size * 16
  const head = [...u32(0x00010000), ...u16(tables.size, 128, 3, 32)]
  const body: number[] = []
  for (const [key, table] of tables) {
    head.push(...tag(key), ...u32(0, at, table.length))
    const padded = [...table, ...Array.from({ length: -table.length & 3 }, () => 0)]
    for (const byte of padded) body.push(byte)
    at += padded.length
  }
  return Uint8Array.from([...head, ...body])
}

export const madeTtf = (asked?: FontAsked): Uint8Array => ttfOf(tablesMade(asked))

/** A .woff of the same tables. `pack`: what packs one; `says`: the length that a table claims. */
export function madeWoff(pack: (table: Uint8Array) => Uint8Array, asked?: FontAsked, says: (key: string, length: number) => number = (_, length) => length): Uint8Array {
  const tables = [...tablesMade(asked)].map(([key, table]) => {
    const packed = pack(Uint8Array.from(table))
    return { key, length: table.length, stored: packed.length < table.length ? packed : Uint8Array.from(table) }
  })
  let at = 44 + tables.length * 20
  const head: number[] = []
  const body: number[] = []
  for (const { key, length, stored } of tables) {
    head.push(...tag(key), ...u32(at, stored.length, says(key, length), 0))
    const padded = [...stored, ...Array.from({ length: -stored.length & 3 }, () => 0)]
    body.push(...padded)
    at += padded.length
  }
  return Uint8Array.from([...tag('wOFF'), ...u32(0x00010000, at), ...u16(tables.length, 0), ...u32(0), ...u16(1, 0), ...u32(0, 0, 0, 0, 0), ...head, ...body])
}
