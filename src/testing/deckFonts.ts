import JSZip from 'jszip'

/** A character by its code: a row names a mark by its number. */
const at = (code: number): string => String.fromCharCode(code)

/** The letters QZX stand in every text of this table that a deck could come to hold: a deck that holds them holds the value. */
export const LEFT_BY_A_VALUE = 'Qzx'

/** A megabyte whose first letters hold a line break and the escape of a terminal. */
export const A_MEGABYTE = `${LEFT_BY_A_VALUE}${at(10)}${at(27)}[2J${'x'.repeat(1_000_000)}`

/** Values that are no font name of a deck: what each is, and the value. */
export const NO_FONT_NAMES: ReadonlyArray<readonly [what: string, value: unknown]> = [
  ['a number', 12],
  ['true', true],
  ['null', null],
  ['a list', ['Calibri']],
  ['an empty name', ''],
  ['blanks alone', '   '],
  ['65 letters', 'a'.repeat(65)],
  ['a quotation mark', `Qzx${at(34)}Jkv`],
  ['a less-than sign', `Qzx${at(60)}Jkv`],
  ['a greater-than sign', `Qzx${at(62)}Jkv`],
  ['an ampersand', `Qzx${at(38)}Jkv`],
  ['an apostrophe', `Qzx${at(39)}Jkv`],
  ['a tab', `Qzx${at(9)}Jkv`],
  ['a tab at its start', `${at(9)}Qzx`],
  ['a line break', `Qzx${at(10)}Jkv`],
  ['a line break at its end', `Qzx${at(10)}`],
  ['the character of code 0', `Qzx${at(0)}Jkv`],
  ['the character of code 127', `Qzx${at(127)}Jkv`],
  ['a letter that is not ASCII', `Qzx${at(233)}`],
  ['a comma', 'Qzx, Jkv'],
  ['a plus sign first', '+Qzx'],
  ['a full stop first', '.Qzx'],
  ['a hyphen first', '-Qzx'],
  ['a megabyte', A_MEGABYTE],
]

/** A font name that holds every kind of letter a font name may hold. */
export const EVERY_KIND_OF_LETTER = 'Az09 a_b-c.d'

/** What a deck says of its fonts. */
export interface FontsOfDeck {
  /** The font that each run of text of the slides names, in the order of the deck. */
  runs: string[]
  /** The fonts that the theme names: of headings, then of other text. */
  theme: string[]
  /** Every part of the deck that is text, one after the other. */
  whole: string
}

const NAMED = /typeface="([^"]*)"/g
const LATIN = /<a:latin typeface="([^"]*)"/g

/** Reads the fonts of a deck out of its parts, as text. */
export async function fontsOfDeck(deck: Blob | Uint8Array): Promise<FontsOfDeck> {
  const zip = await JSZip.loadAsync(deck instanceof Blob ? await deck.arrayBuffer() : deck)
  const paths = Object.keys(zip.files).filter((path) => /\.(xml|rels)$/.test(path)).sort()
  const parts = new Map<string, string>()
  for (const path of paths) parts.set(path, await zip.file(path)!.async('string'))
  const slides = paths.filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path)).map((path) => parts.get(path)!)
  return {
    runs: slides.flatMap((slide) => [...slide.matchAll(NAMED)].map((found) => found[1])),
    theme: [...(parts.get('ppt/theme/theme1.xml') ?? '').matchAll(LATIN)].map((found) => found[1]),
    whole: [...parts.values()].join('\n'),
  }
}
