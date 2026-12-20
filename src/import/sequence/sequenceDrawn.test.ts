import { describe, expect, it } from 'vitest'
import type { Drawn } from '../laid'
import { laidOut } from '../laid'
import { leftOutOf } from '../leftOut'
import type { Tally } from '../leftOut'
import { sequenceDrawn } from './sequenceDrawn'
import { SEQUENCE_LIMITS } from './sequenceLimits'
import type { Sequence, SequenceEvent } from './sequenceRead'
import { NOTES, SEQUENCE_SAYS } from './sequenceWords'
import { answers, cast, pairs, says, talk } from './testing/talk'

const MOST = SEQUENCE_LIMITS.drawnOfEach

/** The drawing of a sequence, and the count of each kind that was left out of it. */
function drawing(sequence: Sequence): { drawn: Drawn; left: Record<string, number> } {
  const tally: Tally = new Map()
  const made = sequenceDrawn(sequence, tally)
  if (!('drawn' in made)) throw new Error(`not drawn: ${JSON.stringify(made)}`)
  return { drawn: made.drawn, left: Object.fromEntries(leftOutOf(tally).map((one) => [one.kind, one.count])) }
}

const refusal = (sequence: Sequence): unknown => sequenceDrawn(sequence, new Map())
const ends = (drawn: Drawn): Array<[unknown, unknown]> => drawn.connectors.map(({ from, to }) => [from, to])

