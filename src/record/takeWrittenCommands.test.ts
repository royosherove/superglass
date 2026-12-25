import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { NAME } from '../name.mjs'
import { TAKE_MOST_MS } from './take'
import type { At, Take, TakeCommand } from './take'
import { commandAt, TAKE_COMMANDS_MOST } from './takeCommands'
import { bytesOfTake, takeOfBytes } from './takesKept'
import { readTake, TAKE_MOST_BYTES, writeTake } from './takeWritten'
import { filmOf, MADE, PROTO, refusal, richTake, stillTake, taken, turned, withShapes, written, yard } from './takeWrittenTestkit'
import type { Raw } from './takeWrittenTestkit'

type Track = ReadonlyArray<At<TakeCommand>>

const weighs = (text: string): number => new TextEncoder().encode(text).length
const sumOf = (text: string): string => createHash('sha256').update(text).digest('hex')

/** The yard is swept from a menu, the crane is hoisted by a key, the view is turned from a button. */
const CHOSEN: Track = [
  { ms: 120, is: { id: 'yard.sweep', byKey: false } },
  { ms: 480, is: { id: 'crane.hoist', byKey: true } },
  { ms: 910, is: { id: 'view.turn:left', byKey: false } },
]
const CHOSEN_ROWS = '[[120,"yard.sweep",0],[480,"crane.hoist",1],[910,"view.turn:left",0]]'
/** A take of one second with nothing but its drawing, and the same take with a track of commands. */
const STILL = stillTake()
const choosing = (commands: Track = CHOSEN, bare: Take = STILL): Take => ({ ...bare, commands })
/** A written take whose track of commands is these rows. */
const withRows = (rows: unknown, bare: Take = STILL): string => turned(choosing(CHOSEN, bare), (raw) => void (raw.commands = rows))
const LONGEST: Take = { ...STILL, length: TAKE_MOST_MS }
/** A take with every other track: events, a pointer and a selection. */
const full = (): Take => ({
  ...richTake(),
  pointer: [
    { ms: 0, is: { x: 0.25, y: 0.5, down: true } },
    { ms: 600, is: null },
  ],
  selection: [{ ms: 100, is: { nodeIds: ['crane'], edgeIds: [] } }],
})

const NO_TRACK = 'This recording is damaged: its track of the commands is not as a recording is written.'
const damaged = (entry: number): string => `This recording is damaged: the entry ${entry} of its commands is not as a recording is written.`
const TOO_MANY = `This recording holds more commands than ${NAME.display} reads.`

/** An id of so many letters. */
const idOf = (letters: number, at = 0): string => `c${String(at).padStart(letters - 1, '0')}`
/** Rows of commands a tenth of a second apart. */
const rowsOf = (many: number, letters = 9): unknown[][] => Array.from({ length: many }, (_, at) => [at * 100, idOf(letters, at), at % 2])

/** The work of reading the commands of a text, one a row, and the sentence where the text is refused. */
function workOf(text: string): { counted: number; said: string } {
  let counted = 0
  const answer = readTake(text, (work, many) => void (work === 'commands' && (counted += many)))
  return { counted, said: answer.ok ? 'read' : answer.why }
}

afterEach(() => vi.restoreAllMocks())

describe('a take that holds no command', () => {
  it('is written to the letter as before a take wrote its commands: the sums of a still take, of one with events and of one with every other track', () => {
    // The ids of a new drawing are drawn by chance: here they count up, so that each text can be held to a sum.
    let drawn = 0
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((bytes) => {
      if (bytes instanceof Uint8Array) bytes.forEach((_, at) => (bytes[at] = (drawn += 1) % 256))
      return bytes
    })
    expect([stillTake(), richTake(), full()].map((take) => sumOf(written(take)))).toEqual([
      '766b0a03570ee175e7cedb3e8025d0c26876199058e07e7762d914e2a5bcf2b9',
      '7d0ed0add970ac6fe3636e4cb7fcc7b4cc1725a91f7e4b1d36a60cbab347f920',
      'be5feead1fe88169827c73fd6c52cb6c191330a2c1748e28d4c7377513fa8f74',
    ])
  })

  it('is written without the key where its track is empty, and is read as a take with no track', () => {
    expect(written(choosing([]))).toBe(written(STILL))
    expect(['commands' in taken(written(STILL)), 'commands' in taken(withRows([]))]).toEqual([false, false])
  })
})

