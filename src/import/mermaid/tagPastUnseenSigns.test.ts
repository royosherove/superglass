import { describe, expect, it } from 'vitest'
import { labelOf } from '../../drawio/label'
import { timesAsked } from '../../fromFile/testing/asked'
import { leftOutOf } from '../leftOut'
import type { Tally } from '../leftOut'
import { HONEST_WORDS, wordOf } from '../testing/honestWords'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { message, sequenceDiagram, sequenceWalked } from './testing/sequenceText'
import { bytesOf, classDiagram, flowchart, node, tag } from './testing/text'
import { labelOfWords } from './words'

const sign = (code: number): string => String.fromCodePoint(code)
const OPENS = sign(60)
const CLOSES = sign(62)

/** Signs that draw nothing, by their numbers: a soft hyphen, a space of no width, a mark of direction, a byte order mark and three controls. */
const UNSEEN: readonly number[] = [0xad, 0x200b, 0x202e, 0xfeff, 0x0, 0x1b, 0x7f]
const SPACE_OF_NO_WIDTH = sign(0x200b)

/** A tag with signs between its angle sign and what is written in it. */
const tagBehind = (signs: string, inside: string): string => `${OPENS}${signs}${inside}${CLOSES}`

/** The label of the words, and the count of each kind that was left out of them. */
function read(words: string): { label: string; left: Record<string, number> } {
  const said: Tally = new Map()
  const label = labelOfWords(words, said)
  return { label, left: Object.fromEntries(leftOutOf(said).map((one) => [one.kind, one.count])) }
}

/** The labels of the shapes and of the connectors of a drawing that is read, and the count of each kind that was left out. */
function drawn(out: ReturnType<typeof drawnOf>): { shapes: string[]; connectors: (string | undefined)[]; left: Record<string, number> } {
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return {
    shapes: out.drawn.shapes.map((shape) => shape.label),
    connectors: out.drawn.connectors.map((connector) => connector.label),
    left: Object.fromEntries(leftOutOf(out.tally).map((one) => [one.kind, one.count])),
  }
}

/** What stands between the angle sign and the name: each sign alone, and a run of three. */
const RUNS: ReadonlyArray<readonly [what: string, signs: string]> = [
  ...UNSEEN.map((code) => [`U+${code.toString(16).toUpperCase().padStart(4, '0')}`, sign(code)] as const),
  ['a run of three', UNSEEN.slice(1, 4).map(sign).join('')],
]

describe('a tag of a label with signs that draw nothing before its name', () => {
  it.each(RUNS)('is taken off like any tag, a picture and a link counted once and a script gone with its words: %s', (_what, signs) => {
    expect(read(`Pier ${tagBehind(signs, 'img src=x')}north`)).toEqual({ label: 'Pier north', left: { pictures: 1 } })
    expect(read(`${tagBehind(signs, 'a href=x')}Ferry${tag('/a')} two`)).toEqual({ label: 'Ferry two', left: { links: 1 } })
    expect(read(`Dock${tagBehind(signs, 'script')}tide()${tag('/script')} nine`)).toEqual({ label: 'Dock nine', left: {} })
  })

  it.each(RUNS)('is taken off where it closes, with the signs before its slash or after it: %s', (_what, signs) => {
    expect(read(`${tag('b')}Buoy${tagBehind(signs, '/b')} two`)).toEqual({ label: 'Buoy two', left: {} })
    expect(read(`${tag('i')}Buoy${tagBehind('', `/${signs}i`)} two`)).toEqual({ label: 'Buoy two', left: {} })
    expect(read(`Dock${tag('script')}tide()${tagBehind('', `/${signs}script`)} nine`)).toEqual({ label: 'Dock nine', left: {} })
  })

  it.each(RUNS)('stays letters where no name follows the signs: a blank, a digit, or a code that spells the tag: %s', (_what, signs) => {
    expect(read(`3 ${OPENS} 4 and x ${OPENS}5 y${CLOSES}`).label).toBe(`3 ${OPENS} 4 and x ${OPENS}5 y${CLOSES}`)
    expect(read(`a ${OPENS}${signs} b${CLOSES} c`)).toEqual({ label: `a ${OPENS} b${CLOSES} c`, left: {} })
    expect(read(`#lt;${signs}b#gt;Buoy`)).toEqual({ label: `${tag('b')}Buoy`, left: {} })
  })

  it.each(HONEST_WORDS)('leaves a word beside a tag as the cleaning reads it: $name', (word) => {
    expect(read(`${tag('b')}${wordOf(word)}${tag('/b')}`).label).toBe(labelOf(wordOf(word), false))
    expect(read(`${wordOf(word)}${tag('br')}${wordOf(word)}`).label).toBe(labelOf(`${wordOf(word)}\n${wordOf(word)}`, false))
  })

  it.each(RUNS)('is taken off in a node of a flowchart, in the words of a message and in the name of a class: %s', (_what, signs) => {
    const words = `Quay ${tagBehind(signs, 'img src=x')}east`
    expect(drawn(drawnOf(bytesOf(flowchart([node('q', `"${words}"`)]))))).toEqual({ shapes: ['Quay east'], connectors: [], left: { pictures: 1 } })
    expect(drawn(sequenceWalked(sequenceDiagram([message('Till', 'Cook', words)])))).toMatchObject({ connectors: ['Quay east'], left: { pictures: 1 } })
    expect(drawn(drawnOf(bytesOf(classDiagram([`class c["${words}"]`]))))).toMatchObject({ shapes: ['Quay east'], left: { pictures: 1 } })
  })
})

describe('what the label of a megabyte of angle signs asks', () => {
  /** How often the pattern engine is asked while so many angle signs, each with a space of no width after it, become a label. */
  const asks = (pairs: number): number => timesAsked(() => labelOfWords(`${OPENS}${SPACE_OF_NO_WIDTH}`.repeat(pairs), new Map()))

  it('grows in step with its length: four times the signs ask four times as often at the most', () => {
    const pairs = Math.floor(MERMAID_LIMITS.fileBytes / 2)
    expect(asks(pairs)).toBeLessThanOrEqual(4 * asks(pairs / 4))
  })

  it('is what the cleaning alone asks where the words hold no angle sign', () => {
    const plain = `Quay ${SPACE_OF_NO_WIDTH}east #35;1 of 2 * 3`.repeat(200)
    expect(timesAsked(() => labelOfWords(plain, new Map()))).toBe(timesAsked(() => labelOf(plain.replace('#35;', '#'), false)))
  })
})
