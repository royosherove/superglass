/** Text of the tag block (U+E0000 to U+E007F) for a test, written from numbers: nobody sees these marks in a file. */

/** The letters of a plain word as their unseen copies in the tag block. */
export const tagLetters = (word: string): string => Array.from(word, (letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join('')

/** The flag of a region ('gbeng', 'gbsct', 'gbwls'): the black flag, the tag letters of the region and the mark that ends them. */
export const regionFlag = (region: string): string => `${String.fromCodePoint(0x1f3f4)}${tagLetters(region)}${String.fromCodePoint(0xe007f)}`

/** Whether a text holds a mark of the tag block. */
export const hasTagMark = (text: string): boolean => /\udb40[\udc00-\udc7f]/.test(text)