describe('the commands of a take as they are written', () => {
  it('stand last, after the events, the pointer and the selection: a row of its time, its id and 1 where a key ran it, else 0', () => {
    const text = written(choosing())
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'commands'])
    expect(text.endsWith(`],"commands":${CHOSEN_ROWS}}`)).toBe(true)
    const beside = written(choosing(CHOSEN, { ...STILL, pointer: [{ ms: 70, is: null }], selection: [{ ms: 80, is: { nodeIds: ['crane'], edgeIds: [] } }] }))
    expect(Object.keys(JSON.parse(beside) as object)).toEqual(['format', 'version', 'head', 'start', 'events', 'pointer', 'selection', 'commands'])
    expect(beside.endsWith(`,"pointer":[[70]],"selection":[[80,["crane"],[]]],"commands":${CHOSEN_ROWS}}`)).toBe(true)
  })

  it('are laid into the text of the same take without them, which stands letter for letter up to the key, in version 1', () => {
    for (const bare of [STILL, { ...full(), length: 1000 }]) {
      const [without, held] = [written(bare), written(choosing(CHOSEN, bare))]
      expect(held).toContain(',"commands"')
      expect(held.slice(0, held.indexOf(',"commands"')) + '}').toBe(without)
      expect((JSON.parse(held) as Raw).version).toBe(1)
    }
  })

  it('hold of a command its time, its id and its bit alone: never a title, the key or a text that an entry carries', () => {
    const more = CHOSEN.map((entry) => ({ ...entry, title: 'Sweep the yard', is: { ...entry.is, title: 'Sweep the yard', key: 'S', typed: 'a text of a field' } }))
    expect(written(choosing(more))).toBe(written(choosing()))
    expect(written(choosing(more)).endsWith(`,"commands":${CHOSEN_ROWS}}`)).toBe(true)
  })

  it('add 562,901 bytes where a take holds as many as it may and every id is of 80 letters: a hundredth of what a take may weigh', () => {
    const track: Track = Array.from({ length: TAKE_COMMANDS_MOST }, (_, at) => ({ ms: at * 100, is: { id: idOf(80, at), byKey: at % 2 === 1 } }))
    const text = written(choosing(track, LONGEST))
    expect(taken(text).commands).toEqual(track)
    expect(weighs(text) - weighs(written(LONGEST))).toBe(562_901)
  })
})

