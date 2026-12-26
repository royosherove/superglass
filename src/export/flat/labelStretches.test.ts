import { describe, expect, it } from 'vitest'
import { lineStretches } from './labelStretches'
import type { FlatInks } from './types'

const TEXT = '#111111'
const SOFT = '#777777'
const SIGN = '#00aa00'

/** A label of these words in the colour of the text, with a run of colour at each start. */
const label = (words: string, ...runs: [number, string][]): { color: string; inks: FlatInks } => ({
  color: TEXT,
  inks: { words, runs: runs.map(([start, colour]) => ({ start, colour })) },
})

/** A command, its answer and a second command: the sign in its ink, the answer in the soft ink. */
const SHELL = label('$ ls\nrye oats\n$ pwd', [0, SIGN], [1, TEXT], [5, SOFT], [14, SIGN], [15, TEXT])

describe('the stretches of the lines of a label that wears inks', () => {
  it('cuts the runs to the lines; a blank wears the ink before it', () => {
    expect(lineStretches(SHELL, ['$ ls', 'rye oats', '$ pwd'])).toEqual([
      [
        { text: '$ ', colour: SIGN },
        { text: 'ls', colour: TEXT },
      ],
      [{ text: 'rye oats', colour: SOFT }],
      [
        { text: '$ ', colour: SIGN },
        { text: 'pwd', colour: TEXT },
      ],
    ])
  })

  it('keeps the ink of a line on every piece that it is wrapped into', () => {
    expect(lineStretches(SHELL, ['$ ls', 'rye', 'oats', '$', 'pwd'])).toEqual([
      [
        { text: '$ ', colour: SIGN },
        { text: 'ls', colour: TEXT },
      ],
      [{ text: 'rye', colour: SOFT }],
      [{ text: 'oats', colour: SOFT }],
      [{ text: '$', colour: SIGN }],
      null,
    ])
  })

  it('follows a word that is cut between two letters, and blanks that the wrapping made one', () => {
    const wide = label('first\nabcdef   gh', [0, TEXT], [6, SOFT])
    expect(lineStretches(wide, ['first', 'abc', 'def gh'])).toEqual([null, [{ text: 'abc', colour: SOFT }], [{ text: 'def gh', colour: SOFT }]])
  })

  it('gives the blanks that open a line to its first stretch', () => {
    const indented = label('a\n  b', [0, TEXT], [2, SOFT])
    expect(lineStretches(indented, ['a', '  b'])).toEqual([null, [{ text: '  b', colour: SOFT }]])
  })

  it('says nothing for a line in the colour of the label alone, for an empty line and for a line of blanks', () => {
    const plain = label('one\n\n  \ntwo', [0, TEXT])
    expect(lineStretches(plain, ['one', '', '  ', 'two'])).toEqual([null, null, null, null])
  })

  it('says nothing at all for a label without inks', () => {
    expect(lineStretches({ color: TEXT }, ['one'])).toBeNull()
  })

  it('says nothing at all where a line holds a letter that the words do not hold there: one ink, whole', () => {
    expect(lineStretches(SHELL, ['$ ls', 'rye?oats', '$ pwd'])).toBeNull()
    expect(lineStretches(SHELL, ['$ ls', 'rye oats', '$ pwd', 'more'])).toBeNull()
  })

  it('follows a label of 10,000 letters in 2,500 lines, with as many runs as a label may have', () => {
    const lines = Array.from({ length: 2500 }, (_, at) => (at % 2 ? 'abc' : '$ x'))
    const runs = lines.flatMap((_, at): [number, string][] => (at % 2 ? [[at * 4, SOFT]] : [[at * 4, SIGN], [at * 4 + 1, TEXT]])).slice(0, 400)
    const out = lineStretches(label(lines.join('\n'), ...runs), lines)
    expect(out).toHaveLength(2500)
    expect(out?.[1]).toEqual([{ text: 'abc', colour: SOFT }])
    // Past the last run every line wears its ink.
    expect(out?.[2499]).toEqual([{ text: 'abc', colour: runs[399][1] }])
  })
})
