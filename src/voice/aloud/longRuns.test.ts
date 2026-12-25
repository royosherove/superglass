import { describe, expect, it } from 'vitest'
import { RUN_LEAST, holdsLongRun, oddAtBreak, runAtEdge, wordAtEdge, wordMeetsName } from './longRuns'
import { madeUp, madeUpKey } from './testing/kindsByWays'

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const HEX = '0123456789abcdef'

describe('a long run of letters and digits in a line that is read aloud', () => {
  it.each([24, 32, 40, 64, 200].map((count, at) => [count, madeUp(count, 70 + at)] as const))('is found where it is no word: %i signs counted out', (_count, run) => {
    expect(holdsLongRun(run)).toBe(true)
    expect(holdsLongRun(`I found ${run} in the old notes.`)).toBe(true)
    expect(holdsLongRun(`key="${run}",`)).toBe(true)
  })

  it('is found where slashes, plus signs and dashes part it into pieces that are no words', () => {
    const [first, second, third] = [80, 81, 82].map((seed) => madeUp(13, seed))
    for (const sign of ['/', '+', '-', '_']) expect(holdsLongRun([first, second, third].join(sign))).toBe(true)
    expect(holdsLongRun(`${madeUp(38, 83, BASE64)}==`)).toBe(true)
  })

  it('is found in each body line of a private key, 64 signs as a tool writes them', () => {
    const body = madeUpKey().slice(1, 4)
    expect(body.map((line) => [line.length, holdsLongRun(line)])).toEqual([[64, true], [64, true], [64, true]])
  })

  it.each([
    ['a run shorter than the shortest that is judged', madeUp(RUN_LEAST - 1, 84)],
    ['hex digits alone: a hash of a commit', madeUp(40, 85, HEX)],
    ['hex digits alone, in capitals and small letters: a sum', `${madeUp(32, 86, HEX)}${madeUp(32, 87, HEX).toUpperCase()}`],
    ['a UUID', '6f1c2a9e-4b3d-4c8a-9f27-1a2b3c4d5e6f'],
    ['a UUID in capitals behind a word', 'Request-0B7E61A2-9C4D-4F10-8A3B-5D6E7F809102'],
    ['ids as the app makes them, joined to a path', 'Diagram2/n_k3x9q2ab/e_7h2m4p9d/l_z9y8x7w6'],
    ['a path of many parts', '/opt/work/factory-2/src/ui/agent/setup/AgentSetupPanel2'],
    ['a name in camel case with a digit', 'readsEveryLineOfTheAnswerOnlyOnce2'],
    ['a name that begins with capitals', 'XMLHttpRequestWithRetriesAndBackoff3'],
    ['a name with a number inside', 'sha256SumOfEveryFileInTheWorkspaceFolder'],
    ['a name with underscores', 'Build_Stage_2_of_the_Checkout_Flow_Line'],
    ['the name of a built file with its hash', 'AgentSetupPanelView-B2x9KqLm'],
    ['a name of a package with its version', 'typescript-eslint-parser-v8'],
    ['small letters and digits alone', madeUp(40, 88, 'abcdefghijklmnopqrstuvwxyz0123456789')],
    ['capitals and digits alone', madeUp(40, 89, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')],
    ['letters alone', madeUp(40, 90, BASE64.slice(0, 52))],
  ])('is left where it is %s', (_what, run) => {
    expect(holdsLongRun(run)).toBe(false)
    expect(holdsLongRun(`I found ${run} in the notes.`)).toBe(false)
  })

  it('is not a name where two of its parts are no words, or one that is long', () => {
    expect(holdsLongRun(`AgentSetupPanelView-${madeUp(8, 91)}-${madeUp(8, 92)}`)).toBe(true)
    expect(holdsLongRun(`AgentSetupPanelView-${madeUp(16, 93)}`)).toBe(true)
  })

  it('tells the rest of a value at the edge of a line: a run of eight signs and more that is no name, in the first or the last word', () => {
    const rest = madeUp(12, 97)
    expect([oddAtBreak(`${rest} in the old notes.`, false), oddAtBreak(`  I found "${rest}  `, true)]).toEqual([true, true])
    // The other edge of the same lines holds a word.
    expect([oddAtBreak(`${rest} in the old notes.`, true), oddAtBreak(`I found ${rest}`, false)]).toEqual([false, false])
    for (const line of ['Then the judge.', 'AgentSetupPanel2 is the file.', `${madeUp(7, 98)} is short.`, '12345678 steps', '']) expect(oddAtBreak(line, false)).toBe(false)
    expect([runAtEdge('ends in a run  ', true), runAtEdge('Ends in a stop.', true), runAtEdge('  begins so', false), runAtEdge('"begins so', false), runAtEdge('  ', true)]).toEqual([true, false, true, false, false])
  })

  it('reads each sign of a line a fixed few times: the signs walked grow with the length alone', () => {
    const walked = (line: string): number => {
      const count = { signs: 0 }
      holdsLongRun(line, count)
      return count.signs
    }
    const name = 'AgentSetupPanel2/'.repeat(59).slice(0, 1000)
    for (const line of [madeUp(1000, 94), name, 'a'.repeat(1000), `${madeUp(23, 95)} `.repeat(42).slice(0, 1000)]) {
      expect(line).toHaveLength(1000)
      expect(walked(line)).toBeLessThanOrEqual(3 * 1000)
      // Twice the line makes one run more where the two halves meet.
      expect(walked(line + line)).toBeLessThanOrEqual(2 * walked(line) + 3 * 64)
    }
  })
})

describe('two lines that meet at a break', () => {
  const hash = madeUp(40, 120, '0123456789abcdef')
  const half = madeUp(16, 121)

  it('have a word at each edge, blanks there aside', () => {
    expect([wordAtEdge('I found it  ', true), wordAtEdge('  Then the judge.', false), wordAtEdge('', true), wordAtEdge('one', false)]).toEqual(['it', 'Then', '', 'one'])
  })

  it.each([
    ['a hash above a sentence', `I pushed the fix as ${hash}`, 'The tests pass now.'],
    ['a hash above a sentence of one word', hash, 'Done.'],
    ['a hash above a word and a colon', `- ${hash}`, 'Next: the judge.'],
    ['a hash under a word in capitals', 'The new HEAD', hash],
    ['a name of code above a sentence in brackets', 'It is AgentSetupPanel2', '(Then the judge.)'],
  ])('meet as an ordinary word and a name: %s', (_name, above, below) => {
    expect(wordMeetsName(above, below)).toBe(true)
  })

  it.each([
    ['half a run above a sentence', `I found ${half}`, 'The tests pass now.'],
    ['a hash above a name of code', hash, 'AgentSetupPanel2 is the file.'],
    ['a hash above a word with a digit', hash, 'Step2 is next.'],
    ['two halves of a run', half, madeUp(16, 122)],
    ['an empty line under a hash', hash, ''],
  ])('do not: %s', (_name, above, below) => {
    expect(wordMeetsName(above, below)).toBe(false)
  })
})
