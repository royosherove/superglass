import { describe, expect, it } from 'vitest'
import { NAME } from '../name.mjs'
import { TAKE_MOST_MS, TAKE_POINTER_MOST, TAKE_RATE } from './take'
import type { At, PointerPlace, Take } from './take'
import { readTake, writeTake } from './takeWritten'
import { MADE, refusal, stillTake, taken, turned, written } from './takeWrittenTestkit'

type Track = ReadonlyArray<At<PointerPlace | null>>

/** A hand comes onto the canvas, presses, drags, lets go and leaves. */
const HAND: Track = [
  { ms: 40, is: { x: 0.25, y: 0.5, down: false } },
  { ms: 80, is: { x: 0.25, y: 0.5, down: true } },
  { ms: 120, is: { x: 0.3125, y: 0.4, down: true } },
  { ms: 160, is: { x: 0.3125, y: 0.4, down: false } },
  { ms: 400, is: null },
  { ms: 900, is: { x: 1, y: 0, down: false } },
]
/** A take of one second with nothing but its drawing, and the same take with a track of the pointer. */
const STILL = stillTake()
const pointed = (pointer: Track = HAND): Take => ({ ...STILL, pointer })
/** A written take whose track is these rows. */
const withRows = (rows: unknown): string => turned(pointed(), (raw) => void (raw.pointer = rows))
const damaged = (place: number): string => `This recording is damaged: the place ${place} of its pointer is not as a recording is written.`
/** Rows of a pointer that never rests, a thirtieth of a second apart. */
const busy = (many: number): number[][] => Array.from({ length: many }, (_, at) => [Math.floor((at * 1000) / TAKE_RATE), ((at * 37) % 10_001) / 10_000, ((at * 91) % 10_001) / 10_000, at % 2])

describe('the pointer of a take as it is written', () => {
  it('stands after the events as a list of its own: a row of its time, two shares and 1 for a button that is down, and its time alone where the pointer left the canvas', () => {
    const text = written(pointed())
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'pointer'])
    expect(text.endsWith(',"pointer":[[40,0.25,0.5,0],[80,0.25,0.5,1],[120,0.3125,0.4,1],[160,0.3125,0.4,0],[400],[900,1,0,0]]}')).toBe(true)
  })

  it('writes a take in which no hand moved, and one with an empty track, to the letter as a take of before the pointer was noted', () => {
    const before = written(STILL)
    expect([written({ ...STILL, pointer: undefined }), written(pointed([]))]).toEqual([before, before])
    expect(before).not.toContain('pointer')
  })

  it('adds 442,673 bytes for ten minutes of a pointer that never rests: under one hundredth of what a take may weigh', () => {
    const still = written({ ...stillTake(), length: TAKE_MOST_MS })
    const moving = turned({ ...stillTake(), length: TAKE_MOST_MS }, (raw) => void (raw.pointer = busy(TAKE_POINTER_MOST)))
    expect(taken(moving).pointer).toHaveLength(TAKE_POINTER_MOST)
    expect(new TextEncoder().encode(written(taken(moving))).length - new TextEncoder().encode(still).length).toBe(442_673)
  })

  it.each<[string, Track, string]>([
    ['a place outside the box of the stage', [{ ms: 10, is: { x: 1.25, y: 0.5, down: false } }], damaged(1)],
    ['a place that is no number', [{ ms: 10, is: { x: Number.NaN, y: 0.5, down: false } }], damaged(1)],
    ['a time after the end of the take', [{ ms: 1001, is: null }], damaged(1)],
    ['a time before the entry before it', [...HAND.slice(0, 2), { ms: 79, is: null }], 'This recording is damaged: the place 3 of its pointer is earlier than the one before it.'],
    ['more entries than a take of ten minutes holds', Array.from({ length: TAKE_POINTER_MOST + 1 }, () => ({ ms: 0, is: null })), `This recording holds more places of the pointer than ${NAME.display} keeps.`],
  ])('is not kept with %s: what is written is read', (_, track, why) => {
    expect(writeTake(pointed(track), { made: MADE })).toEqual({ ok: false, why })
  })
})

