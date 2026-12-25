import { describe, expect, it } from 'vitest'
import { NAME } from '../name.mjs'
import type { Hover } from '../store/canvasToolsHidden'
import { TAKE_MOST_MS } from './take'
import type { At, Take } from './take'
import { hoverAt, TAKE_HOVER_MOST } from './takeHover'
import { bytesOfTake, takeOfBytes } from './takesKept'
import { readTake, writeTake } from './takeWritten'
import { filmOf, MADE, PROTO, refusal, richTake, stillTake, taken, turned, written } from './takeWrittenTestkit'
import type { Raw } from './takeWrittenTestkit'

type Track = ReadonlyArray<At<Hover>>

const weighs = (text: string): number => new TextEncoder().encode(text).length
const NOTHING: Hover = { nodeId: null, edgeId: null, loopId: null }

/** The pointer rests on the winch, then on the cable, leaves, and comes back to the winch with the loop of the recheck picked. */
const POINTED: Track = [
  { ms: 90, is: { nodeId: 'winch', edgeId: null, loopId: null } },
  { ms: 300, is: { nodeId: null, edgeId: 'cable', loopId: null } },
  { ms: 520, is: NOTHING },
  { ms: 800, is: { nodeId: 'winch', edgeId: null, loopId: 'recheck' } },
]
const POINTED_ROWS = '[[90,"winch","",""],[300,"","cable",""],[520],[800,"winch","","recheck"]]'
const STILL = stillTake()
const pointing = (hover: Track = POINTED, bare: Take = STILL): Take => ({ ...bare, hover })
/** A written take whose track of the hover is these rows. */
const withRows = (rows: unknown, bare: Take = STILL): string => turned(pointing(POINTED, bare), (raw) => void (raw.hover = rows))
const LONGEST: Take = { ...STILL, length: TAKE_MOST_MS }
/** A take of one second with every other track: events, a pointer, a selection and a command. */
const full = (): Take => ({
  ...richTake(),
  length: 1000,
  pointer: [
    { ms: 0, is: { x: 0.25, y: 0.5, down: true } },
    { ms: 600, is: null },
  ],
  selection: [{ ms: 100, is: { nodeIds: ['crane'], edgeIds: [] } }],
  commands: [{ ms: 120, is: { id: 'yard.sweep', byKey: false } }],
})

const NO_TRACK = 'This recording is damaged: its track of the hover is not as a recording is written.'
const damaged = (entry: number): string => `This recording is damaged: the entry ${entry} of its hover is not as a recording is written.`
const TOO_MANY = `This recording holds more changes of what the pointer was on than ${NAME.display} reads.`

/** An id of so many letters. */
const idOf = (letters: number, at = 0): string => `h${String(at).padStart(letters - 1, '0')}`
/** Rows of the hover a thirtieth of a second apart, each naming another shape. */
const rowsOf = (many: number, letters = 9): unknown[][] => Array.from({ length: many }, (_, at) => [at * 33, idOf(letters, at), '', ''])

/** The work of reading the hover of a text, one a row, and the sentence where the text is refused. */
function workOf(text: string): { counted: number; said: string } {
  let counted = 0
  const answer = readTake(text, (work, many) => void (work === 'hover' && (counted += many)))
  return { counted, said: answer.ok ? 'read' : answer.why }
}

describe('a take that holds no entry of the hover', () => {
  it('is written without the key, to the letter as the take without the track, and is read as a take with no track', () => {
    for (const bare of [STILL, full()]) expect(written(pointing([], bare))).toBe(written(bare))
    expect(['hover' in taken(written(STILL)), 'hover' in taken(written(full())), 'hover' in taken(withRows([]))]).toEqual([false, false, false])
  })

  it('reads a text that holds no such key to the take that it is without this track: every other track stands', () => {
    const back = taken(written(full()))
    expect(Object.keys(back)).toEqual(['head', 'drawing', 'pose', 'look', 'states', 'poses', 'looks', 'pointer', 'selection', 'commands', 'length', 'full'])
    expect(back.commands).toEqual(full().commands)
  })
})