describe('the drawing of a sequence diagram', () => {
  it('draws one shape for each participant in the order of the file, a person where the file says one', () => {
    const { drawn } = drawing({ participants: [{ label: 'Clerk', person: true }, { label: 'Till' }, { label: 'Vault' }], groups: [], events: [] })
    expect(drawn.shapes).toEqual([
      { kind: 'person', label: 'Clerk' },
      { kind: 'box', label: 'Till' },
      { kind: 'box', label: 'Vault' },
    ])
    expect(drawn).toMatchObject({ zones: [], connectors: [], direction: 'right' })
  })

  it('draws two connectors for twelve messages between two participants: one for each way', () => {
    const twelve = Array.from({ length: 12 }, (_, at) => (at % 2 === 0 ? says(0, 1) : says(1, 0)))
    const { drawn, left } = drawing(talk(2, twelve))
    expect(ends(drawn)).toEqual([
      [{ shape: 0 }, { shape: 1 }],
      [{ shape: 1 }, { shape: 0 }],
    ])
    expect(left).toEqual({})
  })

  it('draws the connectors in the order in which their pairs first stand in the file', () => {
    const { drawn } = drawing(talk(3, [says(2, 0), says(0, 1), says(2, 0), says(1, 2), says(0, 1)]))
    expect(ends(drawn)).toEqual([
      [{ shape: 2 }, { shape: 0 }],
      [{ shape: 0 }, { shape: 1 }],
      [{ shape: 1 }, { shape: 2 }],
    ])
  })

  it('says which connector a message travels, and none for a message of a participant to itself or between a pair that no message is of', () => {
    const made = sequenceDrawn(talk(3, [says(1, 2), says(0, 1), says(1, 2), says(0, 0)]), new Map())
    if (!('drawn' in made)) throw new Error(`not drawn: ${JSON.stringify(made)}`)
    expect([made.connectorOf(1, 2), made.connectorOf(0, 1), made.connectorOf(0, 0), made.connectorOf(2, 1)]).toEqual([0, 1, undefined, undefined])
  })

  it('draws a pair in dashes where every message of it is dotted, and solid where one of them is not', () => {
    const { drawn } = drawing(talk(3, [answers(1, 0), answers(1, 0), answers(2, 1), says(2, 1), says(0, 1)]))
    expect(drawn.connectors.map((connector) => connector.style)).toEqual([{ arrowEnd: 'arrow', dash: 'dashed' }, { arrowEnd: 'arrow' }, { arrowEnd: 'arrow' }])
  })

  it('writes the words on a pair that one message travels, and none on a pair that two travel', () => {
    const { drawn } = drawing(talk(3, [says(0, 1, 'Weigh the parcel'), says(1, 2, 'Stamp it'), says(1, 2, 'Shelve it'), says(2, 0)]))
    expect(drawn.connectors.map((connector) => connector.label)).toEqual(['Weigh the parcel', undefined, undefined])
    expect(drawn.connectors.map((connector) => 'label' in connector)).toEqual([true, false, false])
  })

  it('draws nothing for a message of a participant to itself', () => {
    const { drawn, left } = drawing(talk(2, [says(0, 0, 'Count the drawer'), says(0, 1), says(1, 1)]))
    expect(ends(drawn)).toEqual([[{ shape: 0 }, { shape: 1 }]])
    expect(left).toEqual({})
  })

  it('counts what the drawing does not show: a block by its first head alone, and a note under the key that the readers word', () => {
    const events: SequenceEvent[] = [
      { kind: 'created', participant: 1 },
      says(0, 1),
      { kind: 'note', words: 'Checked by hand', at: [0, 1] },
      { kind: 'block', head: 'alt', words: 'the parcel is heavy' },
      says(1, 0),
      { kind: 'block', head: 'else', words: 'it is light' },
      { kind: 'block', head: 'loop', words: 'every hour' },
      { kind: 'block', head: 'and', words: '' },
      { kind: 'block', head: 'option', words: '' },
      { kind: 'divider', words: 'Evening' },
      { kind: 'note', words: 'Closed', at: [1] },
      { kind: 'destroyed', participant: 1 },
    ]
    const { left } = drawing({ participants: cast(2), groups: [{ label: 'Front' }, { label: 'Back' }, { label: 'Yard' }], events })
    expect(left).toEqual({ [NOTES]: 2, blocks: 2, dividers: 1, created: 1, destroyed: 1, groups: 3 })
    expect(Object.keys(left).filter((kind) => kind !== NOTES && !Object.hasOwn(SEQUENCE_SAYS.leftOut, kind))).toEqual([])
  })

  it('counts nothing of a sequence that holds participants alone', () => {
    expect(drawing(talk(4, [])).left).toEqual({})
  })

  it(`draws ${MOST} participants and refuses one more as too many`, () => {
    expect(drawing(talk(MOST, [])).drawn.shapes).toHaveLength(MOST)
    expect(refusal(talk(MOST + 1, [says(0, 1)]))).toEqual({ refused: { kind: 'tooMany', shapes: MOST + 1, connectors: 0, most: MOST } })
  })

  it(`draws ${MOST} pairs and refuses one more as too many, with no pair kept past it`, () => {
    const among = 40
    expect(drawing(talk(among, pairs(MOST, among))).drawn.connectors).toHaveLength(MOST)
    const refused = { refused: { kind: 'tooMany', shapes: among, connectors: MOST + 1, most: MOST } }
    expect(refusal(talk(among, pairs(MOST + 1, among)))).toEqual(refused)
    expect(refusal(talk(among, pairs(among * (among - 1), among)))).toEqual(refused)
  })

  it('keeps two pairs for a great many messages between two participants', () => {
    const many = Array.from({ length: 200_000 }, (_, at) => (at % 2 === 0 ? says(0, 1) : answers(1, 0)))
    const { drawn, left } = drawing(talk(2, many))
    expect(drawn.connectors).toHaveLength(2)
    expect(left).toEqual({})
  })

  it.each([-1, 3, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('answers damaged for a message that names the participant %s of three, and follows it nowhere', (place) => {
    expect(refusal(talk(3, [says(0, 1), says(place, 1)]))).toEqual({ refused: { kind: 'damaged' } })
    expect(refusal(talk(3, [says(2, place)]))).toEqual({ refused: { kind: 'damaged' } })
  })

  it('holds no word of the file in a count or in a refusal', () => {
    const word = 'Quince'
    const named = (count: number): Sequence['participants'] => Array.from({ length: count }, () => ({ label: word }))
    const events: SequenceEvent[] = [says(0, 1, word), says(0, 0, word), { kind: 'note', words: word, at: [0] }, { kind: 'block', head: 'opt', words: word }, { kind: 'divider', words: word }]
    const said = [
      drawing({ participants: named(2), groups: [{ label: word }], events }).left,
      refusal({ participants: named(MOST + 1), groups: [], events }),
      refusal({ participants: named(40), groups: [], events: pairs(MOST + 1, 40).map((message) => ({ ...message, words: word })) }),
      refusal({ participants: named(2), groups: [], events: [says(0, 2, word)] }),
    ]
    expect(JSON.stringify(said)).not.toContain(word)
  })

  it('makes the same drawing and the same counts of the same sequence twice', () => {
    const sequence = talk(5, [says(0, 1, 'Ring'), answers(1, 0), says(3, 4), { kind: 'note', words: 'Late', at: [3] }, says(4, 4), says(0, 1)])
    const [first, second] = [drawing(sequence), drawing(sequence)]
    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
  })

  it('is laid out as every drawing of a file that says no places', () => {
    const { drawn } = drawing({ participants: [{ label: 'Clerk', person: true }, ...cast(2)], groups: [], events: [says(0, 1, 'Ring'), answers(1, 0), says(1, 2), says(1, 2)] })
    const laid = laidOut('counter', drawn)
    if (!('doc' in laid)) throw new Error(`not laid out: ${JSON.stringify(laid)}`)
    expect(Object.values(laid.doc.nodes).map((node) => [node.kind, node.label])).toEqual([['person', 'Clerk'], ['box', 'Desk 1'], ['box', 'Desk 2']]) // prettier-ignore
    expect(Object.values(laid.doc.edges).map((edge) => [edge.label, edge.style.dash])).toEqual([['Ring', 'solid'], ['', 'dashed'], ['', 'solid']]) // prettier-ignore
    expect(laid.leftOut).toEqual([])
  })
})
