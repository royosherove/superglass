import { sign } from './noteDocStepsTexts'

/**
 * Texts that hold code between two fences, for the rows of the parts of a text and of a paste under "As it
 * looks". The words are a made-up truing log of a bicycle workshop.
 */

export const TICKS = sign(0x60).repeat(3)
export const TILDES = sign(0x7e).repeat(3)
const TAB = sign(0x9)

/** Three lines of a block: runs of blanks, a tab, a star and a hash, which are marks outside a block. */
export const LOG_LINES: readonly string[] = ['spoke  3   tension 92', `${TAB}spoke 7 * loose`, '# rim joint at 12']
export const LOG = LOG_LINES.join('\n')

/** A paragraph, a fence that carries a word, the three lines, the closing fence and a paragraph. */
export const fencedLog = (fence: string = TICKS, lineEnd = '\n'): string => ['Wheel 14, rear', `${fence}truing`, ...LOG_LINES, fence, 'Trued by noon'].join(lineEnd)

/** Lines that a made text is drawn from: words, marks of lines, fences of both signs and of several lengths, and lines with no letter. */
const MADE_LINES: readonly string[] = [
  'rim true to a hair',
  'spoke 12  tension 88',
  '- hub greased',
  '2. tyre seated',
  '# Wheel 9',
  `${TAB}dish 2 mm * left`,
  `nipple ${sign(0xa0)}brass${sign(0x200d)}`,
  '',
  '',
  '   ',
  TICKS,
  TICKS,
  `${TICKS}truing`,
  `${TICKS}${sign(0x60)}`,
  `   ${TICKS}`,
  `    ${TICKS}`,
  TILDES,
  `${TILDES} log`,
  `${TILDES}${sign(0x7e)}`,
  sign(0x60).repeat(2),
]
const LINE_ENDS: readonly string[] = ['\n', '\n', '\r\n', '\r']

/** The made lines, and fences with more behind their signs than one word: a command, words between signs, a word closed by the signs, a word and a title. */
export const MADE_LINES_WITH_WORDED_FENCES: readonly string[] = [...MADE_LINES, `${TICKS}true 14 && dish 2`, `${TILDES} loose spokes here ${TILDES}`, `${TICKS}truing${TICKS}`, `${TICKS}log title=rear`]

/** A made text of up to twelve lines, the same for the same numbers. */
export function madeFencedText(next: () => number, lines: readonly string[] = MADE_LINES): string {
  const pick = <One>(of: readonly One[]): One => of[Math.floor(next() * of.length)]
  const lineEnd = pick(LINE_ENDS)
  return Array.from({ length: 1 + Math.floor(next() * 12) }, () => pick(lines)).join(lineEnd)
}

/** How many letters a text holds. Signs, marks and blanks are not counted, and no digit: a numbered list writes digits of its own. */
export const lettersOf = (text: string): number => (text.match(/\p{L}/gu) ?? []).length

/** A command between the signs that opens a sentence, and two lines under it. */
export const COMMAND_IN_A_SENTENCE = `${TICKS}true 14${TICKS} tightens the spokes of the rear wheel\nThen spin the rim\nAnd mark the high spot`
/** A command on the line of a fence, a line, the closing fence and a line. */
export const COMMAND_ON_A_FENCE = `${TICKS}true --wheel 14 && dish --left 2\ntension 92\n${TICKS}\nThen read the gauge`

/**
 * Texts that begin with a fence of three signs with more behind them than one word: no block of code is made of
 * such a text. `laid` says what a paste does with it: its lines as words, or nothing, with a sentence.
 */
export const MORE_THAN_A_WORD: readonly { name: string; text: string; laid: 'words' | 'nothing' }[] = [
  { name: 'a command between the signs that opens a sentence', text: COMMAND_IN_A_SENTENCE, laid: 'words' },
  { name: 'tildes around words', text: `${TILDES} loose spokes are listed here ${TILDES}\nspoke 7\nspoke 12`, laid: 'words' },
  { name: 'one word closed by the signs on its own line', text: `${TICKS}truing${TICKS}\ntension 92`, laid: 'words' },
  { name: 'a sentence, then a block that is closed', text: `${TICKS} the whole reading of the gauge stood here\ntension 92\n${TICKS}\nTrued by noon`, laid: 'nothing' },
  { name: 'a command', text: COMMAND_ON_A_FENCE, laid: 'nothing' },
  { name: 'a sentence on a block with no lines, then a block', text: `${TICKS} spokes that stood on a fence\n${TICKS}\n${TICKS}\ntension 92\n${TICKS}`, laid: 'nothing' },
  { name: 'a word, a blank and a title', text: `${TICKS}log title="rear wheel"\ntension 92\n${TICKS}`, laid: 'nothing' },
  { name: 'a word with a tilde in it', text: `${TILDES}log~2\ntension 92\n${TILDES}`, laid: 'nothing' },
]