describe('the hover of a take as it is written', () => {
  it('stands last, after the commands: a row of its time and the ids of the shape, the connector and the loop, the empty text where there is none, and its time alone where there is nothing', () => {
    const text = written(pointing())
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'hover'])
    expect(text.endsWith(`],"hover":${POINTED_ROWS}}`)).toBe(true)
    const beside = written(pointing(POINTED, full()))
    expect(Object.keys(JSON.parse(beside) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'pointer', 'selection', 'commands', 'hover'])
    expect(beside.endsWith(`,"commands":[[120,"yard.sweep",0]],"hover":${POINTED_ROWS}}`)).toBe(true)
  })

  it('is laid into the text of the same take without it, which stands letter for letter up to the key, in version 1', () => {
    for (const bare of [STILL, full()]) {
      const [without, held] = [written(bare), written(pointing(POINTED, bare))]
      expect(held).toContain(',"hover"')
      expect(held.slice(0, held.indexOf(',"hover"')) + '}').toBe(without)
      expect((JSON.parse(held) as Raw).version).toBe(1)
    }
  })

  it('leaves, with its key taken out of the text, the take that the same take without the track is read to', () => {
    for (const bare of [STILL, full()]) {
      const less = turned(pointing(POINTED, bare), (raw) => void delete raw.hover)
      expect(less).toBe(JSON.stringify(JSON.parse(written(bare))))
      expect(taken(less)).toEqual(taken(written(bare)))
    }
  })

  it('holds of an entry its time and its three ids alone: never a name, a place or a text that an entry carries', () => {
    const more = POINTED.map((entry) => ({ ...entry, name: 'Winch', is: { ...entry.is, label: 'Winch', x: 0.5, y: 0.25, typed: 'a text of a field' } }))
    expect(written(pointing(more))).toBe(written(pointing()))
  })

  it('adds 4,640,897 bytes where a take holds as many entries as it may and every id is of 80 letters: under a tenth of what a take may weigh', () => {
    const track: Track = Array.from({ length: TAKE_HOVER_MOST }, (_, at) => ({ ms: at * 33, is: { nodeId: idOf(80, at), edgeId: idOf(80, at + 1), loopId: idOf(80, at + 2) } }))
    const text = written(pointing(track, LONGEST))
    expect(taken(text).hover).toEqual(track)
    expect(weighs(text) - weighs(written(LONGEST))).toBe(4_640_897)
  })
})