describe('the pointer of a take read back', () => {
  it('is the track that was written, and the film beside it is the same', () => {
    const read = taken(written(pointed()))
    expect(read.pointer).toEqual(HAND)
    expect({ ...read, pointer: undefined }).toEqual({ ...taken(written(STILL)), pointer: undefined })
  })

  it('reads a take with no track, and one whose track is empty, as a take that holds none', () => {
    expect(['pointer' in taken(written(STILL)), 'pointer' in taken(withRows([]))]).toEqual([false, false])
  })

  it('passes over what a row holds after its four numbers', () => {
    expect(taken(withRows([[40, 0.25, 0.5, 1, 'left', { wheel: 3 }], [50, 0.5, 0.5, 0, 2]])).pointer).toEqual([
      { ms: 40, is: { x: 0.25, y: 0.5, down: true } },
      { ms: 50, is: { x: 0.5, y: 0.5, down: false } },
    ])
  })

  it.each<[string, unknown, string]>([
    ['is no list', { 0: [40, 0.5, 0.5, 0] }, 'This recording is damaged: its track of the pointer is not as a recording is written.'],
    ['is a text', '[[40,0.5,0.5,0]]', 'This recording is damaged: its track of the pointer is not as a recording is written.'],
    ['holds a row that is no list', [[40, 0.5, 0.5, 0], { ms: 50 }], damaged(2)],
    ['holds an empty row', [[]], damaged(1)],
    ['holds a row of two numbers', [[40, 0.5]], damaged(1)],
    ['holds a row of three numbers', [[40, 0.5, 0.5]], damaged(1)],
    ['holds a share above 1', [[40, 1.0001, 0.5, 0]], damaged(1)],
    ['holds a share below 0', [[40, 0.5, -0.0001, 0]], damaged(1)],
    ['holds a share that is a text', [[40, '0.5', 0.5, 0]], damaged(1)],
    ['holds a share that is nothing', [[40, null, 0.5, 0]], damaged(1)],
    ['holds a button that is neither 0 nor 1', [[40, 0.5, 0.5, 2]], damaged(1)],
    ['holds a button that is a word', [[40, 0.5, 0.5, true]], damaged(1)],
    ['holds a time below 0', [[-1, 0.5, 0.5, 0]], damaged(1)],
    ['holds a time that is a text', [['40']], damaged(1)],
    ['holds a time after the end of the take', [[40, 0.5, 0.5, 0], [1000.5]], damaged(2)],
    ['holds a time before the row before it', [[40, 0.5, 0.5, 0], [39]], 'This recording is damaged: the place 2 of its pointer is earlier than the one before it.'],
  ])('is refused in a sentence where its track %s', (_, rows, why) => {
    expect(refusal(withRows(rows))).toBe(why)
  })

  it('holds a number that JSON reads past every number for no number', () => {
    const text = withRows([[40, 0.5, 0.5, 0]]).replace('[40,0.5,0.5,0]', '[40,1e999,0.5,0]')
    expect(refusal(text)).toBe(damaged(1))
  })

  it('reads as many rows as a take of ten minutes holds and refuses one more before it reads a row, the work held by counting: one a row', () => {
    const workOf = (many: number): { rows: number; said: string } => {
      let rows = 0
      const text = turned({ ...stillTake(), length: TAKE_MOST_MS }, (raw) => void (raw.pointer = busy(many)))
      const answer = readTake(text, (work, more) => void (work === 'pointer' && (rows += more)))
      return { rows, said: answer.ok ? 'read' : answer.why }
    }
    expect(workOf(TAKE_POINTER_MOST)).toEqual({ rows: TAKE_POINTER_MOST, said: 'read' })
    expect(workOf(TAKE_POINTER_MOST + 1)).toEqual({ rows: 0, said: `This recording holds more places of the pointer than ${NAME.display} reads.` })
  })
})