describe('the commands of a take read back', () => {
  it('are the track that was written, entry for entry, each entry an object of its own', () => {
    const back = taken(written(choosing())).commands ?? []
    expect(back).toEqual(CHOSEN)
    expect(new Set([...back, ...back.map((entry) => entry.is)]).size).toBe(6)
  })

  it('keep an id that no command of this app bears, and the same id several times at one time', () => {
    const track: Track = Array.from({ length: 3 }, () => ({ ms: 5, is: { id: 'never.heard-of_9', byKey: true } }))
    expect(taken(written(choosing(track))).commands).toEqual(track)
  })

  it('say the same command at every moment as the take in memory, beside the same film', () => {
    const take = choosing(CHOSEN, { ...full(), length: 1000 })
    const back = taken(written(take))
    for (const ms of CHOSEN.flatMap((entry) => [entry.ms - 1, entry.ms, entry.ms + 1])) expect(commandAt(back, ms), String(ms)).toEqual(commandAt(take, ms))
    expect(filmOf(back)).toEqual(filmOf(take))
  })

  it('pass over what a row holds after its three', () => {
    expect(taken(withRows([[40, 'yard.sweep', 1, 'Sweep the yard', { key: 'S' }], [50, 'crane.hoist', 0, 2]])).commands).toEqual([
      { ms: 40, is: { id: 'yard.sweep', byKey: true } },
      { ms: 50, is: { id: 'crane.hoist', byKey: false } },
    ])
  })

  it('are read wherever their key stands in the text, and from the last of two where the text holds the key twice', () => {
    const text = written(choosing())
    const first = JSON.stringify({ commands: [[7, 'dock.moor', 1]], ...(JSON.parse(written(STILL)) as Raw) })
    expect(taken(first).commands).toEqual([{ ms: 7, is: { id: 'dock.moor', byKey: true } }])
    const twice = (rows: string): string => `${text.slice(0, -1)},"commands":${rows}}`
    expect(taken(twice('[[7,"dock.moor",1]]')).commands).toEqual([{ ms: 7, is: { id: 'dock.moor', byKey: true } }])
    expect(refusal(twice('[[7,"dock.moor",5]]'))).toBe(damaged(1))
  })

  it.each<[string, unknown, string]>([
    ['is an object', { 0: [40, 'yard.sweep', 0] }, NO_TRACK],
    ['is a text', '[[40,"yard.sweep",0]]', NO_TRACK],
    ['is a number', 7, NO_TRACK],
    ['is the word null', null, NO_TRACK],
    ['holds a row that is no list', [[40, 'yard.sweep', 0], { ms: 50, id: 'yard.sweep', byKey: 0 }], damaged(2)],
    ['holds a row that is a text', ['40'], damaged(1)],
    ['holds an empty row', [[]], damaged(1)],
    ['holds a row of its time alone', [[40]], damaged(1)],
    ['holds a row of two', [[40, 'yard.sweep']], damaged(1)],
    ['holds a time that is a text', [['40', 'yard.sweep', 0]], damaged(1)],
    ['holds a time below 0', [[-1, 'yard.sweep', 0]], damaged(1)],
    ['holds a time between two whole milliseconds', [[40.5, 'yard.sweep', 0]], damaged(1)],
    ['holds a time after the end of the take', [[40, 'yard.sweep', 0], [1001, 'yard.sweep', 0]], damaged(2)],
    ['holds a time before the row before it', [[40, 'yard.sweep', 0], [39, 'yard.sweep', 0]], 'This recording is damaged: the entry 2 of its commands is earlier than the one before it.'],
    ['holds an id that is a number', [[40, 5, 0]], damaged(1)],
    ['holds an id that is a list', [[40, ['yard.sweep'], 0]], damaged(1)],
    ['holds an empty id', [[40, '', 0]], damaged(1)],
    ['holds an id of 81 letters', [[40, 'k'.repeat(81), 0]], damaged(1)],
    ['holds an id of 10,000 letters', [[40, 'k'.repeat(10_000), 0]], damaged(1)],
    ['holds an id with a space', [[40, String.fromCodePoint(107, 32, 110), 0]], damaged(1)],
    ['holds an id with a line break', [[40, String.fromCodePoint(107, 10, 110), 0]], damaged(1)],
    ['holds an id that is markup', [[40, String.fromCodePoint(60, 98, 62), 0]], damaged(1)],
    ['holds an id that is a path', [[40, String.fromCodePoint(46, 46, 47, 101, 116, 99), 0]], damaged(1)],
    ['holds an id with a letter that is not of the alphabet of an id', [[40, String.fromCodePoint(107, 233), 0]], damaged(1)],
    ['holds the name that every object has for what it was made from', [[40, PROTO, 0]], damaged(1)],
    ['holds the id constructor', [[40, 'constructor', 0]], damaged(1)],
    ['holds the id toString', [[40, 'toString', 1]], damaged(1)],
    ['holds a third that is 2', [[40, 'yard.sweep', 2]], damaged(1)],
    ['holds a third that is below 0', [[40, 'yard.sweep', -1]], damaged(1)],
    ['holds a third that is a half', [[40, 'yard.sweep', 0.5]], damaged(1)],
    ['holds a third that is the word true', [[40, 'yard.sweep', true]], damaged(1)],
    ['holds a third that is a text', [[40, 'yard.sweep', '1']], damaged(1)],
    ['holds a third that is nothing', [[40, 'yard.sweep', null]], damaged(1)],
    ['holds a third that is a list', [[40, 'yard.sweep', [1]]], damaged(1)],
  ])('refuse the take in a sentence where their track %s', (_, rows, why) => {
    expect(refusal(withRows(rows))).toBe(why)
  })

  it('hold a number that JSON reads past every number for no time', () => {
    expect(refusal(withRows([[40, 'yard.sweep', 0]]).replace('[40,"yard.sweep",0]', '[1e999,"yard.sweep",0]'))).toBe(damaged(1))
  })
})

