/**
 * Seventy words as people write them, each sign by its number, for the rows of the signs of an imported label:
 * words of joined scripts with a joiner inside, at an end or beside a digit or a mark of punctuation, words of
 * scripts that break their lines at a space of no width, and pictures joined into one.
 *
 * `loses` names the signs of a word that the reading takes, where it takes any: a mark that changes the
 * direction of the text, a non-joiner between two Latin letters, a joiner between a letter of a joined script
 * and a letter of another. `tagsGo`: the cleaning of every text, after the reading, takes the tag letters of
 * this flag; the reading itself leaves the word whole.
 */
export interface HonestWord {
  name: string
  codes: readonly number[]
  loses?: readonly number[]
  tagsGo?: true
}

const NON_JOINER = 0x200c
const JOINER = 0x200d
const BREAK = 0x200b

export const HONEST_WORDS: readonly HonestWord[] = [
  { name: 'Arabic, a greeting', codes: [0x0627, 0x0644, 0x0633, 0x0644, 0x0627, 0x0645] },
  { name: 'Arabic with a tatweel and vowel marks', codes: [0x0645, 0x064f, 0x062d, 0x0640, 0x0645, 0x0651, 0x062f] },
  { name: 'Persian, a non-joiner inside a verb', codes: [0x0645, 0x06cc, NON_JOINER, 0x062e, 0x0648, 0x0627, 0x0647, 0x0645] },
  { name: 'Persian, a non-joiner before a plural ending', codes: [0x06a9, 0x062a, 0x0627, 0x0628, NON_JOINER, 0x0647, 0x0627] },
  { name: 'Persian, an abbreviation: heh, joiner, full stop, qaf', codes: [0x0647, JOINER, 0x002e, 0x0642] },
  { name: 'Persian, heh and a joiner at the end', codes: [0x0647, JOINER] },
  { name: 'Persian, a non-joiner before a digit', codes: [0x0647, NON_JOINER, 0x06f1] },
  { name: 'Persian, a non-joiner before a bracket', codes: [0x0628, NON_JOINER, 0x0029] },
  { name: 'Urdu, a word', codes: [0x0627, 0x064f, 0x0631, 0x062f, 0x064f, 0x0648] },
  { name: 'Urdu, a non-joiner inside', codes: [0x062e, 0x0648, 0x0628, NON_JOINER, 0x0635, 0x0648, 0x0631, 0x062a] },
  { name: 'Hebrew, a greeting', codes: [0x05e9, 0x05dc, 0x05d5, 0x05dd] },
  { name: 'Hebrew with points', codes: [0x05e9, 0x05b8, 0x05c1, 0x05dc, 0x05d5, 0x05b9, 0x05dd] },
  { name: 'Hebrew, a mark of right to left before an exclamation mark', codes: [0x05e9, 0x05dc, 0x05d5, 0x05dd, 0x200f, 0x0021], loses: [0x200f] },
  { name: 'Hebrew, a mark of left to right after a Latin name', codes: [0x05d1, 0x0020, 0x0043, 0x002b, 0x002b, 0x200e, 0x0020, 0x05d0], loses: [0x200e] },
  { name: 'Hindi, ka, virama, joiner, ssa', codes: [0x0915, 0x094d, JOINER, 0x0937] },
  { name: 'Hindi, ka, virama, non-joiner, ssa', codes: [0x0915, 0x094d, NON_JOINER, 0x0937] },
  { name: 'Hindi, a half form alone: ka, virama, joiner', codes: [0x0915, 0x094d, JOINER] },
  { name: 'Hindi, a half form before a blank', codes: [0x0915, 0x094d, JOINER, 0x0020, 0x0915] },
  { name: 'Hindi, the eyelash ra', codes: [0x0931, 0x094d, JOINER, 0x092f] },
  { name: 'Bengali, ra, joiner, virama, ya', codes: [0x09b0, JOINER, 0x09cd, 0x09af] },
  { name: 'Bengali, the old khanda ta at the end', codes: [0x09b8, 0x09a4, 0x09cd, JOINER] },
  { name: 'Tamil, ka, virama, non-joiner, ssa', codes: [0x0b95, 0x0bcd, NON_JOINER, 0x0bb7] },
  { name: 'Tamil, sri', codes: [0x0bb8, 0x0bcd, 0x0bb0, 0x0bc0] },
  { name: 'Sinhala, sri', codes: [0x0dc1, 0x0dca, JOINER, 0x0dbb, 0x0dd3] },
  { name: 'Sinhala, touching letters', codes: [0x0d9a, JOINER, 0x0dca, 0x0dc2] },
  { name: 'Malayalam, the old chillu at the end', codes: [0x0d05, 0x0d35, 0x0d28, 0x0d4d, JOINER] },
  { name: 'Malayalam, the old chillu before a blank', codes: [0x0d05, 0x0d35, 0x0d28, 0x0d4d, JOINER, 0x0020, 0x0d05] },
  { name: 'Malayalam, the old chillu inside a word', codes: [0x0d28, 0x0d4d, JOINER, 0x0d31, 0x0d46] },
  { name: 'Kannada, ra, joiner, virama', codes: [0x0cb0, JOINER, 0x0ccd, 0x0c95] },
  { name: 'Thai, two words with a break between', codes: [0x0e20, 0x0e32, 0x0e29, 0x0e32, BREAK, 0x0e44, 0x0e17, 0x0e22] },
  { name: 'Thai, two words', codes: [0x0e20, 0x0e32, 0x0e29, 0x0e32, 0x0e44, 0x0e17, 0x0e22] },
  { name: 'Khmer, two words with a break between', codes: [0x1797, 0x17b6, 0x179f, 0x17b6, BREAK, 0x1781, 0x17d2, 0x1798, 0x17c2, 0x179a] },
  { name: 'Khmer, a coeng with a non-joiner', codes: [0x1780, 0x17d2, NON_JOINER, 0x1780] },
  { name: 'Mongolian, a word', codes: [0x182e, 0x1823, 0x1829, 0x182d, 0x1823, 0x182f] },
  { name: 'Mongolian with the vowel separator', codes: [0x182c, 0x1820, 0x1837, 0x180e, 0x1820] },
  { name: 'Mongolian with a variation selector', codes: [0x1820, 0x180b, 0x182f] },
  { name: 'Mongolian, a letter and a joiner at the end', codes: [0x1820, JOINER] },
  { name: 'Mongolian, a joiner and a letter at the start', codes: [JOINER, 0x1820] },
  { name: 'Mongolian, a suffix after a narrow blank', codes: [0x1820, 0x202f, 0x1836, 0x1822, 0x1828] },
  { name: 'Arabic, a joiner before a Latin letter', codes: [0x0633, JOINER, 0x0061], loses: [JOINER] },
  { name: 'Arabic, a joiner before a digit', codes: [0x0633, JOINER, 0x0031] },
  { name: 'Arabic, a non-joiner before an Arabic-Indic digit', codes: [0x0633, NON_JOINER, 0x0661] },
  { name: 'German, a non-joiner against a ligature', codes: [0x0041, 0x0075, 0x0066, NON_JOINER, 0x006c, 0x0061, 0x0067, 0x0065], loses: [NON_JOINER] },
  { name: 'Lao, two words with a break between', codes: [0x0e9e, 0x0eb2, BREAK, 0x0eaa, 0x0eb2] },
  { name: 'Myanmar, two words with a break between', codes: [0x1019, 0x103c, 0x1014, BREAK, 0x1019, 0x102c] },
  { name: 'Tibetan, a joiner between two letters', codes: [0x0f40, JOINER, 0x0f40] },
  { name: 'Phags-pa, a joiner inside', codes: [0xa840, JOINER, 0xa841] },
  { name: 'Javanese, a non-joiner after the pangkon', codes: [0xa98f, 0xa9c0, NON_JOINER, 0xa98f] },
  { name: 'a family of four', codes: [0x1f468, JOINER, 0x1f469, JOINER, 0x1f467, JOINER, 0x1f466] },
  { name: 'a flag of two regional letters', codes: [0x1f1eb, 0x1f1f7] },
  { name: 'the flag of England by tag letters', codes: [0x1f3f4, 0xe0067, 0xe0062, 0xe0065, 0xe006e, 0xe0067, 0xe007f] },
  { name: 'the flag of Texas by tag letters', codes: [0x1f3f4, 0xe0075, 0xe0073, 0xe0074, 0xe0078, 0xe007f], tagsGo: true },
  { name: 'a waving hand with a skin tone', codes: [0x1f44b, 0x1f3fd] },
  { name: 'the keycap 1', codes: [0x0031, 0xfe0f, 0x20e3] },
  { name: 'the rainbow flag', codes: [0x1f3f3, 0xfe0f, JOINER, 0x1f308] },
  { name: 'the rainbow flag without its selector', codes: [0x1f3f3, JOINER, 0x1f308] },
  { name: 'an astronaut with a skin tone', codes: [0x1f469, 0x1f3fd, JOINER, 0x1f680] },
  { name: 'a heart on fire', codes: [0x2764, 0xfe0f, JOINER, 0x1f525] },
  { name: 'a health worker', codes: [0x1f468, JOINER, 0x2695, 0xfe0f] },
  { name: 'a woman running', codes: [0x1f3c3, JOINER, 0x2640, 0xfe0f] },
  { name: 'a polar bear', codes: [0x1f43b, JOINER, 0x2744, 0xfe0f] },
  { name: 'a kiss', codes: [0x1f469, JOINER, 0x2764, 0xfe0f, JOINER, 0x1f48b, JOINER, 0x1f468] },
  { name: 'the transgender flag', codes: [0x1f3f3, 0xfe0f, JOINER, 0x26a7, 0xfe0f] },
  { name: 'an eye in a speech bubble', codes: [0x1f441, 0xfe0f, JOINER, 0x1f5e8, 0xfe0f] },
  { name: 'two people holding hands, two skin tones', codes: [0x1f9d1, 0x1f3fb, JOINER, 0x1f91d, JOINER, 0x1f9d1, 0x1f3ff] },
  { name: 'a head shaking', codes: [0x1f642, JOINER, 0x2194, 0xfe0f] },
  { name: 'a black cat', codes: [0x1f408, JOINER, 0x2b1b] },
  { name: 'a person running to the right', codes: [0x1f3c3, JOINER, 0x27a1, 0xfe0f] },
  { name: 'a man with red hair', codes: [0x1f468, JOINER, 0x1f9b0] },
  { name: 'a heart as text, a joiner, a fire', codes: [0x2764, 0xfe0e, JOINER, 0x1f525] },
]

/** A word of the table as a text. */
export const wordOf = ({ codes }: Pick<HonestWord, 'codes'>): string => String.fromCodePoint(...codes)

/** A word of the table as it is read: without the signs that it loses. */
export const wordRead = ({ codes, loses = [] }: HonestWord): string => String.fromCodePoint(...codes.filter((code) => !loses.includes(code)))

/** A text as its code points in capitals, a blank between: what a row says when two texts differ. */
export const codesOf = (text: string): string => Array.from(text, (one) => (one.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')).join(' ')

/** Numbers from nought up to one by chance, the same row of them for the same seed. */
export function chanceOf(seed: number): () => number {
  let state = Math.imul(seed, 2654435761) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A text with `count` of the `signs` laid at places chosen by chance, between any two of its units and at its ends. */
export function withSignsLaid(text: string, signs: readonly string[], count: number, chance: () => number): string {
  let laid = text
  for (let nth = 0; nth < count; nth += 1) {
    const at = Math.floor(chance() * (laid.length + 1))
    laid = laid.slice(0, at) + signs[Math.floor(chance() * signs.length)] + laid.slice(at)
  }
  return laid
}
