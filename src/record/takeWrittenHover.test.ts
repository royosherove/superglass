import { describe, expect, it } from 'vitest'
import { NAME } from '../name.mjs'
import { TAKE_MOST_MS } from './take'
import type { At, Take } from './take'
import { hoverAt, TAKE_HOVER_MOST } from './takeHover'
import type { TakeHover } from './takeHover'
import { bytesOfTake, takeOfBytes } from './takesKept'
import { readTake, TAKE_MOST_BYTES, writeTake } from './takeWritten'
import { filmOf, MADE, PROTO, refusal, richTake, stillTake, taken, turned, written } from './takeWrittenTestkit'
import type { Raw } from './takeWrittenTestkit'

type Track = ReadonlyArray<At<TakeHover>>

const weighs = (text: string): number => new TextEncoder().encode(text).length
const NOTHING: TakeHover = { nodeId: null, edgeId: null, loopId: null }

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
/** The pointer rests on the line of the loop of the reprint and the loop lights; it moves onto the press with the loop of the proof picked while the light stands; it leaves; it comes back to the press. */
const LIT: Track = [
  { ms: 120, is: { ...NOTHING, litLoopId: 'reprint' } },
  { ms: 400, is: { nodeId: 'press', edgeId: null, loopId: 'proof', litLoopId: 'reprint' } },
  { ms: 610, is: NOTHING },
  { ms: 700, is: { nodeId: 'press', edgeId: null, loopId: null } },
]
const LIT_ROWS = '[[120,"","","","reprint"],[400,"press","","proof","reprint"],[610],[700,"press","",""]]'
/** A take of a print shop as it was written before an entry could name a lit loop: rows of one place and of four. */
const WRITTEN_BEFORE = `{"format":"${NAME.command}-recording","version":1,"head":{"name":"Print shop","made":1936776600000,"length":1000,"full":false,"look":{"flat":true,"projection":"perspective"}},"start":{"drawing":{"format":"${NAME.command}","version":1,"id":"d_h1taiesa","name":"Print shop","settings":{"background":"#0f2440","layerSpacing":240,"showLayerPlanes":true,"showGrid":true,"showShadows":false,"gridSize":20,"snapToGrid":true,"labelMode":"flat","shapeTheme":"tiles","sim":{"speed":1,"maxPackets":400,"seed":1,"showCounters":false}},"layers":[{"id":"l_a72astxe","name":"Layer 1","visible":true,"locked":false,"color":"#5b8cff"}],"groundLayerId":"l_a72astxe","views":[],"nodes":{"press":{"id":"press","layerId":"l_a72astxe","kind":"box","label":"Press","position":{"x":0,"z":0},"lift":0,"size":{"width":160,"depth":80,"height":28},"rotation":0,"style":{"fill":"#dfe5ee","stroke":"auto","strokeWidth":2,"textColor":"auto","fontSize":15,"bold":true,"italic":false,"opacity":1}},"bindery":{"id":"bindery","layerId":"l_a72astxe","kind":"box","label":"Bindery","position":{"x":220,"z":0},"lift":0,"size":{"width":160,"depth":80,"height":28},"rotation":0,"style":{"fill":"#dfe5ee","stroke":"auto","strokeWidth":2,"textColor":"auto","fontSize":15,"bold":true,"italic":false,"opacity":1}}},"edges":{}},"way":[],"pose":null},"events":[],"hover":[[40,"press","",""],[210],[480,"","belt","reprint"]]}`
/** The rows of the hover of a written text. */
const rowsIn = (text: string): unknown[][] => ((JSON.parse(text) as Raw).hover ?? []) as unknown[][]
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

  it('holds of an entry its time and its ids alone, with its lit loop where one is lit: never a name, a place or a text that an entry carries', () => {
    const more = POINTED.map((entry) => ({ ...entry, name: 'Winch', is: { ...entry.is, label: 'Winch', x: 0.5, y: 0.25, typed: 'a text of a field' } }))
    expect(written(pointing(more))).toBe(written(pointing()))
    const lit = LIT.map((entry) => ({ ...entry, name: 'Reprint', is: { ...entry.is, label: 'Reprint', x: 0.5, typed: 'a text of a field' } }))
    expect(written(pointing(lit))).toBe(written(pointing(LIT)))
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

  it('passes over what a row holds after its six, and reads a row of three empty texts as an entry of nothing', () => {
    expect(taken(withRows([[40, 'winch', '', '', '', '', 'Winch', { x: 1 }], [50, '', '', '', '', '', 9], [60, '', 'cable', 'recheck']])).hover).toEqual([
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

describe('the lit loop of a take as it is written', () => {
  const lit = (litLoopId: string): TakeHover => ({ ...NOTHING, litLoopId })
  /** A written take whose one row of the hover names nothing but this in its fifth place. */
  const fifth = (place: unknown): string => withRows([[40, '', '', '', place]])

  it('is the fifth place of a row, only where a loop is lit: an entry that names a lit loop alone is a row of five with three empty texts, in version 1 and under no new key', () => {
    const text = written(pointing(LIT))
    expect(text.endsWith(`],"hover":${LIT_ROWS}}`)).toBe(true)
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'hover'])
    expect((JSON.parse(text) as Raw).version).toBe(1)
    expect(text.slice(0, text.indexOf(',"hover"')) + '}').toBe(written(STILL))
  })

  it('is read back to the same entry, and the entry of a row of one or of four bears no key of it', () => {
    const back = taken(written(pointing(LIT))).hover ?? []
    expect(back).toEqual(LIT)
    expect(back.map((entry) => 'litLoopId' in entry.is)).toEqual([true, true, false, false])
  })

  it('is written to the same letters by a take that was written, read, written again and read again', () => {
    for (const bare of [STILL, full()]) {
      const first = written(pointing(LIT, bare))
      const second = written(taken(first))
      expect(second).toBe(first)
      expect(written(taken(second))).toBe(first)
    }
  })

  it('leaves the writer with rows of one place and of four alone where no loop is lit: 0 rows of another length in the standing takes and in a text of before', () => {
    const rows = [written(pointing()), written(pointing(POINTED, full())), WRITTEN_BEFORE].flatMap(rowsIn)
    expect(rows).toHaveLength(11)
    expect(rows.filter((row) => row.length !== 1 && row.length !== 4)).toHaveLength(0)
  })

  it('reads a text of before, with rows of one and of four, to the take that it was, and writes it again to the same letters', () => {
    const back = taken(WRITTEN_BEFORE)
    expect(back.hover).toEqual([
      { ms: 40, is: { nodeId: 'press', edgeId: null, loopId: null } },
      { ms: 210, is: NOTHING },
      { ms: 480, is: { nodeId: null, edgeId: 'belt', loopId: 'reprint' } },
    ])
    expect(Object.keys(back.drawing.nodes)).toEqual(['press', 'bindery'])
    expect(written(back)).toBe(WRITTEN_BEFORE)
  })

  it('is passed over by a reader that takes the first four places of a row and no more: that reader finds the same take without the light, and nothing to refuse', () => {
    /** The rule of a reader of before, laid on the rows: a row of one, or of at least four of which the first four are read. */
    const firstFour = (row: unknown[]): unknown[] => (row.length === 1 ? row : row.slice(0, 4))
    const rows = rowsIn(written(pointing(LIT)))
    expect(rows.every((row) => row.length === 1 || row.length >= 4)).toBe(true)
    const without = taken(withRows(rows.map(firstFour))).hover ?? []
    expect(without).toEqual([
      { ms: 120, is: NOTHING },
      { ms: 400, is: { nodeId: 'press', edgeId: null, loopId: 'proof' } },
      { ms: 610, is: NOTHING },
      { ms: 700, is: { nodeId: 'press', edgeId: null, loopId: null } },
    ])
    expect(rowsIn(written(pointing(without))).map((row) => row.length)).toEqual([1, 4, 1, 4])
  })

  it.each<[string, unknown, TakeHover]>([
    ['an id of 80 letters', idOf(80), lit(idOf(80))],
    ['an id that the drawing does not hold', 'never-drawn', lit('never-drawn')],
    ['the empty text, which is none', '', NOTHING],
  ])('keeps in the fifth place %s', (_, place, entry) => {
    expect(taken(fifth(place)).hover).toEqual([{ ms: 40, is: entry }])
  })

  it.each<[string, unknown]>([
    ['an id of 81 letters', 'k'.repeat(81)],
    ['a number', 7],
    ['a list', ['reprint']],
    ['an object', { id: 'reprint' }],
    ['the word null', null],
    ['the word true', true],
    ['a text with a space', String.fromCodePoint(107, 32, 110)],
    ['a text with a line break', String.fromCodePoint(107, 10, 110)],
    ['markup', String.fromCodePoint(60, 98, 62)],
    ['a path', String.fromCodePoint(46, 46, 47, 101, 116, 99)],
    ['what every object has for what it was made from', PROTO],
    ['the id constructor', 'constructor'],
    ['the id toString', 'toString'],
  ])('refuses the take as damaged where the fifth place of a row is %s', (_, place) => {
    expect(refusal(fifth(place))).toBe(damaged(1))
  })

  it('refuses the take at the row whose fifth place is no id, after the rows before it were read: one is counted a row', () => {
    expect(workOf(withRows([[40, '', '', '', 'reprint'], [50], [60, 'press', '', '', 7]]))).toEqual({ counted: 3, said: damaged(3) })
  })

  it('is written without the track, to the letter, where an entry in memory names a lit loop that is no id', () => {
    for (const bad of ['k'.repeat(81), String.fromCodePoint(107, 32, 110), 7 as unknown as string]) expect(writeTake(pointing([{ ms: 10, is: lit(bad) }]), { made: MADE })).toEqual({ ok: true, text: written(STILL) })
  })

  it('adds 6,134,980 bytes where a take holds as many entries as it may, every entry lit and every id of 80 letters: read back entry for entry, twice, and under the bound of a take', { timeout: 120_000 }, () => {
    const track: Track = Array.from({ length: TAKE_HOVER_MOST }, (_, at) => ({ ms: at * 33, is: { nodeId: idOf(80, at), edgeId: idOf(80, at + 1), loopId: idOf(80, at + 2), litLoopId: idOf(80, at + 3) } }))
    const text = written(pointing(track, LONGEST))
    const back = taken(text)
    expect(back.hover).toEqual(track)
    const again = written(back)
    expect(again).toBe(text)
    expect(taken(again).hover).toEqual(track)
    expect(weighs(text) - weighs(written(LONGEST))).toBe(6_134_980)
    expect(weighs(text)).toBeLessThan(TAKE_MOST_BYTES)
  })

  it('comes back through the doors of the kept recordings', () => {
    const read = takeOfBytes(bytesOfTake({ take: pointing(LIT), made: MADE }) as Uint8Array<ArrayBuffer>)
    expect(read.ok && read.take.hover).toEqual(LIT)
    expect(read.ok && hoverAt(read.take, 500)).toEqual({ nodeId: 'press', edgeId: null, loopId: 'proof', litLoopId: 'reprint' })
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
  const winch: TakeHover = { nodeId: 'winch', edgeId: null, loopId: null }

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

describe('the band of a Sankey in a row of the hover', () => {
  /** The pointer is on a band, on a band with a loop lit, and on a shape. */
  const BANDS: Track = [
    { ms: 50, is: { ...NOTHING, bandId: 'rent' } },
    { ms: 200, is: { ...NOTHING, litLoopId: 'reprint', bandId: 'food' } },
    { ms: 400, is: { nodeId: 'winch', edgeId: null, loopId: null } },
  ]
  const BAND_ROWS = [[50, '', '', '', '', 'rent'], [200, '', '', '', 'reprint', 'food'], [400, 'winch', '', '']]

  it('is its sixth place, after an empty fifth where no loop is lit; a row without a band is as long as it was, and the version is 1', () => {
    const text = written(pointing(BANDS))
    expect(rowsIn(text)).toEqual(BAND_ROWS)
    expect((JSON.parse(text) as Raw).version).toBe(1)
    expect(taken(text).hover).toEqual(BANDS)
  })

  it.each<[string, unknown]>([
    ['a number', 7],
    ['nothing', null],
    ['a list', ['rent']],
    ['an id of 81 letters', 'r'.repeat(81)],
    ['an id with a space', String.fromCodePoint(114, 32, 101)],
    ['the empty text', ''],
  ])('is read as none where it is %s: the row keeps its other ids and the take its other rows', (_, band) => {
    expect(taken(withRows([[40, 'winch', '', '', 'reprint', band], [90, '', 'cable', '']])).hover).toEqual([
      { ms: 40, is: { nodeId: 'winch', edgeId: null, loopId: null, litLoopId: 'reprint' } },
      { ms: 90, is: { nodeId: null, edgeId: 'cable', loopId: null } },
    ])
  })
})
