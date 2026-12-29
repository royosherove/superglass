import { describe, expect, it } from 'vitest'
import { TAKE_MOST_MS } from './take'
import type { At, Take } from './take'
import type { CardNoted } from './takeCard'
import { bytesOfTake, takeOfBytes } from './takesKept'
import { TAKE_STANDING_MOST } from './takeStanding'
import { readTake, writeTake } from './takeWritten'
import { MADE, richTake, stillTake, taken, turned, written } from './takeWrittenTestkit'
import type { Raw } from './takeWrittenTestkit'

type Track = ReadonlyArray<At<CardNoted | null>>

/** The card of the crane comes in a corner, its neighbour is pointed at, it goes, and the card of a connector stands beside the line. */
const STOOD: Track = [
  { ms: 100, is: { kind: 'shape', id: 'crane', stands: 'corner', neighbour: null } },
  { ms: 240, is: { kind: 'shape', id: 'crane', stands: 'corner', neighbour: 'dock' } },
  { ms: 610, is: null },
  { ms: 900, is: { kind: 'connector', id: 'rail', stands: 'beside', neighbour: null } },
]
const STOOD_ROWS = '[[100,0,"crane","corner",""],[240,0,"crane","corner","dock"],[610],[900,1,"rail","beside",""]]'
/** A take of one second with every other track. */
const FULL: Take = {
  ...richTake(),
  length: 1000,
  pointer: [{ ms: 0, is: { x: 0.25, y: 0.5, down: true } }],
  selection: [{ ms: 100, is: { nodeIds: ['crane'], edgeIds: [] } }],
  commands: [{ ms: 120, is: { id: 'yard.sweep', byKey: false } }],
  hover: [{ ms: 90, is: { nodeId: 'winch', edgeId: null, loopId: null } }],
  layer: [{ ms: 0, is: 'cellar' }],
}
const STILL = { ...stillTake(), length: 1000 }
const holding = (card: Track = STOOD, bare: Take = STILL): Take => ({ ...bare, card })
/** A written take whose track of the card is these rows. */
const withRows = (rows: unknown, bare: Take = FULL): string => turned(holding(STOOD, bare), (raw) => void (raw.card = rows))
/** The rows that were read of the track, and the track of the take that came of the text. */
function readOf(text: string): { counted: number; card: Track | undefined; plays: boolean } {
  let counted = 0
  const answer = readTake(text, (work, many) => void (work === 'card' && (counted += many)))
  return { counted, card: answer.ok ? answer.take.card : undefined, plays: answer.ok }
}

describe('the card of a take as it is written', () => {
  it('stands last, a row of its time, a number for the kind, the id, the one word of how it stood and the neighbour, and leaves the rest of the text to the letter', () => {
    for (const bare of [STILL, FULL]) {
      const text = written(holding(STOOD, bare))
      expect(text).toBe(`${written(bare).slice(0, -1)},"card":${STOOD_ROWS}}`)
      expect((JSON.parse(text) as Raw).version).toBe(1)
    }
  })

  it('is written without the key for a take that holds no entry, and such a text is read to a take with no track', () => {
    expect(written(holding([]))).toBe(written(STILL))
    expect(['card' in taken(written(STILL)), 'card' in taken(withRows([]))]).toEqual([false, false])
  })

  it('is read back entry for entry beside every other track, and through the doors of the kept recordings', () => {
    const take = holding(STOOD, FULL)
    const back = taken(written(take))
    expect(back.card).toEqual(STOOD)
    expect({ ...back, card: undefined }).toEqual({ ...taken(written(FULL)), card: undefined })
    const read = takeOfBytes(bytesOfTake({ take, made: MADE }) as Uint8Array<ArrayBuffer>)
    expect(read.ok && read.take.card).toEqual(STOOD)
  })

  it('keeps the entry of nothing of a take in which no card ever stood', () => {
    expect(taken(written(holding([{ ms: 0, is: null }]))).card).toEqual([{ ms: 0, is: null }])
  })
})

describe('a track of the card that is not as a track is', () => {
  const ROW = [100, 0, 'crane', 'corner', '']
  it.each<[string, unknown]>([
    ['is no list', { 0: ROW }],
    ['is a text', 'crane'],
    ['holds a hole', [ROW, null]],
    ['holds an empty row', [ROW, []]],
    ['holds a row that ends before its fifth place', [ROW, [600, 0, 'crane', 'corner']]],
    ['holds a third kind of item', [[100, 2, 'crane', 'corner', '']]],
    ['holds a word for the kind', [[100, 'shape', 'crane', 'corner', '']]],
    ['holds an empty id', [[100, 0, '', 'corner', '']]],
    ['holds an id of 81 letters', [[100, 0, 'c'.repeat(81), 'corner', '']]],
    ['holds a third word for how it stood', [[100, 0, 'crane', 'middle', '']]],
    ['holds a word that every object has', [[100, 0, 'crane', 'constructor', '']]],
    ['holds a neighbour that is no id', [[100, 0, 'crane', 'corner', 7]]],
    ['holds a time that runs back', [ROW, [99]]],
    ['holds a time before the press', [[-1, 0, 'crane', 'corner', '']]],
    ['holds a part of a millisecond', [[0.5, 0, 'crane', 'corner', '']]],
    ['holds a time after the end', [ROW, [1_001]]],
  ])('is dropped whole where it %s: the take is the one without the track', (_, rows) => {
    const text = withRows(rows)
    expect(readOf(text)).toMatchObject({ card: undefined, plays: true })
    expect(taken(text)).toEqual(taken(written(FULL)))
  })

  it('is dropped before a row is read where it holds more rows than a track may, and read whole at the bound', () => {
    const rows = (many: number) => Array.from({ length: many }, (_, at) => (at % 2 === 0 ? [at * 33, 0, `shape-${at}`, 'corner', ''] : [at * 33]))
    const longest: Take = { ...STILL, length: TAKE_MOST_MS }
    expect(readOf(withRows(rows(TAKE_STANDING_MOST + 1), longest))).toEqual({ counted: 0, card: undefined, plays: true })
    const read = readOf(withRows(rows(TAKE_STANDING_MOST), longest))
    expect([read.counted, read.card?.length]).toEqual([TAKE_STANDING_MOST, TAKE_STANDING_MOST])
  })

  it('is written without the track where an entry in memory is not as a track is: the take is kept', () => {
    const bad = { kind: 'shape', id: 'c'.repeat(81), stands: 'corner', neighbour: null } as const
    expect(writeTake(holding([{ ms: 10, is: bad }]), { made: MADE })).toEqual({ ok: true, text: written(STILL) })
  })

  it('keeps an id that the drawing does not hold, and passes over what a row holds after its five', () => {
    expect(readOf(withRows([[-0, 0, 'never-drawn', 'beside', '', 'more']])).card).toEqual([{ ms: 0, is: { kind: 'shape', id: 'never-drawn', stands: 'beside', neighbour: null } }])
  })
})
