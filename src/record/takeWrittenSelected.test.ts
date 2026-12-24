import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, Selection } from '../model/types'
import { LIMITS } from '../model/validate'
import { NAME } from '../name.mjs'
import { TAKE_MOST_MS } from './take'
import type { At, Take } from './take'
import { selectedAt, TAKE_SELECTED_IDS_MOST, TAKE_SELECTED_MOST, takeShowsSelected } from './takeSelected'
import { bytesOfTake, takeOfBytes } from './takesKept'
import { readTake, TAKE_MOST_BYTES, writeTake } from './takeWritten'
import { MADE, PROTO, refusal, seededTake, stillTake, taken, turned, withShapes, written, yard } from './takeWrittenTestkit'

type Track = ReadonlyArray<At<Selection>>

/** Whole numbers below a bound, the same for the same seed. */
function drawn(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below)
  }
}

const weighs = (text: string): number => new TextEncoder().encode(text).length

/** Three shapes of the yard and three that it does not hold; connectors, of which the yard holds none. */
const SHAPES = ['crane', 'dock', 'shed', 'winch', 'hoist.2', 'gantry_9']
const ROPES = ['rope', 'chain:1', 'hawser-4']

/** A crane is selected, then the dock with it and a rope, then nothing. */
const HELD: Track = [
  { ms: 120, is: { nodeIds: ['crane'], edgeIds: [] } },
  { ms: 480, is: { nodeIds: ['crane', 'dock'], edgeIds: ['rope'] } },
  { ms: 910, is: { nodeIds: [], edgeIds: [] } },
]
/** A take of one second with nothing but its drawing, and the same take with a track of the selection. */
const STILL = stillTake()
const selecting = (selection: Track = HELD, bare: Take = STILL): Take => ({ ...bare, selection })
/** A written take whose track of the selection is these rows. */
const withRows = (rows: unknown, bare: Take = STILL): string => turned(selecting(HELD, bare), (raw) => void (raw.selection = rows))
const LONGEST: Take = { ...STILL, length: TAKE_MOST_MS }

const NO_TRACK = 'This recording is damaged: its track of the selection is not as a recording is written.'
const damaged = (entry: number): string => `This recording is damaged: the entry ${entry} of its selection is not as a recording is written.`
const TOO_MANY_CHANGES = `This recording holds more changes of the selection than ${NAME.display} reads.`
const TOO_MANY_IDS = `This recording selects more shapes and connectors than ${NAME.display} reads.`

/** Ids that differ, each of so many letters. */
const idsOf = (many: number, from = 0, letters = 7): string[] => Array.from({ length: many }, (_, at) => `q${String(from + at).padStart(letters - 1, '0')}`)

/** The work of reading the selection of a text, one a row and one an id, and the sentence where the text is refused. */
function workOf(text: string): { counted: number; said: string } {
  let counted = 0
  const answer = readTake(text, (work, many) => void (work === 'selection' && (counted += many)))
  return { counted, said: answer.ok ? 'read' : answer.why }
}

afterEach(() => vi.restoreAllMocks())

describe('a take that holds no selection', () => {
  it('is written to the letter as before a take held one: 200 takes, some with a pointer, half with an empty track', () => {
    // The ids of a new drawing are drawn by chance: here they are drawn by a seed, so that the texts can be held to one digest.
    const next = drawn(20_311)
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((bytes) => {
      if (bytes instanceof Uint8Array) bytes.forEach((_, at) => (bytes[at] = next(256)))
      return bytes
    })
    const digest = createHash('sha256')
    for (let seed = 1; seed <= 200; seed += 1) {
      const bare = seededTake(900 + seed * 13, 2 + (seed % 9))
      const pointer = seed % 3 === 0 ? [{ ms: 0, is: { x: next(1000) / 1000, y: 0.5, down: seed % 2 === 0 } }, { ms: Math.floor(bare.length), is: null }] : undefined
      const take: Take = { ...bare, ...(pointer && { pointer }), ...(seed % 2 === 0 && { selection: [] }) }
      digest.update(written(take))
    }
    expect(digest.digest('hex')).toBe('1fabf14cd467a87add331055cd5fe0dd6de5d3a84f146b516495c9d5c423957f')
  })

  it('is read as a take with no track, and so is a text whose track is empty', () => {
    expect(['selection' in taken(written(STILL)), 'selection' in taken(withRows([]))]).toEqual([false, false])
  })
})

