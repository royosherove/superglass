import { describe, expect, it } from 'vitest'
import { TAKE_MOST_MS } from './take'
import type { At, Take } from './take'
import type { ModelNoted } from './takeModel'
import { bytesOfTake, takeOfBytes } from './takesKept'
import { TAKE_STANDING_MOST } from './takeStanding'
import { readTake, writeTake } from './takeWritten'
import { MADE, richTake, stillTake, taken, turned, written } from './takeWrittenTestkit'
import type { Raw } from './takeWrittenTestkit'

type Track = ReadonlyArray<At<ModelNoted | null>>

/** The model of the shed comes, is taken in hand, is let go and goes. */
const STOOD: Track = [
  { ms: 300, is: { shape: 'shed', inHand: false } },
  { ms: 520, is: { shape: 'shed', inHand: true } },
  { ms: 700, is: { shape: 'shed', inHand: false } },
  { ms: 880, is: null },
]
const STOOD_ROWS = '[[300,"shed",0],[520,"shed",1],[700,"shed",0],[880]]'
const STILL: Take = { ...stillTake(), length: 1000 }
/** A take of one second with a hover and a card. */
const FULL: Take = {
  ...richTake(),
  length: 1000,
  hover: [{ ms: 90, is: { nodeId: 'shed', edgeId: null, loopId: null } }],
  card: [{ ms: 540, is: { kind: 'shape', id: 'shed', stands: 'corner', neighbour: null } }],
}
const holding = (model: Track = STOOD, bare: Take = STILL): Take => ({ ...bare, model })
/** A written take whose track of the model is these rows. */
const withRows = (rows: unknown, bare: Take = FULL): string => turned(holding(STOOD, bare), (raw) => void (raw.model = rows))
/** The rows that were read of the track, and the track of the take that came of the text. */
function readOf(text: string): { counted: number; model: Track | undefined; plays: boolean } {
  let counted = 0
  const answer = readTake(text, (work, many) => void (work === 'model' && (counted += many)))
  return { counted, model: answer.ok ? answer.take.model : undefined, plays: answer.ok }
}

describe('the small model of a take as it is written', () => {
  it('stands last, a row of its time, the id of the shape and 1 where it was in hand, and leaves the rest of the text to the letter', () => {
    for (const bare of [STILL, FULL]) {
      const text = written(holding(STOOD, bare))
      expect(text).toBe(`${written(bare).slice(0, -1)},"model":${STOOD_ROWS}}`)
      expect((JSON.parse(text) as Raw).version).toBe(1)
    }
    expect(written(holding([]))).toBe(written(STILL))
  })

  it('is read back entry for entry beside the card, and through the doors of the kept recordings', () => {
    const take = holding(STOOD, FULL)
    const back = taken(written(take))
    expect([back.model, back.card, back.hover]).toEqual([STOOD, FULL.card, FULL.hover])
    const read = takeOfBytes(bytesOfTake({ take, made: MADE }) as Uint8Array<ArrayBuffer>)
    expect(read.ok && read.take.model).toEqual(STOOD)
  })
})

describe('a track of the small model that is not as a track is', () => {
  it.each<[string, unknown]>([
    ['is no list', { 0: [300, 'shed', 0] }],
    ['holds a hole', [[300, 'shed', 0], null]],
    ['holds a row that ends before its third place', [[300, 'shed']]],
    ['holds an empty id', [[300, '', 0]]],
    ['holds a number for an id', [[300, 7, 0]]],
    ['holds a third answer to whether it is in hand', [[300, 'shed', 2]]],
    ['holds a time that runs back', [[300, 'shed', 0], [299]]],
    ['holds a time after the end', [[300, 'shed', 0], [1_001]]],
  ])('is dropped whole where it %s: the take keeps its card and every other track', (_, rows) => {
    const text = withRows(rows)
    expect(readOf(text)).toMatchObject({ model: undefined, plays: true })
    expect(taken(text)).toEqual(taken(written(FULL)))
  })

  it('leaves the model where the track of the card is damaged: each costs itself alone', () => {
    const { card: _, ...rest } = FULL
    const torn = turned(holding(STOOD, FULL), (raw) => void (raw.card = 'torn'))
    expect(taken(torn)).toEqual(taken(written(holding(STOOD, rest))))
  })

  it('is dropped before a row is read where it holds more rows than a track may, and read whole at the bound', () => {
    const rows = (many: number) => Array.from({ length: many }, (_, at) => (at % 2 === 0 ? [at * 33, `shape-${at}`, 0] : [at * 33]))
    const longest: Take = { ...STILL, length: TAKE_MOST_MS }
    expect(readOf(withRows(rows(TAKE_STANDING_MOST + 1), longest))).toEqual({ counted: 0, model: undefined, plays: true })
    const read = readOf(withRows(rows(TAKE_STANDING_MOST), longest))
    expect([read.counted, read.model?.length]).toEqual([TAKE_STANDING_MOST, TAKE_STANDING_MOST])
  })

  it('is written without the track where an entry in memory names no id: the take is kept', () => {
    expect(writeTake(holding([{ ms: 10, is: { shape: '', inHand: false } }]), { made: MADE })).toEqual({ ok: true, text: written(STILL) })
  })
})
