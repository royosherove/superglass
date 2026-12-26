import { markOf } from './unseenMarks'

/** Values that are no prompt because nobody would see them, whole or in part, before a name. Each is made by number. */

const BLANK = markOf(0x20)
const NO_BREAK_BLANK = markOf(0xa0)
const SOFT_HYPHEN = markOf(0xad)

/** Ten values of the monospace font's set with nothing to see in them: blanks, no-break blanks, soft hyphens and three mixtures. */
export const PROMPTS_UNSEEN: readonly [what: string, value: string][] = [
  ['one blank', BLANK],
  ['three blanks', BLANK.repeat(3)],
  ['twelve blanks', BLANK.repeat(12)],
  ['one no-break blank', NO_BREAK_BLANK],
  ['twelve no-break blanks', NO_BREAK_BLANK.repeat(12)],
  ['one soft hyphen', SOFT_HYPHEN],
  ['twelve soft hyphens', SOFT_HYPHEN.repeat(12)],
  ['a soft hyphen, a blank and a soft hyphen', SOFT_HYPHEN + BLANK + SOFT_HYPHEN],
  ['a blank and a soft hyphen', BLANK + SOFT_HYPHEN],
  ['a no-break blank, a soft hyphen and a blank', NO_BREAK_BLANK + SOFT_HYPHEN + BLANK],
]

/** Values with a sign to see and something unseen beside it: a blank before or behind the sign, a soft hyphen inside it. */
export const PROMPTS_PARTLY_UNSEEN: readonly [what: string, value: string][] = [
  ['a blank before its sign', `${BLANK}$`],
  ['a blank behind its sign', `$${BLANK}`],
  ['eleven no-break blanks before a dot', `${NO_BREAK_BLANK.repeat(11)}.`],
  ['a no-break blank behind its sign', `>${NO_BREAK_BLANK}`],
  ['a soft hyphen inside its sign', `$${SOFT_HYPHEN}>`],
  ['a soft hyphen behind its sign', `$${SOFT_HYPHEN}`],
]

/** Signs that stay prompts: each is seen from its first character to its last, with or without a blank inside. */
export const PROMPTS_SEEN: readonly string[] = ['$', '>', '%', '#', 'PS>', '>>>', 'C:\\>', '~ $', 'quay ~ >', 'TILL 2 >', '.', markOf(0x2192), markOf(0x25b6), markOf(0x20ac)]