describe('the selection of a take as it is written', () => {
  it('stands last, after the events and after the pointer: a row of its time, the shapes and the connectors, and its time alone where nothing is selected', () => {
    const text = written(selecting())
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'selection'])
    expect(text.endsWith('],"selection":[[120,["crane"],[]],[480,["crane","dock"],["rope"]],[910]]}')).toBe(true)
    const pointed = written({ ...selecting(), pointer: [{ ms: 70, is: null }] })
    expect(Object.keys(JSON.parse(pointed) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'pointer', 'selection'])
    expect(pointed.endsWith(',"pointer":[[70]],"selection":[[120,["crane"],[]],[480,["crane","dock"],["rope"]],[910]]}')).toBe(true)
  })

  it('is the text of the same take without its track, letter for letter, up to the key', () => {
    const [bare, held] = [written(STILL), written(selecting())]
    expect(held).toContain(',"selection"')
    expect(held.slice(0, held.indexOf(',"selection"')) + '}').toBe(bare)
  })

  it('adds 16,830,652 bytes where every entry and every id that a take may hold is of 80 letters: a third of what a take may weigh', () => {
    // As the recorder fills a track to both bounds: 18,000 entries of eleven or twelve ids, then the entry that holds nothing.
    const long = (at: number): string => `${'s'.repeat(72)}${String(at).padStart(8, '0')}`
    let ids = 0
    const track: Array<At<Selection>> = Array.from({ length: TAKE_SELECTED_MOST - 1 }, (_, at) => {
      const held = Array.from({ length: at < 2_000 ? 12 : 11 }, () => long((ids += 1)))
      return { ms: at * 33, is: { nodeIds: held.slice(0, 8), edgeIds: held.slice(8) } }
    })
    track.push({ ms: TAKE_MOST_MS, is: { nodeIds: [], edgeIds: [] } })
    expect([track.length, ids]).toEqual([TAKE_SELECTED_MOST, TAKE_SELECTED_IDS_MOST])
    const text = written(selecting(track, LONGEST))
    expect(taken(text).selection).toEqual(track)
    expect(weighs(text) - weighs(written(LONGEST))).toBe(16_830_652)
  })
})

