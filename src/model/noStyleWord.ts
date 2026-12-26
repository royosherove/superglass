/**
 * The words that say "nothing here" where a word of a style is meant: a sign of a prompt, the inks of a label.
 * A file or an agent that writes one of them means that the style says no such word, so no reader takes one as
 * the word itself. A leaf: it reads nothing.
 */
export const NO_STYLE_WORDS: readonly string[] = ['none', 'null', 'undefined']

/** True where a text is one of those words, in small or capital letters. */
export function saysNoStyleWord(text: string): boolean {
  return NO_STYLE_WORDS.includes(text.toLowerCase())
}