describe('the hover of a take read back', () => {
  it('is the track that was written, entry for entry, each entry an object of its own', () => {
    const back = taken(written(pointing())).hover ?? []
    expect(back).toEqual(POINTED)
    expect(new Set([...back, ...back.map((entry) => entry.is)]).size).toBe(8)
    expect(back.some((entry) => entry.is === NOTHING)).toBe(false)
  })

  it('keeps a shape, a connector and a loop that the drawing does not hold, an id of 80 letters, and the same entry several times at one time', () => {
    const longest = idOf(80)
    const track: Track = Array.from({ length: 3 }, () => ({ ms: 5, is: { nodeId: 'never-drawn', edgeId: longest, loopId: 'gone.since_9' } }))
    expect(taken(written(pointing(track))).hover).toEqual(track)
  })

  it('says the same at every moment as the take in memory, beside the same film', () => {
    const take = pointing(POINTED, full())
    const back = taken(written(take))
    for (const ms of POINTED.flatMap((entry) => [entry.ms - 1, entry.ms, entry.ms + 1])) expect(hoverAt(back, ms), String(ms)).toEqual(hoverAt(take, ms))
    expect(filmOf(back)).toEqual(filmOf(take))
  })

  it('passes over what a row holds after its four, and reads a row of three empty texts as an entry of nothing', () => {
    expect(taken(withRows([[40, 'winch', '', '', 'Winch', { x: 1 }], [50, '', '', '', 9], [60, '', 'cable', 'recheck']])).hover).toEqual([
      { ms: 40, is: { nodeId: 'winch', edgeId: null, loopId: null } },
      { ms: 50, is: NOTHING },
      { ms: 60, is: { nodeId: null, edgeId: 'cable', loopId: 'recheck' } },
    ])
  })

  it('reads a time of nought with a minus sign as nought', () => {
    const text = withRows([[0, 'winch', '', '']]).replace('[0,"winch","",""]', '[-0,"winch","",""]')
    expect(text).toContain('[-0,')
    const [entry] = taken(text).hover ?? []
    expect(Object.is(entry.ms, 0)).toBe(true)
  })

  it('is read wherever its key stands in the text, and from the last of two where the text holds the key twice', () => {
    const text = written(pointing())
    const first = JSON.stringify({ hover: [[7, '', 'cable', '']], ...(JSON.parse(written(STILL)) as Raw) })
    expect(taken(first).hover).toEqual([{ ms: 7, is: { nodeId: null, edgeId: 'cable', loopId: null } }])
    const twice = (rows: string): string => `${text.slice(0, -1)},"hover":${rows}}`
    expect(taken(twice('[[7,"","cable",""]]')).hover).toEqual([{ ms: 7, is: { nodeId: null, edgeId: 'cable', loopId: null } }])
    expect(refusal(twice('[[7,"","cable",5]]'))).toBe(damaged(1))
  })

  it.each<[string, unknown, string]>([
    ['is an object', { 0: [40, 'winch', '', ''] }, NO_TRACK],
    ['is a text', '[[40,"winch","",""]]', NO_TRACK],
    ['is a number', 7, NO_TRACK],
    ['is the word null', null, NO_TRACK],
    ['holds a row that is no list', [[40, 'winch', '', ''], { ms: 50, nodeId: 'winch' }], damaged(2)],
    ['holds a row that is a text', ['40'], damaged(1)],
    ['holds an empty row', [[]], damaged(1)],
    ['holds a row of two', [[40, 'winch']], damaged(1)],
    ['holds a row of three', [[40, 'winch', '']], damaged(1)],
    ['holds a time that is a text', [['40', 'winch', '', '']], damaged(1)],
    ['holds a time below 0', [[-1, 'winch', '', '']], damaged(1)],
    ['holds a time between two whole milliseconds', [[40.5, 'winch', '', '']], damaged(1)],
    ['holds a time past every whole number', [[1e308, 'winch', '', '']], damaged(1)],
    ['holds a time after the end of the take', [[40, 'winch', '', ''], [1001]], damaged(2)],
    ['holds a time before the row before it', [[40, 'winch', '', ''], [39]], 'This recording is damaged: the entry 2 of its hover is earlier than the one before it.'],
    ['holds an id that is a number', [[40, 5, '', '']], damaged(1)],
    ['holds an id that is a list', [[40, '', ['cable'], '']], damaged(1)],
    ['holds an id that is the word null', [[40, 'winch', null, '']], damaged(1)],
    ['holds an id of 81 letters', [[40, '', '', 'k'.repeat(81)]], damaged(1)],
    ['holds an id of 10,000 letters', [[40, 'k'.repeat(10_000), '', '']], damaged(1)],
    ['holds an id with a space', [[40, String.fromCodePoint(107, 32, 110), '', '']], damaged(1)],
    ['holds an id with a line break', [[40, '', String.fromCodePoint(107, 10, 110), '']], damaged(1)],
    ['holds an id that is markup', [[40, '', '', String.fromCodePoint(60, 98, 62)]], damaged(1)],
    ['holds an id that is a path', [[40, String.fromCodePoint(46, 46, 47, 101, 116, 99), '', '']], damaged(1)],
    ['names as a shape what every object has for what it was made from', [[40, PROTO, '', '']], damaged(1)],
    ['names as a connector what every object has for what it was made from', [[40, '', PROTO, '']], damaged(1)],
    ['names as a loop what every object has for what it was made from', [[40, '', '', PROTO]], damaged(1)],
    ['holds the id constructor', [[40, 'constructor', '', '']], damaged(1)],
    ['holds the id toString', [[40, '', 'toString', '']], damaged(1)],
    ['is damaged in its last row alone', [[40, 'winch', '', ''], [50], [60, 'winch', '', 7]], damaged(3)],
  ])('refuses the take in a sentence where its track %s', (_, rows, why) => {
    expect(refusal(withRows(rows))).toBe(why)
  })

  it('holds a number that JSON reads past every number for no time', () => {
    expect(refusal(withRows([[40, 'winch', '', '']]).replace('[40,"winch","",""]', '[1e999,"winch","",""]'))).toBe(damaged(1))
  })
})