describe('the selection of a take read back', () => {
  it('is the track that was written, entry for entry, each entry an object of its own with lists of its own', () => {
    const back = taken(written(selecting())).selection ?? []
    expect(back).toEqual(HELD)
    expect(new Set([...back.map((entry) => entry.is), ...back.map((entry) => entry.is.nodeIds), ...back.map((entry) => entry.is.edgeIds)]).size).toBe(9)
  })

  it('keeps an id that the drawing does not hold, and an id twice in a list', () => {
    const track: Track = [{ ms: 5, is: { nodeIds: ['winch', 'winch', 'crane'], edgeIds: ['hawser-4', 'hawser-4'] } }]
    expect(taken(written(selecting(track))).selection).toEqual(track)
  })

  it('shows the same selection at every moment, and the same film beside it: 300 takes with tracks of 0 to 40 entries', () => {
    const wrong: number[] = []
    for (let seed = 1; seed <= 300; seed += 1) {
      const next = drawn(seed * 97)
      const bare = seededTake(4_000 + seed, 1 + next(7))
      const some = (from: readonly string[]): string[] => Array.from({ length: 1 + next(4) }, () => from[next(from.length)])
      let ms = 0
      const track: Track = Array.from({ length: next(41) }, () => {
        ms = Math.min(Math.floor(bare.length), ms + next(3) * next(40))
        const holds = next(4)
        return { ms, is: { nodeIds: holds === 0 || holds === 2 ? some(SHAPES) : [], edgeIds: holds === 1 || holds === 2 ? some(ROPES) : [] } }
      })
      const take = selecting(track, bare)
      const back = taken(written(take))
      const shown = (of: Take): Array<{ nodeIds: string[]; edgeIds: string[] }> =>
        track.flatMap(({ ms: at }) => [at - 1, at, at + 1]).map((at) => ({ nodeIds: [...selectedAt(of, at).nodeIds], edgeIds: [...selectedAt(of, at).edgeIds] }))
      const held = back.selection ?? []
      const same =
        JSON.stringify(shown(back)) === JSON.stringify(shown(take)) &&
        takeShowsSelected(back) === takeShowsSelected(take) &&
        held.length === track.length &&
        new Set(held.map((entry) => entry.is)).size === held.length &&
        ('selection' in back) === (track.length > 0)
      if (!same) wrong.push(seed)
      expect({ ...back, selection: undefined }).toEqual({ ...taken(written(bare)), selection: undefined })
    }
    expect(wrong).toEqual([])
  })

  it('passes over what a row holds after its three', () => {
    expect(taken(withRows([[40, ['crane'], ['rope'], 'ring', { cube: 3 }], [50, [], [], 2]])).selection).toEqual([
      { ms: 40, is: { nodeIds: ['crane'], edgeIds: ['rope'] } },
      { ms: 50, is: { nodeIds: [], edgeIds: [] } },
    ])
  })

  it.each<[string, unknown, string]>([
    ['is an object', { 0: [40] }, NO_TRACK],
    ['is a text', '[[40]]', NO_TRACK],
    ['is a number', 7, NO_TRACK],
    ['is the word null', null, NO_TRACK],
    ['holds a row that is no list', [[40], { ms: 50 }], damaged(2)],
    ['holds a row that is a text', ['40'], damaged(1)],
    ['holds an empty row', [[]], damaged(1)],
    ['holds a row of two', [[40, ['crane']]], damaged(1)],
    ['holds a time that is a text', [['40']], damaged(1)],
    ['holds a time below 0', [[-1, ['crane'], []]], damaged(1)],
    ['holds a time after the end of the take', [[40], [1000.5]], damaged(2)],
    ['holds a time before the row before it', [[40, ['crane'], []], [39]], 'This recording is damaged: the entry 2 of its selection is earlier than the one before it.'],
    ['holds shapes that are a text', [[40, 'crane', []]], damaged(1)],
    ['holds shapes that are an object that says a length', [[40, { length: 1, 0: 'crane' }, []]], damaged(1)],
    ['holds a list in its list of shapes', [[40, [['crane']], []]], damaged(1)],
    ['holds an id that is a number', [[40, [5], []]], damaged(1)],
    ['holds an empty id', [[40, [''], []]], damaged(1)],
    ['holds an id of 81 letters', [[40, ['k'.repeat(81)], []]], damaged(1)],
    ['holds an id with a line break', [[40, [String.fromCodePoint(107, 10, 110)], []]], damaged(1)],
    ['holds the name that every object has for what it was made from', [[40, [PROTO], []]], damaged(1)],
    ['holds the id constructor', [[40, ['crane', 'constructor'], []]], damaged(1)],
    ['holds the id toString', [[40, [], ['toString']]], damaged(1)],
    ['holds connectors that are a number', [[40, ['crane'], 3]], damaged(1)],
    ['holds connectors that are nothing', [[40], [50, ['crane'], null]], damaged(2)],
    ['holds a connector of 81 letters', [[40, [], ['r'.repeat(81)]]], damaged(1)],
  ])('is refused in a sentence where its track %s', (_, rows, why) => {
    expect(refusal(withRows(rows))).toBe(why)
  })

  it('holds a number that JSON reads past every number for no time', () => {
    expect(refusal(withRows([[40, ['crane'], []]]).replace('[40,["crane"],[]]', '[1e999,["crane"],[]]'))).toBe(damaged(1))
  })
})

describe('the bounds of a track of the selection, held before the work: one is counted a row and one an id', () => {
  const rests = (many: number): number[][] => Array.from({ length: many }, (_, at) => [at * 33])
  /** Rows that hold 200,000 ids together: 20,000 shapes and 30,000 connectors each. */
  const full = (from = 0): unknown[][] => Array.from({ length: 4 }, (_, at) => [from + at, idsOf(20_000, at * 50_000), idsOf(30_000, at * 50_000 + 20_000)])

  it('reads as many rows as a track may hold, and refuses one more before it reads a row', () => {
    expect(workOf(withRows(rests(TAKE_SELECTED_MOST), LONGEST))).toEqual({ counted: TAKE_SELECTED_MOST, said: 'read' })
    expect(workOf(withRows(rests(TAKE_SELECTED_MOST + 1), LONGEST))).toEqual({ counted: 0, said: TOO_MANY_CHANGES })
  })

  it('reads as many ids as a track may hold, and refuses a row that brings one more before it reads an id of that row', () => {
    expect(TAKE_SELECTED_IDS_MOST).toBe(4 * 50_000)
    expect(workOf(withRows(full()))).toEqual({ counted: 4 + TAKE_SELECTED_IDS_MOST, said: 'read' })
    expect(workOf(withRows([...full(), [9, ['crane'], []]]))).toEqual({ counted: 5 + TAKE_SELECTED_IDS_MOST, said: TOO_MANY_IDS })
    expect(workOf(withRows([...full(), [9, [], idsOf(300)]]))).toEqual({ counted: 5 + TAKE_SELECTED_IDS_MOST, said: TOO_MANY_IDS })
  })

  it('refuses more shapes or more connectors in one row than a drawing may hold, before it reads an id of them', () => {
    expect([LIMITS.nodes, LIMITS.edges]).toEqual([20_000, 40_000])
    expect(workOf(withRows([[40, idsOf(LIMITS.nodes + 1), []]]))).toEqual({ counted: 1, said: damaged(1) })
    expect(workOf(withRows([[40], [50, ['crane'], idsOf(LIMITS.edges + 1)]]))).toEqual({ counted: 2, said: damaged(2) })
  })

  it('reads a track at both bounds for 218,001: no id is read twice', () => {
    const rows = [...rests(TAKE_SELECTED_MOST - 4), ...full(TAKE_MOST_MS - 4)]
    expect(workOf(withRows(rows, LONGEST))).toEqual({ counted: TAKE_SELECTED_MOST + TAKE_SELECTED_IDS_MOST, said: 'read' })
    expect(TAKE_SELECTED_MOST + TAKE_SELECTED_IDS_MOST).toBe(218_001)
  })
})