describe('the bound of a track of commands, held before the work: one is counted a row', () => {
  it('reads as many rows as a track may hold, and refuses one more, or a million, before it reads a row', () => {
    expect(TAKE_COMMANDS_MOST).toBe(6_000)
    expect(workOf(withRows(rowsOf(TAKE_COMMANDS_MOST), LONGEST))).toEqual({ counted: TAKE_COMMANDS_MOST, said: 'read' })
    expect(workOf(withRows(rowsOf(TAKE_COMMANDS_MOST + 1), LONGEST))).toEqual({ counted: 0, said: TOO_MANY })
    expect(workOf(withRows(Array.from({ length: 1_000_000 }, () => [0, 'c', 0]), LONGEST))).toEqual({ counted: 0, said: TOO_MANY })
  })

  it('stops at the first row that is not as a row is written', () => {
    expect(workOf(withRows([[40, 'yard.sweep', 0], [50, 'yard.sweep', 7], [60, 'yard.sweep', 0]]))).toEqual({ counted: 2, said: damaged(2) })
  })
})

describe('a take whose track of commands is not as a track is', () => {
  const sweep: TakeCommand = { id: 'yard.sweep', byKey: false }

  it.each<[string, Track]>([
    ['is out of order', [{ ms: 50, is: sweep }, { ms: 40, is: sweep }]],
    ['holds a time after the end of the take', [{ ms: 1001, is: sweep }]],
    ['holds a time between two whole milliseconds', [{ ms: 10.5, is: sweep }]],
    ['holds an id of 81 letters', [{ ms: 10, is: { id: 'k'.repeat(81), byKey: false } }]],
    ['holds an id with a space', [{ ms: 10, is: { id: String.fromCodePoint(107, 32, 110), byKey: true } }]],
    ['holds an id that is no text', [{ ms: 10, is: { id: 7 as unknown as string, byKey: false } }]],
    ['holds an entry with no command', [{ ms: 10 } as unknown as At<TakeCommand>]],
    ['holds one entry more than a track may', Array.from({ length: TAKE_COMMANDS_MOST + 1 }, () => ({ ms: 0, is: sweep }))],
  ])('is written without the track, to the letter, where the track %s', (_, track) => {
    expect(writeTake(choosing(track), { made: MADE })).toEqual({ ok: true, text: written(STILL) })
  })

  it('keeps its selection where the track of commands is not as a track is', () => {
    const selecting: Take = { ...STILL, selection: [{ ms: 80, is: { nodeIds: ['crane'], edgeIds: [] } }] }
    expect(written(choosing([{ ms: 1001, is: sweep }], selecting))).toBe(written(selecting))
  })

  it('is written without the track where the track would bring it past 50 MB, with the selection that still has room, and read back so', () => {
    // 41 whole drawings of 123 shapes with a label of 10,000 letters: 52.0 million bytes, 0.4 million under the bound.
    const press: ArchDocument = withShapes(yard(), Array.from({ length: 120 }, (_, at) => idOf(7, at)))
    const nodes = Object.fromEntries(Object.entries(press.nodes).map(([id, node]) => [id, { ...node, label: 'w'.repeat(LIMITS.label) }]))
    const heavy: Take = {
      ...stillTake({ ...press, nodes }),
      states: Array.from({ length: 40 }, (_, at) => ({ ms: at, is: { ...press, nodes, name: `Quay ${at}` } })),
      selection: [{ ms: 80, is: { nodeIds: ['crane'], edgeIds: [] } }],
    }
    const bare = written(heavy)
    // 6,000 commands with ids of 80 letters: 0.5 million bytes more in a take that has room for them.
    const track: Track = Array.from({ length: TAKE_COMMANDS_MOST }, (_, at) => ({ ms: 0, is: { id: idOf(80, at), byKey: false } }))
    const adds = weighs(written(choosing(track))) - weighs(written(STILL))
    expect(weighs(bare)).toBeLessThan(TAKE_MOST_BYTES)
    expect(weighs(bare) + adds).toBeGreaterThan(TAKE_MOST_BYTES)
    const text = written(choosing(track, heavy))
    expect(text === bare).toBe(true)
    expect(['selection' in taken(text), 'commands' in taken(text)]).toEqual([true, false])
  })
})

describe('a take with commands through the doors of the kept recordings', () => {
  it('holds its track: its bytes, read back, are a take with the same commands', () => {
    const bytes = bytesOfTake({ take: choosing(), made: MADE })
    const read = takeOfBytes(bytes as Uint8Array<ArrayBuffer>)
    expect(read.ok && read.take.commands).toEqual(CHOSEN)
    expect(read.ok && commandAt(read.take, 500)?.is).toEqual({ id: 'crane.hoist', byKey: true })
  })
})
