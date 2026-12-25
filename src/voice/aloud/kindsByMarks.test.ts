import { describe, expect, it } from 'vitest'
import { RUN_KINDS, TOLD_KINDS, cutAt, holdsNone, timesIn } from './testing/kindsByWays'
import type { Kind, Way } from './testing/kindsByWays'
import { withoutUnseen } from './unseenSigns'
import { LEFT_OUT, withoutSecrets } from './withoutSecrets'

const MOST = 1000
const KINDS: readonly Kind[] = [...TOLD_KINDS, ...RUN_KINDS]
const FIRST = 'First the builder.'
const LAST = 'Then the judge.'

const halves = (one: Kind): [string, string] => cutAt(one, one.value.length >> 1)

/** A value over a line break, with a mark of Markdown at the break: what stands on the two lines, or three. */
const BREAKS: readonly { way: string; lines: (above: string, below: string) => string[] }[] = [
  { way: 'behind quote marks', lines: (above, below) => [`> ${above}`, `> ${below}`] },
  { way: 'behind a list mark and its indent', lines: (above, below) => [`- ${above}`, `  ${below}`] },
  { way: 'behind a numbered list mark and its indent', lines: (above, below) => [`1. ${above}`, `   ${below}`] },
  { way: 'before two blanks', lines: (above, below) => [`${above}  `, below] },
  { way: 'before a backslash', lines: (above, below) => [`${above}\\`, below] },
  { way: 'between table bars', lines: (above, below) => [`| ${above}`, `${below} |`] },
  { way: 'between stars', lines: (above, below) => [`**${above}`, `${below}**`] },
  { way: 'around an empty line', lines: (above, below) => [above, '', below] },
  { way: 'before a break tag', lines: (above, below) => [`${above}<br>`, below] },
]
const laid = (lines: string[]): { text: string; around: string[] } => ({ text: [FIRST, ...lines, LAST].join('\n'), around: [FIRST, LAST] })
const OVER_A_BREAK: readonly Way[] = BREAKS.map(({ way, lines }) => ({ way: `cut in two at its middle ${way}`, lay: (one) => laid(lines(...halves(one))) }))

/** A value with marks of Markdown inside it, behind so many of its signs. */
const MARKS: readonly { way: string; lay: (head: string, tail: string) => string }[] = [
  { way: 'two stars around its head', lay: (head, tail) => `**${head}**${tail}` },
  { way: 'a star around its tail', lay: (head, tail) => `${head}*${tail}*` },
  { way: 'two underscores around both', lay: (head, tail) => `__${head}____${tail}__` },
  { way: 'an underscore around its head', lay: (head, tail) => `_${head}_${tail}` },
  { way: 'two tildes around its tail', lay: (head, tail) => `${head}~~${tail}~~` },
  { way: 'a backslash', lay: (head, tail) => `${head}\\${tail}` },
  { way: 'a tag around its tail', lay: (head, tail) => `${head}<b>${tail}</b>` },
  { way: 'an entity', lay: (head, tail) => `${head}&#8203;${tail}` },
  { way: 'a named entity', lay: (head, tail) => `${head}&zwnj;${tail}` },
  { way: 'a comment', lay: (head, tail) => `${head}<!-- -->${tail}` },
]
const INSIDE: readonly Way[] = MARKS.map(({ way, lay }) => ({
  way: `${way} inside it`,
  lay: (one) => {
    const at = one.value.length >> 1
    return laid([`I found ${one.said.replace(one.value, lay(one.value.slice(0, at), one.value.slice(at)))} in the notes.`])
  },
}))

/** The cells of a table where `holds` is not so of what comes back and the lines around the value, each as its kind and its way: never a value. */
function cells(kinds: readonly Kind[], ways: readonly Way[], holds: (back: string, one: Kind, around: string[]) => boolean): string[] {
  return kinds.flatMap((one) =>
    ways.flatMap((way) => {
      const { text, around } = way.lay(one)
      return holds(withoutSecrets(text, MOST), one, around) ? [] : [`${one.kind}, ${way.way}`]
    }),
  )
}

/** The cells where eight signs in a row of the value come back, or the sentence does not stand once. */
const open = (kinds: readonly Kind[], ways: readonly Way[]): string[] => cells(kinds, ways, (back, one) => holdsNone(back, one.value, withoutUnseen) && timesIn(back, LEFT_OUT) === 1)
/** The cells where a line beside the value does not come back. */
const lostBeside = (kinds: readonly Kind[], ways: readonly Way[]): string[] => cells(kinds, ways, (back, _one, around) => around.every((line) => back.split('\n').includes(line)))

const kindOf = (name: string): Kind => KINDS.find((one) => one.kind === name)!

describe('a made-up secret that is written with marks of Markdown', () => {
  it('leaves no eight signs in a row of a value that lies over a line break with a mark at the break: every kind by every mark', () => {
    expect([KINDS.length, OVER_A_BREAK.length, KINDS.length * OVER_A_BREAK.length]).toEqual([32, 9, 288])
    expect(open(KINDS, OVER_A_BREAK)).toEqual([])
    // The walk of the lines as written takes the lower half with the line under it in thirty-two.
    expect(lostBeside(KINDS, OVER_A_BREAK).length).toBe(32)
  })

  it('leaves no eight signs in a row of a value that has marks inside it: every kind by every mark', () => {
    expect([INSIDE.length, KINDS.length * INSIDE.length]).toEqual([10, 320])
    expect(open(KINDS, INSIDE)).toEqual([])
    expect(lostBeside(KINDS, INSIDE)).toEqual([])
  })

  it('leaves out both lines of an id cut behind its eleventh sign under quote marks, and of a token cut behind its sixteenth before a break tag', () => {
    const [id, token] = [kindOf('an access key id'), kindOf('a token of Hugging Face')]
    const quoted = laid(cutAt(id, 11).map((line) => `> ${line}`))
    const [above, below] = cutAt(token, 16)
    const tagged = laid([`${above}<br>`, below])
    expect(withoutSecrets(quoted.text, MOST)).toBe([FIRST, LEFT_OUT, LAST].join('\n'))
    // The line under the token goes with its lower half.
    expect(withoutSecrets(tagged.text, MOST)).toBe([FIRST, LEFT_OUT].join('\n'))
  })

  it('hands on honest lines that bear the same marks, byte for byte', () => {
    const honest = [
      ['> The builder makes a plan.', '> The judge reads it.'],
      ['- Open the gate', '  when the queue is empty.', '1. Close it again', '   before the night.'],
      ['| Step | Who |', '| --- | --- |', '| Plan | **builder** |', '| Read | ~~judge~~ reviewer |'],
      ['The plan stands.  ', 'The judge agrees.\\', 'Nothing else is new.<br>', 'See you tomorrow.'],
      ['**First** the *builder*, then the __judge__ &amp; the _queue_.', '', 'A comment <!-- of no weight --> and a path C:\\work\\plan.'],
    ]
    for (const lines of honest) expect(withoutSecrets(lines.join('\n'), MOST)).toBe(lines.join('\n'))
  })
})