describe('a take whose track of the selection is not as a track is', () => {
  const crane: Selection = { nodeIds: ['crane'], edgeIds: [] }
  const holed = ['crane']
  holed.length = 3

  it.each<[string, Track]>([
    ['is out of order', [{ ms: 50, is: crane }, { ms: 40, is: { nodeIds: ['dock'], edgeIds: [] } }]],
    ['holds a time after the end of the take', [{ ms: 1001, is: crane }]],
    ['holds an id of 81 letters', [{ ms: 10, is: { nodeIds: ['k'.repeat(81)], edgeIds: [] } }]],
    ['holds an id that is no text', [{ ms: 10, is: { nodeIds: [7 as unknown as string], edgeIds: [] } }]],
    ['holds one entry more than a track may', Array.from({ length: TAKE_SELECTED_MOST + 1 }, () => ({ ms: 0, is: crane }))],
    ['holds more ids than a track may', Array.from({ length: 11 }, (_, at) => ({ ms: at, is: { nodeIds: idsOf(20_000, at * 20_000), edgeIds: [] } }))],
    ['holds a list with a gap', [{ ms: 10, is: { nodeIds: holed, edgeIds: [] } }]],
  ])('is written without the track, to the letter, where the track %s', (_, track) => {
    expect(writeTake(selecting(track), { made: MADE })).toEqual({ ok: true, text: written(STILL) })
  })

  it('is written without the track where the track would bring it past 50 MB, and read back with none', () => {
    // 41 whole drawings of 123 shapes with a label of 10,000 letters: 50.6 million bytes, under the 52.4 million of the bound.
    const press: ArchDocument = withShapes(yard(), idsOf(120))
    const nodes = Object.fromEntries(Object.entries(press.nodes).map(([id, node]) => [id, { ...node, label: 'w'.repeat(LIMITS.label) }]))
    const heavy: Take = { ...stillTake({ ...press, nodes }), states: Array.from({ length: 40 }, (_, at) => ({ ms: at, is: { ...press, nodes, name: `Quay ${at}` } })) }
    const bare = written(heavy)
    // 30,000 ids of 80 letters: 2.5 million bytes more.
    const track: Track = [{ ms: 10, is: { nodeIds: idsOf(15_000, 0, 80), edgeIds: idsOf(15_000, 15_000, 80) } }]
    expect(weighs(bare)).toBeLessThan(TAKE_MOST_BYTES)
    expect(weighs(bare) + weighs(JSON.stringify(track))).toBeGreaterThan(TAKE_MOST_BYTES)
    const text = written(selecting(track, heavy))
    expect(text === bare).toBe(true)
    expect('selection' in taken(text)).toBe(false)
  })
})

describe('a take with a track of the selection through the doors of the kept recordings', () => {
  it('holds its track: its bytes, read back, are a take with the same entries', () => {
    const bytes = bytesOfTake({ take: selecting(), made: MADE })
    const read = takeOfBytes(bytes as Uint8Array<ArrayBuffer>)
    expect(read.ok && read.take.selection).toEqual(HELD)
    expect(read.ok && takeShowsSelected(read.take)).toBe(true)
  })
})