describe('the bound of a track of the hover, held before the work: one is counted a row', () => {
  it('reads as many rows as a track may hold, each naming another shape, and refuses one more, or a million, before it reads a row', () => {
    expect(TAKE_HOVER_MOST).toBe(18_001)
    expect(workOf(withRows(rowsOf(TAKE_HOVER_MOST), LONGEST))).toEqual({ counted: TAKE_HOVER_MOST, said: 'read' })
    expect(workOf(withRows(rowsOf(TAKE_HOVER_MOST + 1), LONGEST))).toEqual({ counted: 0, said: TOO_MANY })
    expect(workOf(withRows(Array.from({ length: 1_000_000 }, () => [0]), LONGEST))).toEqual({ counted: 0, said: TOO_MANY })
  })

  it('stops at the first row that is not as a row is written', () => {
    expect(workOf(withRows([[40, 'winch', '', ''], [50, 'winch', 7, ''], [60]]))).toEqual({ counted: 2, said: damaged(2) })
  })
})

describe('a take whose track of the hover is not as a track is', () => {
  const winch: Hover = { nodeId: 'winch', edgeId: null, loopId: null }

  it.each<[string, Track]>([
    ['is out of order', [{ ms: 50, is: winch }, { ms: 40, is: winch }]],
    ['holds a time after the end of the take', [{ ms: 1001, is: winch }]],
    ['holds a time between two whole milliseconds', [{ ms: 10.5, is: winch }]],
    ['holds an id of 81 letters', [{ ms: 10, is: { ...winch, loopId: 'k'.repeat(81) } }]],
    ['holds an id with a space', [{ ms: 10, is: { ...winch, edgeId: String.fromCodePoint(107, 32, 110) } }]],
    ['holds an id that is no text', [{ ms: 10, is: { ...winch, nodeId: 7 as unknown as string } }]],
    ['holds one entry more than a track may', Array.from({ length: TAKE_HOVER_MOST + 1 }, () => ({ ms: 0, is: winch }))],
  ])('is written without the track, to the letter, where the track %s', (_, track) => {
    expect(writeTake(pointing(track), { made: MADE })).toEqual({ ok: true, text: written(STILL) })
  })

  it('keeps its selection and its commands where the track of the hover is not as a track is', () => {
    const bare = full()
    expect(written(pointing([{ ms: 1001, is: winch }], bare))).toBe(written(bare))
  })

  it('is written with its track at the bound of the track, and read back with as many entries', () => {
    const track: Track = Array.from({ length: TAKE_HOVER_MOST }, (_, at) => ({ ms: at * 33, is: at === TAKE_HOVER_MOST - 1 ? NOTHING : winch }))
    expect(taken(written(pointing(track, LONGEST))).hover).toHaveLength(TAKE_HOVER_MOST)
  })
})

describe('a take with its hover through the doors of the kept recordings', () => {
  it('holds its track: its bytes, read back, are a take with the same hover', () => {
    const bytes = bytesOfTake({ take: pointing(), made: MADE })
    const read = takeOfBytes(bytes as Uint8Array<ArrayBuffer>)
    expect(read.ok && read.take.hover).toEqual(POINTED)
    expect(read.ok && hoverAt(read.take, 850)).toEqual({ nodeId: 'winch', edgeId: null, loopId: 'recheck' })
  })
})
