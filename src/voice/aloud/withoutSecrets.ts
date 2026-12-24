import { seemsSecret } from '../../fromFile/secrets'

/**
 * A text that is to be read aloud by a speech service, without the lines that look like a secret. The check is
 * the one that a file of a chat is asked with (../../fromFile/secrets.ts), as it stands: it is a help, and no
 * promise that nothing secret is in what goes on.
 */

/** What is spoken, once a text, in the place of the first line that was left out. */
export const LEFT_OUT = 'Something was left out because it looks like a secret.'

/** The length of a text as a line that is read aloud is counted: a sign of two units once. */
const signs = (text: string): number => [...text].length

/** The first `most` signs of a text, ended at a whole word: nothing of it where its first word is longer. */
function wholeWords(text: string, most: number): string {
  const all = [...text]
  if (all.length <= most) return text
  if (most <= 0) return ''
  let end = most
  // A cut inside a word goes back to the gap before it.
  if (!/\s/.test(all[most])) while (end > 0 && !/\s/.test(all[end - 1])) end--
  return all.slice(0, end).join('').trimEnd()
}

/**
 * The text without each line that the check stops, with `LEFT_OUT` once where the first of them stood: a text
 * with no find comes back as it is. Where the check says that all of a text is secret, or names no line, the
 * sentence is all that comes back. The answer is never longer than `most` signs, the sentence counted: the end
 * of the text gives way, at a whole word. `asked` counts the askings of the check: one for each line at the most.
 */
export function withoutSecrets(text: string, most: number, asked: { times: number } = { times: 0 }): string {
  const lines = text.split('\n').map((line, at) => ({ line, at }))
  let first = -1
  for (let left = lines.length; left > 0 && lines.length > 0; left--) {
    asked.times++
    const seems = seemsSecret('', lines.map(({ line }) => line).join('\n'))
    if (seems === null) break
    if (!seems.mayBeSent || seems.line === null || seems.line < 1 || seems.line > lines.length) return LEFT_OUT
    const [stopped] = lines.splice(seems.line - 1, 1)
    if (first < 0 || stopped.at < first) first = stopped.at
  }
  if (first < 0) return text
  const part = (kept: typeof lines): string => kept.map(({ line }) => line).join('\n')
  const before = part(lines.filter(({ at }) => at < first))
  const after = part(lines.filter(({ at }) => at > first))
  const said = (head: string, tail: string): string => [head, LEFT_OUT, tail].filter((one, at) => at === 1 || one !== '').join('\n')
  const whole = said(before, after)
  const over = signs(whole) - most
  if (over <= 0) return whole
  // The end of the text gives way first; the lines before the sentence only where nothing after it is left.
  const tail = wholeWords(after, signs(after) - over)
  if (tail !== '') return said(before, tail)
  return said(wholeWords(before, most - signs(LEFT_OUT) - 1), '')
}
