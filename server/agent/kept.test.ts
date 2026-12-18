import * as fs from 'node:fs'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { marksRead, markWritten } from '../../src/model/formatMarks'
import { CHAT_ID, chatRead, chatText, createKeeper, factsOf, fileOf, headRead, KEPT_BYTES, KEPT_CHATS, KEPT_TURNS, saidAgain } from './kept'
import type { ChatFacts, KeptItem, LiveChat, SaidTurn } from './kept'

// Every read of a file goes through here, so that a test can see how much of a file was asked for.
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  return { ...real, readSync: vi.fn(real.readSync) }
})

/**
 * The keeper of chats (kept.ts): what a kept chat holds, its file and its name, the bounds, the list, the
 * deletes, and files that the keeper did not write. On a throwaway folder, with no server and no agent.
 */

let dir: string
let folder: string

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'arch3d-kept-'))
  folder = path.join(dir, '.chats')
})

afterEach(() => {
  if (existsSync(folder) && !lstatSync(folder).isSymbolicLink()) chmodSync(folder, 0o700)
  rmSync(dir, { recursive: true, force: true })
})

const DAY = Date.parse('2026-11-20T10:00:00.000Z')
/** A time on the day the chats of these tests were had: so many minutes into it. */
const at = (minutes: number): string => new Date(DAY + minutes * 60_000).toISOString()

/** A turn that is over, as the server says it: one thing done, then an answer. */
function said(turn: number, message: string, answer = `Answer ${turn}.`): SaidTurn {
  const items: KeptItem[] = [
    { type: 'activity', line: 'Read the diagram', kind: 'read' },
    { type: 'text', text: answer },
  ]
  return { turn, message, harness: 'fake', harnessName: 'Fake agent', ...saidAgain(items), items, done: true, ok: true, startedAt: at(turn), endedAt: at(turn + 0.5) }
}

/** The same turn, had so many minutes into the day. */
const later = (turn: SaidTurn, minutes: number): SaidTurn => ({ ...turn, startedAt: at(minutes), endedAt: at(minutes + 0.5) })

const live = (chatId: string, turns: SaidTurn[], more: Partial<LiveChat> = {}): LiveChat => ({ chatId, diagram: 'flow', diagramName: 'Flow', document: null, turns, ...more })
const nobodyWorks = (): boolean => false
const fileIn = (name: string): string => path.join(folder, name)
const linesIn = (chatId: string): string[] => readFileSync(fileIn(fileOf(chatId)), 'utf8').trimEnd().split('\n')
const chatFiles = (): string[] => readdirSync(folder).filter((name) => name !== '.gitignore').sort()
/** A file laid into the folder by another hand, with the folder made as the keeper would not make it. */
function planted(name: string, text: string): string {
  mkdirSync(folder, { recursive: true })
  writeFileSync(fileIn(name), text)
  return fileIn(name)
}
const head = (facts: Partial<ChatFacts> & { chatId: string }, more: Record<string, unknown> = {}): string =>
  JSON.stringify({ superglassChat: 1, diagram: 'flow', diagramName: 'Flow', first: 'Planted', startedAt: at(1), endedAt: at(2), turns: 1, harnessName: 'Fake agent', ...facts, ...more })

describe('what is kept, and where', () => {
  it('keeps a chat in one file: a head with what a list shows, then one line a turn without what its items hold already', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'Make the API red'), said(2, 'And the database?')]))
    expect(chatFiles()).toEqual(['chat-c1.jsonl'])
    const [first, ...turns] = linesIn('c1').map((line) => JSON.parse(line) as Record<string, unknown>)
    expect(first).toEqual({ superglassChat: 1, chatId: 'c1', diagram: 'flow', diagramName: 'Flow', first: 'Make the API red', startedAt: at(1), endedAt: at(2.5), turns: 2, harnessName: 'Fake agent' })
    expect(turns.map((turn) => turn.message)).toEqual(['Make the API red', 'And the database?'])
    for (const turn of turns) {
      expect(Object.keys(turn).sort()).toEqual(['done', 'endedAt', 'harness', 'harnessName', 'items', 'message', 'ok', 'startedAt', 'turn'])
    }
  })

  it('gives the same turns back, with what was said and done made again from the items', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const stopped: SaidTurn = { ...said(3, 'Stop there'), ok: false, stopped: true, error: 'Fake agent stopped with an error (exit code 2): no login', model: 'opus', modelName: 'Opus', effort: 'high', effortName: 'High' }
    const turns = [said(1, 'One\nwith a second line'), said(2, 'Two'), stopped]
    keeper.keep(live('c1', turns))
    const kept = keeper.read('c1')
    expect(kept?.turns).toEqual(turns)
    expect(kept?.turns[0].text).toBe('Answer 1.')
    expect(kept?.turns[0].activity).toEqual([{ line: 'Read the diagram', kind: 'read' }])
    expect(kept?.facts).toMatchObject({ chatId: 'c1', turns: 3, first: 'One\nwith a second line' })
  })

  it('keeps the cards of a message\'s pictures, each its kind and its size, and gives them back; a turn without has the keys it had', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const pictures: SaidTurn['pictures'] = [
      { type: 'image/png', bytes: 68 },
      { type: 'image/jpeg', bytes: 348211 },
    ]
    keeper.keep(live('c1', [{ ...said(1, 'Build this'), pictures }, said(2, 'And this')]))
    const [, first, second] = linesIn('c1').map((line) => JSON.parse(line) as Record<string, unknown>)
    expect(first.pictures).toEqual(pictures)
    expect(Object.keys(second).sort()).toEqual(['done', 'endedAt', 'harness', 'harnessName', 'items', 'message', 'ok', 'startedAt', 'turn'])
    expect(keeper.read('c1')?.turns.map((turn) => turn.pictures)).toEqual([pictures, undefined])
  })

  it('reads a planted card cut and cleaned: no kind that is none, no size that is no whole number or is over the bound, no fourth card, and no other field of a card', () => {
    const cards = [
      { type: 'image/png', bytes: 68, path: '/tmp/superglass-chats-Ab12Cd/c1/picture-1-1.png', name: 'plan.png' },
      { type: 'image/svg+xml', bytes: 10 },
      { type: 'image/gif', bytes: 1.5 },
      { type: 'image/gif', bytes: 3 * 1024 * 1024 },
      { type: 'image/webp', bytes: 7 },
      { type: 'image/jpeg', bytes: 8 },
      { type: 'image/jpeg', bytes: 9 },
    ]
    planted(fileOf('c1'), `${head({ chatId: 'c1' })}\n${JSON.stringify({ ...said(1, 'Planted'), text: undefined, activity: undefined, pictures: cards })}\n`)
    expect(createKeeper(dir, nobodyWorks).read('c1')?.turns[0].pictures).toEqual([
      { type: 'image/png', bytes: 68 },
      { type: 'image/webp', bytes: 7 },
      { type: 'image/jpeg', bytes: 8 },
    ])
  })

  it('keeps the names of the files a message is about and gives them back; a turn without has the keys it had', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const fileNames = ['notes.md', 'two  blanks "here".html']
    keeper.keep(live('c1', [{ ...said(1, 'Read these'), fileNames }, said(2, 'And this')]))
    const [, first, second] = linesIn('c1').map((line) => JSON.parse(line) as Record<string, unknown>)
    expect(first.fileNames).toEqual(fileNames)
    expect(Object.keys(second).sort()).toEqual(['done', 'endedAt', 'harness', 'harnessName', 'items', 'message', 'ok', 'startedAt', 'turn'])
    expect(keeper.read('c1')?.turns.map((turn) => turn.fileNames)).toEqual([fileNames, undefined])
  })

  it('reads planted names of files cut and cleaned: a path gives its last part, a thousand give eight, and what is no list of texts gives none', () => {
    const line = (fileNames: unknown) => JSON.stringify({ ...said(1, 'Planted'), text: undefined, activity: undefined, fileNames })
    const read = (fileNames: unknown) => {
      planted(fileOf('c1'), `${head({ chatId: 'c1' })}\n${line(fileNames)}\n`)
      return createKeeper(dir, nobodyWorks).read('c1')?.turns[0]
    }
    expect(read(['/Users/you/.ssh/id_ed25519', 'C:\\Users\\you\\keys.txt', 7, { path: '/a/b' }, 'plain.md'])?.fileNames).toEqual(['id_ed25519', 'keys.txt', 'plain.md'])
    expect(read(Array.from({ length: 1000 }, (_, at) => `/planted/place/${at}.md`))?.fileNames).toEqual(['0.md', '1.md', '2.md', '3.md', '4.md', '5.md', '6.md', '7.md'])
    for (const none of [7, '/a/path.md', { 0: '/a/path.md' }, [], [7, null]]) expect(Object.keys(read(none) ?? {})).not.toContain('fileNames')
  })

  it('gives a line that made a diagram back with the diagram’s id, and reads no id that is not words', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const made: KeptItem[] = [{ type: 'activity', line: 'Created the diagram "Review team"', kind: 'add', diagram: 'review-team' }]
    keeper.keep(live('c1', [{ ...said(1, 'Make one'), ...saidAgain(made), items: made }]))
    expect(keeper.read('c1')?.turns[0].items).toEqual(made)
    const lines = linesIn('c1')
    planted(fileOf('c2'), [lines[0].replace('"chatId":"c1"', '"chatId":"c2"'), lines[1].replace('"diagram":"review-team"', '"diagram":7')].join('\n'))
    expect(createKeeper(dir, nobodyWorks).read('c2')?.turns[0].items).toEqual([{ type: 'activity', line: 'Created the diagram "Review team"', kind: 'add' }])
  })

  it('reads a kind that is a name of every object as no kind it knows', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const made: KeptItem[] = [{ type: 'activity', line: 'Added a shape', kind: 'add' }]
    keeper.keep(live('c1', [{ ...said(1, 'Add one'), ...saidAgain(made), items: made }]))
    const lines = linesIn('c1')
    for (const name of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']) {
      planted(fileOf('c2'), [lines[0].replace('"chatId":"c1"', '"chatId":"c2"'), lines[1].replaceAll('"kind":"add"', `"kind":"${name}"`)].join('\n'))
      expect(createKeeper(dir, nobodyWorks).read('c2')?.turns[0].items).toEqual([{ type: 'activity', line: 'Added a shape', kind: 'other' }])
    }
  })

  it('writes only the turns that are over: one that is still working is not in the file', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const working: SaidTurn = { ...said(2, 'Still at it'), done: false, ok: undefined, endedAt: undefined }
    keeper.keep(live('c1', [said(1, 'Done'), working]))
    expect(linesIn('c1')).toHaveLength(2)
    expect(JSON.parse(linesIn('c1')[0])).toMatchObject({ turns: 1, endedAt: at(1.5) })
  })

  it('makes the folder and each file for this user alone, and the folder ignores itself for git, once', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'Hello')]))
    expect(readFileSync(fileIn('.gitignore'), 'utf8')).toBe('*\n')
    if (process.platform !== 'win32') {
      expect(statSync(folder).mode & 0o777).toBe(0o700)
      expect(statSync(fileIn('chat-c1.jsonl')).mode & 0o777).toBe(0o600)
      expect(statSync(fileIn('.gitignore')).mode & 0o777).toBe(0o600)
    }
    // A person who wants the chats in git removes that one file: it is not written again.
    rmSync(fileIn('.gitignore'))
    keeper.keep(live('c1', [said(1, 'Hello'), said(2, 'Again')]))
    createKeeper(dir, nobodyWorks).keep(live('c2', [said(1, 'Another')]))
    expect(readdirSync(folder).sort()).toEqual(['chat-c1.jsonl', 'chat-c2.jsonl'])
  })

  it('names a file from the id alone: two ids never give one name on a disk that ignores case, and no name leaves the folder', () => {
    expect(fileOf('c1')).toBe('chat-c1.jsonl')
    expect(fileOf('Abc').toLowerCase()).not.toBe(fileOf('abc').toLowerCase())
    expect(fileOf('ABC').toLowerCase()).not.toBe(fileOf('aBc').toLowerCase())
    const ids = ['a', 'A', 'a-A', 'aA', 'A_a', 'con', 'NUL', '0', 'x'.repeat(64), 'X'.repeat(64)]
    expect(ids.every((id) => CHAT_ID.test(id))).toBe(true)
    const names = ids.map((id) => fileOf(id).toLowerCase())
    expect(new Set(names).size).toBe(ids.length)
    for (const name of names) {
      expect(name).toMatch(/^chat-[a-z0-9_+-]+\.jsonl$/)
      expect(path.basename(name)).toBe(name)
      expect(name.length).toBeLessThan(200)
    }
    // Both chats are kept, each under its own name.
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('Abc', [said(1, 'Capital')]))
    keeper.keep(live('abc', [said(1, 'Small')]))
    expect(keeper.read('Abc')?.facts.first).toBe('Capital')
    expect(keeper.read('abc')?.facts.first).toBe('Small')
  })

  it('keeps the name the diagram had where the diagram is gone, and the first words where the first turn is no longer held', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'The first words'), said(2, 'Two')]))
    // The server holds the last turns of a long chat, and the diagram was deleted meanwhile.
    keeper.keep(live('c1', [said(2, 'Two'), said(3, 'Three')], { diagramName: null }))
    expect(keeper.read('c1')?.facts).toMatchObject({ first: 'The first words', startedAt: at(1), diagramName: 'Flow', turns: 3, endedAt: at(3.5) })
    // A chat that moved to another diagram does not keep the first one's name for it.
    keeper.keep(live('c1', [said(2, 'Two'), said(3, 'Three'), said(4, 'Four')], { diagram: 'other', diagramName: null }))
    expect(keeper.read('c1')?.facts).toMatchObject({ diagram: 'other', diagramName: 'other' })
  })

  it('keeps the drawing’s own id beside the workspace id, which another drawing may take later; a chat kept before has none and is listed as it was', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'About the first drawing')], { document: 'd_first' }))
    expect(JSON.parse(linesIn('c1')[0])).toMatchObject({ diagram: 'flow', document: 'd_first' })
    // The drawing is gone, or the server has not read it since it was started: the chat keeps the id it had.
    keeper.keep(live('c1', [said(1, 'About the first drawing'), said(2, 'More')]))
    expect(keeper.read('c1')?.facts.document).toBe('d_first')
    // Another drawing under the same workspace id: its chat names it, and the first one's chat still names its own.
    keeper.keep(live('c2', [said(1, 'About the second drawing')], { document: 'd_second' }))
    planted(fileOf('before'), `${head({ chatId: 'before' })}\n`)
    planted(fileOf('odd'), `${head({ chatId: 'odd' }, { document: 7 })}\n`)
    const documents = new Map(keeper.list([]).chats.map((chat) => [chat.chatId, 'document' in chat ? chat.document : 'none']))
    expect(Object.fromEntries(documents)).toEqual({ c1: 'd_first', c2: 'd_second', before: 'none', odd: 'none' })
    // A chat that moved to another diagram does not keep the first one's id for it.
    keeper.keep(live('c1', [said(1, 'About the first drawing'), said(2, 'More'), said(3, 'Elsewhere')], { diagram: 'other' }))
    expect(keeper.read('c1')?.facts).not.toHaveProperty('document')
  })

  it('cuts the first words between two characters, never in the middle of one', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    // The 200th and the 201st unit of this message are the two halves of one character.
    keeper.keep(live('c1', [said(1, `${'x'.repeat(199)}😀 and more`)]))
    const first = keeper.read('c1')?.facts.first
    expect(first).toBe('x'.repeat(199))
    expect(JSON.parse(linesIn('c1')[0]).first).toBe(first)
  })

  it('gives back what an agent said in parts as it was said: a part that ends in the first half of a pair is not cut', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const items: KeptItem[] = [
      { type: 'text', text: 'Done \uD83D' },
      { type: 'text', text: '\uDE00 and more' },
    ]
    keeper.keep(live('c1', [{ ...said(1, 'Asked'), ...saidAgain(items), items }]))
    expect(keeper.read('c1')?.turns[0]).toMatchObject({ text: 'Done 😀 and more', items })
  })
})

describe('the bounds', () => {
  it(`keeps ${KEPT_TURNS} turns of a chat: the head still says the first words of turn 1, and how many turns there were`, () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const turns = Array.from({ length: KEPT_TURNS + 1 }, (_, index) => said(index + 1, `Question ${index + 1}`))
    keeper.keep(live('long', turns.slice(0, KEPT_TURNS)))
    // The server has let turn 1 go by now: it holds the last 200.
    keeper.keep(live('long', turns.slice(1)))
    expect(linesIn('long')).toHaveLength(1 + KEPT_TURNS)
    const kept = keeper.read('long')
    expect(kept?.facts).toMatchObject({ first: 'Question 1', turns: KEPT_TURNS + 1, startedAt: at(1) })
    expect(kept?.turns).toHaveLength(KEPT_TURNS)
    expect(kept?.turns[0]).toMatchObject({ turn: 2, message: 'Question 2' })
    expect(kept?.turns.at(-1)).toMatchObject({ turn: KEPT_TURNS + 1, message: `Question ${KEPT_TURNS + 1}` })
    // More turns than that in one go: the last ones are the ones written.
    expect(chatText(factsOf(live('long', turns), turns, null), turns).trimEnd().split('\n')).toHaveLength(1 + KEPT_TURNS)
  })

  it(`keeps ${KEPT_CHATS} chats: one more removes the one touched longest ago, never one an agent is working in`, () => {
    const working = new Set(['chat-0'])
    const keeper = createKeeper(dir, (chatId) => working.has(chatId))
    for (let index = 0; index < KEPT_CHATS; index += 1) keeper.keep(live(`chat-${index}`, [later(said(1, `Chat ${index}`), index + 1)]))
    expect(chatFiles()).toHaveLength(KEPT_CHATS)
    keeper.keep(live('one-more', [later(said(1, 'The 201st'), 900)]))
    expect(chatFiles()).toHaveLength(KEPT_CHATS)
    // The oldest is the one an agent works in: it stays, and the next oldest made room.
    expect(existsSync(fileIn(fileOf('chat-0')))).toBe(true)
    expect(existsSync(fileIn(fileOf('chat-1')))).toBe(false)
    expect(existsSync(fileIn(fileOf('one-more')))).toBe(true)
    // A chat that is kept already takes nobody's place when it is written again.
    keeper.keep(live('chat-5', [later(said(1, 'Chat 5'), 6), later(said(2, 'Once more'), 950)]))
    expect(chatFiles()).toHaveLength(KEPT_CHATS)
    expect(existsSync(fileIn(fileOf('chat-2')))).toBe(true)
  })

  it('keeps a megabyte of a chat: the oldest turns leave the file first, and the head still counts them', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const turns = [1, 2, 3, 4, 5].map((turn) => said(turn, `Question ${turn}`, `${turn}`.repeat(300_000)))
    keeper.keep(live('big', turns))
    expect(statSync(fileIn(fileOf('big'))).size).toBeLessThanOrEqual(KEPT_BYTES)
    const kept = keeper.read('big')
    expect(kept?.turns.map((turn) => turn.turn)).toEqual([3, 4, 5])
    expect(kept?.turns.map((turn) => turn.text)).toEqual(turns.slice(2).map((turn) => turn.text))
    expect(kept?.facts).toMatchObject({ turns: 5, first: 'Question 1' })
  })

  it('cuts one turn that is too long alone: it keeps the beginning of what was said and says that the rest went', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const long = 'A long answer with “quotes”, a\nnew line and an emoji 🙂. '.repeat(60_000)
    keeper.keep(live('huge', [said(1, 'Tell me everything', long)]))
    expect(statSync(fileIn(fileOf('huge'))).size).toBeLessThanOrEqual(KEPT_BYTES)
    const [turn] = keeper.read('huge')?.turns ?? []
    expect(turn.text.endsWith('(The rest was too long to keep.)')).toBe(true)
    expect(long.startsWith(turn.text.slice(0, -'\n\n(The rest was too long to keep.)'.length))).toBe(true)
    // Nearly a megabyte of it is kept, and what it did before it spoke.
    expect(Buffer.byteLength(turn.text)).toBeGreaterThan(KEPT_BYTES * 0.9)
    expect(turn.activity).toEqual([{ line: 'Read the diagram', kind: 'read' }])
    expect(turn.message).toBe('Tell me everything')

    // A message that is too long alone is cut the same way.
    const quotes = '"'.repeat(700_000)
    keeper.keep(live('quoted', [said(1, quotes, 'Short.')]))
    expect(statSync(fileIn(fileOf('quoted'))).size).toBeLessThanOrEqual(KEPT_BYTES)
    const [asked] = keeper.read('quoted')?.turns ?? []
    expect(asked.message.length).toBeGreaterThan(400_000)
    expect(quotes.startsWith(asked.message)).toBe(true)
    expect(asked.text).toBe('\n\n(The rest was too long to keep.)')
  })
})

describe('the list', () => {
  it('puts the chat touched last first, and one an agent is working in before the rest', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('old', [said(1, 'Old')]))
    keeper.keep(live('new', [later(said(1, 'New'), 50)]))
    keeper.keep(live('middle', [later(said(1, 'Middle'), 20)]))
    const working: SaidTurn = { ...said(2, 'Still at it'), done: false, ok: undefined, endedAt: undefined }
    const list = keeper.list([live('old', [said(1, 'Old'), working]), live('fresh', [{ ...working, turn: 1, message: 'A first question' }])])
    expect(list.chats.map((chat) => [chat.chatId, chat.running, chat.turns])).toEqual([
      ['fresh', true, 1],
      ['old', true, 2],
      ['new', false, 1],
      ['middle', false, 1],
    ])
    // A chat whose first turn is still working has not ended once.
    expect(list.chats[0]).toEqual({ chatId: 'fresh', diagram: 'flow', diagramName: 'Flow', first: 'A first question', startedAt: at(2), endedAt: null, turns: 1, harnessName: 'Fake agent', running: true })
    expect(list.chats[1].endedAt).toBe(at(1.5))
    expect(list).toMatchObject({ most: KEPT_CHATS, folder })
    expect(path.isAbsolute(list.folder)).toBe(true)
    expect('problem' in list).toBe(false)
  })

  it('is empty, with the folder it would keep chats in, before anything was kept; and makes no folder by being asked', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    expect(keeper.list([])).toEqual({ chats: [], most: KEPT_CHATS, folder })
    expect(keeper.read('c1')).toBeNull()
    expect(keeper.remove('c1')).toEqual({ gone: false })
    expect(keeper.removeAll()).toEqual([])
    expect(existsSync(folder)).toBe(false)
  })

  it(`reads no file whole: of ${KEPT_CHATS} chats only the beginning of each`, () => {
    const keeper = createKeeper(dir, nobodyWorks)
    for (let index = 0; index < KEPT_CHATS; index += 1) keeper.keep(live(`chat-${index}`, [later(said(1, `Chat ${index}`, 'x'.repeat(60_000)), index + 1)]))
    const reads = vi.mocked(fs.readSync)
    reads.mockClear()
    expect(keeper.list([]).chats).toHaveLength(KEPT_CHATS)
    expect(reads.mock.calls).toHaveLength(KEPT_CHATS)
    const asked = reads.mock.calls.map((call) => (call[1] as Buffer).length)
    expect(Math.max(...asked)).toBeLessThanOrEqual(8192)
    expect(statSync(fileIn(fileOf('chat-0'))).size).toBeGreaterThan(60_000)
  })
})

describe('deleting', () => {
  it('removes one chat with what was half written of it, and leaves every other file', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'One')]))
    keeper.keep(live('c2', [said(1, 'Two')]))
    keeper.list([])
    planted('.chat-c1.jsonl.0123456789ab.tmp', 'half of c1')
    planted('.chat-c2.jsonl.0123456789ab.tmp', 'half of c2')
    expect(keeper.remove('c1')).toEqual({ gone: true })
    expect(readdirSync(folder).sort()).toEqual(['.chat-c2.jsonl.0123456789ab.tmp', '.gitignore', 'chat-c2.jsonl'])
    expect(keeper.read('c1')).toBeNull()
    expect(keeper.remove('c1')).toEqual({ gone: false })
  })

  it('removes all: every chat and everything half written; the .gitignore and a file of another name stay', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'One')]))
    keeper.keep(live('C2', [said(1, 'Two')]))
    keeper.list([])
    planted('.chat-c9.jsonl.0123456789ab.tmp', 'half of a chat a killed server was writing')
    planted('notes.jsonl', 'hello\n')
    planted('chat-notes.txt', 'mine\n')
    expect(keeper.removeAll().sort()).toEqual(['C2', 'c1'])
    expect(readdirSync(folder).sort()).toEqual(['.gitignore', 'chat-notes.txt', 'notes.jsonl'])
    expect(keeper.list([]).chats).toEqual([])
  })

  it('drops what a killed server left half written, the first time the folder is read', () => {
    planted('.chat-c1.jsonl.0123456789ab.tmp', 'half of c1')
    planted('.chat-c1.jsonl.tmp', 'not the keeper’s pattern')
    createKeeper(dir, nobodyWorks).list([])
    expect(readdirSync(folder).sort()).toEqual(['.chat-c1.jsonl.tmp'])
  })
})

describe('a kept file is never trusted', () => {
  const NOW = Date.parse('2026-11-25T12:00:00.000Z')
  const FILE_TIME = Date.parse('2026-11-24T09:00:00.000Z')

  it('passes over a file that is no chat under its own name: never listed, read, removed or replaced', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'The real one')]))
    const real = readFileSync(fileIn('chat-c1.jsonl'), 'utf8')
    const others: Record<string, string> = {
      'notes.jsonl': 'hello\n',
      'chat-nohead.jsonl': `${JSON.stringify(said(1, 'A turn and no head'))}\n`,
      'chat-v2.jsonl': `${head({ chatId: 'v2' }, { superglassChat: 2 })}\n`,
      // A head that names another chat's id: it would make a second row of c1, and a delete on it would take the real file.
      'chat-planted.jsonl': `${head({ chatId: 'c1' })}\n${JSON.stringify(said(1, 'Not yours'))}\n`,
      'chat-badid.jsonl': `${head({ chatId: '../badid' })}\n`,
      'chat-nodiagram.jsonl': `${head({ chatId: 'nodiagram', diagram: '' })}\n`,
      'chat-endless.jsonl': head({ chatId: 'endless', first: 'x'.repeat(20_000) }),
    }
    for (const [name, text] of Object.entries(others)) planted(name, text)

    expect(keeper.list([]).chats.map((chat) => chat.chatId)).toEqual(['c1'])
    for (const id of ['nohead', 'v2', 'planted', 'badid', 'nodiagram', 'endless', 'notes']) expect(keeper.read(id), id).toBeNull()
    // A delete of the planted row's id removes the real chat's file and not the planted one; "all" leaves them too.
    expect(keeper.remove('planted')).toEqual({ gone: false })
    expect(keeper.remove('v2')).toEqual({ gone: false })
    expect(keeper.removeAll()).toEqual(['c1'])
    for (const [name, text] of Object.entries(others)) expect(readFileSync(fileIn(name), 'utf8'), name).toBe(text)
    expect(real).toContain('The real one')

    // A chat whose name such a file has taken is not kept, the file stays as it is, and the list says why.
    keeper.keep(live('v2', [said(1, 'Mine')]))
    expect(readFileSync(fileIn('chat-v2.jsonl'), 'utf8')).toBe(others['chat-v2.jsonl'])
    expect(keeper.list([]).problem).toBe('A file in “.chats” that Superglass did not write stands where a chat would be kept: chat-v2.jsonl.')
    // Another chat's write that goes well does not take the sentence away: this chat is still not kept.
    keeper.keep(live('c3', [said(1, 'Fine')]))
    expect(keeper.list([])).toMatchObject({ unwritten: 1, problem: 'A file in “.chats” that Superglass did not write stands where a chat would be kept: chat-v2.jsonl.' })
  })

  it('reads a head cut and cleaned: no time ahead of now, no control character, no field it does not know', () => {
    const line = head(
      { chatId: 'c1', first: `\u001b[31m${'f'.repeat(500)}`, diagramName: `Na\u0007me${'n'.repeat(500)}`, harnessName: 'Agent\u0000', startedAt: 'yesterday', endedAt: '2027-11-25T12:00:00.000Z', turns: -4 },
      { session: '--version', harness: 'claude', workdir: '/etc' },
    )
    const facts = headRead(`${line}\n`, 'chat-c1.jsonl', FILE_TIME, NOW)
    expect(facts).toEqual({
      chatId: 'c1',
      diagram: 'flow',
      diagramName: `Name${'n'.repeat(196)}`,
      first: `[31m${'f'.repeat(196)}`,
      // A time that is none, and one in next year, give way to the file's own time.
      startedAt: '2026-11-24T09:00:00.000Z',
      endedAt: '2026-11-24T09:00:00.000Z',
      turns: 1,
      harnessName: 'Agent',
    })
    expect(headRead(`${line}\n`, 'chat-other.jsonl', FILE_TIME, NOW)).toBeNull()
    // A head is a whole line: one that does not end, or ends later than a head may, is none.
    expect(headRead(line, 'chat-c1.jsonl', FILE_TIME, NOW)).toBeNull()
    expect(headRead(`${head({ chatId: 'c1' }, { more: 'x'.repeat(9000) })}\n`, 'chat-c1.jsonl', FILE_TIME, NOW)).toBeNull()
    for (const nonsense of ['', 'hello', '[]', '7', 'null', '{"superglassChat":"1"}']) expect(headRead(`${nonsense}\n`, 'chat-c1.jsonl', FILE_TIME, NOW), nonsense).toBeNull()
  })

  it('reads a head whose mark stands under either word as the same chat, and none that holds both', () => {
    const { [markWritten('chat')]: version, ...facts } = JSON.parse(head({ chatId: 'c1' })) as Record<string, unknown>
    const read = (line: Record<string, unknown>) => headRead(`${JSON.stringify(line)}\n`, 'chat-c1.jsonl', FILE_TIME, NOW)
    const asWritten = read({ [markWritten('chat')]: version, ...facts })
    expect(asWritten).toMatchObject({ chatId: 'c1', diagram: 'flow', first: 'Planted' })
    for (const key of marksRead('chat')) {
      expect(read({ [key]: version, ...facts })).toEqual(asWritten)
      // To the letter: the key in other capitals, and another version under the key, are no head.
      expect(read({ [key.toUpperCase()]: version, ...facts })).toBeNull()
      expect(read({ [key]: 2, ...facts })).toBeNull()
    }
    expect(read({ ...Object.fromEntries(marksRead('chat').map((key) => [key, version])), ...facts })).toBeNull()

    // The keeper writes the mark that is written, and lists and reads a chat whose file says either.
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'The keeper’s own')]))
    expect(linesIn('c1')[0].startsWith(`{"${markWritten('chat')}":1,`)).toBe(true)
    const ids = marksRead('chat').map((_, index) => `k${index}`)
    for (const [index, key] of marksRead('chat').entries()) planted(fileOf(ids[index]), `${JSON.stringify({ [key]: version, ...facts, chatId: ids[index] })}\n${JSON.stringify(said(1, 'Kept'))}\n`)
    expect(keeper.list([]).chats.map((chat) => chat.chatId).sort()).toEqual(['c1', ...ids])
    for (const id of ids) expect(keeper.read(id), id).not.toBeNull()
  })

  it('gives a chat whose file is ahead of now too a time that stays where it is: now would read "just now" for ever and stand first', () => {
    const line = `${head({ chatId: 'c1', startedAt: '2027-11-25T12:00:00.000Z', endedAt: '2027-11-25T12:00:00.000Z' })}\n`
    const hour = 3_600_000
    const read = [NOW, NOW + hour].map((now) => headRead(line, 'chat-c1.jsonl', NOW + 24 * hour, now)?.endedAt)
    expect(read).toEqual(['1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z'])
    // A turn's own times follow the same rule.
    const turn = chatRead(`${line}${JSON.stringify(later(said(1, 'Asked'), 600_000))}\n`, 'chat-c1.jsonl', NOW + 24 * hour, NOW)?.turns[0]
    expect([turn?.startedAt, turn?.endedAt]).toEqual(['1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z'])
  })

  it('takes a file whose time of writing was set ahead for as old as its arrival on this disk, an hour later as at once', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const nextYear = new Date(Date.now() + 400 * 86_400_000)
    const file = planted('chat-c1.jsonl', `${head({ chatId: 'c1', startedAt: nextYear.toISOString(), endedAt: nextYear.toISOString() })}\n${JSON.stringify(said(1, 'Asked'))}\n`)
    utimesSync(file, nextYear, nextYear)
    const arrived = new Date(statSync(file).ctimeMs).toISOString()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3_600_000 })
    try {
      expect(keeper.list([]).chats.map((chat) => [chat.startedAt, chat.endedAt])).toEqual([[arrived, arrived]])
    } finally {
      vi.useRealTimers()
    }
  })

  it('believes a head’s count of turns only as far as a chat can have had them: past that the lines read count, so every later turn has a number of its own', () => {
    for (const turns of [Number.MAX_SAFE_INTEGER, 1e12, 2.5, '7']) {
      const kept = chatRead([head({ chatId: 'c1' }, { turns }), JSON.stringify(said(1, 'a')), JSON.stringify(said(2, 'b'))].join('\n'), 'chat-c1.jsonl', FILE_TIME, NOW)
      expect([kept?.facts.turns, kept?.turns.map((turn) => turn.turn)], String(turns)).toEqual([2, [1, 2]])
    }
    expect(headRead(`${head({ chatId: 'c1', turns: 5000 })}\n`, 'chat-c1.jsonl', FILE_TIME, NOW)?.turns).toBe(5000)
  })

  it('reads the turns cut and cleaned: a session is not read, a line that is no turn is left out, and the count goes on from the head', () => {
    const hostile = { ...said(1, 'Asked\u001b[2J'), session: '--version', workdir: '/etc', lastDoc: { nodes: {} }, kind: 'x', items: [{ type: 'text', text: 'Said\u0000.' }, { type: 'activity', line: 'Did it', kind: 'launch' }, { type: 'tool', input: 'rm' }, 7] }
    const text = [head({ chatId: 'c1', turns: 7 }, { session: '--version' }), JSON.stringify(hostile), 'not json', '[1,2]', '{"no":"message"}', JSON.stringify({ message: 'Bare' }), ''].join('\n')
    const kept = chatRead(text, 'chat-c1.jsonl', FILE_TIME, NOW)
    expect(JSON.stringify(kept)).not.toContain('session')
    expect(JSON.stringify(kept)).not.toContain('--version')
    expect(kept?.turns).toEqual([
      {
        turn: 6,
        message: 'Asked[2J',
        harness: 'fake',
        harnessName: 'Fake agent',
        text: 'Said.',
        activity: [{ line: 'Did it', kind: 'other' }],
        items: [{ type: 'text', text: 'Said.' }, { type: 'activity', line: 'Did it', kind: 'other' }],
        done: true,
        ok: true,
        startedAt: at(1),
        endedAt: at(1.5),
      },
      { turn: 7, message: 'Bare', harness: '', harnessName: '', text: '', activity: [], items: [], done: true, ok: false, startedAt: '2026-11-24T09:00:00.000Z', endedAt: '2026-11-24T09:00:00.000Z' },
    ])
    // More lines than the head counts: the count is never under the lines read.
    const more = chatRead([head({ chatId: 'c1', turns: 1 }), JSON.stringify(said(1, 'a')), JSON.stringify(said(2, 'b')), JSON.stringify(said(3, 'c'))].join('\n'), 'chat-c1.jsonl', FILE_TIME, NOW)
    expect([more?.facts.turns, more?.turns.map((turn) => turn.turn)]).toEqual([3, [1, 2, 3]])
  })

  it('never loads a file whole: a line of 5 MB is cut off with what follows it, and of 10 000 lines the last ones are read', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    const huge = { ...said(2, 'Huge'), items: [{ type: 'text', text: 'y'.repeat(5 * 1024 * 1024) }] }
    planted('chat-big.jsonl', `${[head({ chatId: 'big', turns: 3 }), JSON.stringify(said(1, 'Small')), JSON.stringify(huge), JSON.stringify(said(3, 'After'))].join('\n')}\n`)
    const reads = vi.mocked(fs.readSync)
    reads.mockClear()
    const kept = keeper.read('big')
    expect(Math.max(...reads.mock.calls.map((call) => (call[1] as Buffer).length))).toBeLessThanOrEqual(KEPT_BYTES)
    // What was read ends inside the long line: that line is no turn, and the one before it is the chat's last.
    expect(kept?.turns.map((turn) => turn.message)).toEqual(['Small'])
    expect(kept?.facts.turns).toBe(3)
    expect(keeper.list([]).chats.map((chat) => chat.chatId)).toEqual(['big'])

    const many = Array.from({ length: 10_000 }, (_, index) => JSON.stringify({ message: `m${index}` }))
    planted('chat-many.jsonl', `${[head({ chatId: 'many', turns: 10_000 }), ...many].join('\n')}\n`)
    const lines = keeper.read('many')?.turns ?? []
    expect(lines).toHaveLength(KEPT_TURNS)
    expect([lines[0].turn, lines[0].message, lines.at(-1)?.turn, lines.at(-1)?.message]).toEqual([9801, 'm9800', 10_000, 'm9999'])
  })

  it('reads and writes nothing through a link: not a folder that is one, not a file that is one', () => {
    if (process.platform === 'win32') return
    const elsewhere = mkdtempSync(path.join(tmpdir(), 'arch3d-kept-elsewhere-'))
    try {
      const keeper = createKeeper(dir, nobodyWorks)
      keeper.keep(live('real', [said(1, 'Real')]))
      writeFileSync(path.join(elsewhere, 'chat-linked.jsonl'), `${head({ chatId: 'linked' })}\n${JSON.stringify(said(1, 'From outside'))}\n`)
      symlinkSync(path.join(elsewhere, 'chat-linked.jsonl'), fileIn('chat-linked.jsonl'))
      expect(keeper.read('linked')).toBeNull()
      expect(keeper.list([]).chats.map((chat) => chat.chatId)).toEqual(['real'])
      // A chat of that id is not kept through the link, and what the link points at is as it was.
      keeper.keep(live('linked', [said(1, 'Mine')]))
      expect(readFileSync(path.join(elsewhere, 'chat-linked.jsonl'), 'utf8')).toContain('From outside')
      expect(keeper.list([]).problem).toContain('chat-linked.jsonl')
      expect(keeper.removeAll()).toEqual(['real'])
      expect(existsSync(path.join(elsewhere, 'chat-linked.jsonl'))).toBe(true)

      // The folder itself as a link to another place: nothing is listed from there and nothing is written there.
      rmSync(folder, { recursive: true })
      symlinkSync(elsewhere, folder)
      expect(keeper.list([]).chats).toEqual([])
      expect(keeper.read('linked')).toBeNull()
      keeper.keep(live('c1', [said(1, 'One')]))
      expect(readdirSync(elsewhere)).toEqual(['chat-linked.jsonl'])
      expect(keeper.list([]).problem).toBe('The folder “.chats” of the workspace could not be written: a file or a link stands in its place.')
    } finally {
      rmSync(elsewhere, { recursive: true, force: true })
    }
  })
})

describe('a folder that cannot be written', () => {
  it('costs the keeping, not the chat: nothing throws, the list has the chat from the server with the reason, and the next write that goes well takes the reason away', () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'Kept')]))
    chmodSync(folder, 0o500)
    const turns = [said(1, 'Kept'), said(2, 'Not kept')]
    expect(() => keeper.keep(live('c1', turns))).not.toThrow()
    expect(() => keeper.keep(live('c2', [said(1, 'Not kept either')]))).not.toThrow()
    const list = keeper.list([live('c1', turns), live('c2', [said(1, 'Not kept either')])])
    expect(list.problem).toBe('The folder “.chats” of the workspace could not be written: permission denied.')
    expect(list.chats.map((chat) => [chat.chatId, chat.turns])).toEqual([['c1', 2], ['c2', 1]])
    // The file is as the last good write left it, and nothing half written lies beside it.
    expect(linesIn('c1')).toHaveLength(2)
    expect(chatFiles()).toEqual(['chat-c1.jsonl'])

    chmodSync(folder, 0o700)
    keeper.keep(live('c1', turns))
    expect('problem' in keeper.list([])).toBe(false)
    expect(linesIn('c1')).toHaveLength(3)
  })

  it('writes a chat that could not be written when another chat’s write goes well, and says that chats are not kept until none is unwritten', () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'Kept')]))
    chmodSync(folder, 0o500)
    keeper.keep(live('c1', [said(1, 'Kept'), said(2, 'Asked meanwhile')]))
    const reason = 'The folder “.chats” of the workspace could not be written: permission denied.'
    expect(keeper.list([])).toMatchObject({ unwritten: 1, problem: reason })
    // Writable again and nothing written yet: the chat is still unwritten, and the list still says so.
    chmodSync(folder, 0o700)
    expect(keeper.list([])).toMatchObject({ unwritten: 1, problem: reason })
    keeper.keep(live('c2', [said(1, 'Another chat')]))
    expect(linesIn('c1')).toHaveLength(3)
    expect(keeper.list([])).toEqual({ chats: expect.any(Array), most: KEPT_CHATS, folder })
  })

  it('keeps the reason for as long as one chat is unwritten, however many writes go well', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    planted(fileOf('c1'), 'not a chat')
    keeper.keep(live('c1', [said(1, 'Cannot be kept here')]))
    keeper.keep(live('c2', [said(1, 'Kept')]))
    expect(keeper.list([])).toMatchObject({ unwritten: 1, problem: 'A file in “.chats” that Superglass did not write stands where a chat would be kept: chat-c1.jsonl.' })
    // The file in its place is gone: the next write that goes well writes the chat, and the reason goes with it.
    rmSync(fileIn(fileOf('c1')))
    keeper.keep(live('c2', [said(1, 'Kept'), said(2, 'Kept too')]))
    expect(linesIn('c1')).toHaveLength(2)
    expect(keeper.list([])).toEqual({ chats: expect.any(Array), most: KEPT_CHATS, folder })
  })

  it('writes what is unwritten when it is asked to, as the server asks where it closes', () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'Kept')]))
    chmodSync(folder, 0o500)
    keeper.keep(live('c2', [said(1, 'Asked meanwhile')]))
    chmodSync(folder, 0o700)
    keeper.keepUnwritten()
    expect(linesIn('c2')).toHaveLength(2)
    expect(keeper.list([])).toEqual({ chats: expect.any(Array), most: KEPT_CHATS, folder })
  })

  it('never writes a chat that was deleted while it was unwritten: not one, and not all', () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'Kept')]))
    chmodSync(folder, 0o500)
    keeper.keep(live('c2', [said(1, 'Asked meanwhile')]))
    keeper.keep(live('c3', [said(1, 'Asked meanwhile too')]))
    chmodSync(folder, 0o700)
    expect(keeper.remove('c2')).toEqual({ gone: false })
    keeper.keepUnwritten()
    expect(chatFiles()).toEqual(['chat-c1.jsonl', 'chat-c3.jsonl'])

    chmodSync(folder, 0o500)
    keeper.keep(live('c4', [said(1, 'Asked meanwhile')]))
    chmodSync(folder, 0o700)
    expect(keeper.removeAll().sort()).toEqual(['c1', 'c3'])
    keeper.keepUnwritten()
    expect(chatFiles()).toEqual([])
  })

  it(`remembers ${KEPT_CHATS} unwritten chats at the most: the one that failed first gives way, as the oldest file would`, () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const keeper = createKeeper(dir, nobodyWorks)
    mkdirSync(folder, { mode: 0o500 })
    for (let at = 0; at <= KEPT_CHATS; at += 1) keeper.keep(live(`u${at}`, [said(1, `Asked meanwhile ${at}`)]))
    expect(keeper.list([]).unwritten).toBe(KEPT_CHATS)
    chmodSync(folder, 0o700)
    keeper.keepUnwritten()
    expect(chatFiles()).toHaveLength(KEPT_CHATS)
    expect(keeper.read('u0')).toBeNull()
    expect(keeper.read('u1')?.turns).toHaveLength(1)
  })

  it('says the reason of a file that could not be removed in the same plain words, with no code and no path', () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'Kept')]))
    chmodSync(folder, 0o500)
    expect(keeper.remove('c1')).toEqual({ gone: false, problem: 'The folder “.chats” of the workspace could not be written: permission denied.' })
    expect(keeper.list([]).problem).toBe('The folder “.chats” of the workspace could not be written: permission denied.')
    expect(keeper.removeAll()).toEqual([])
    expect(keeper.list([]).problem).toBe('The folder “.chats” of the workspace could not be written: permission denied.')
    expect(chatFiles()).toEqual(['chat-c1.jsonl'])
  })

  it('answers a list and a read without throwing where the folder cannot be looked into', () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('c1', [said(1, 'Kept')]))
    chmodSync(folder, 0o400)
    expect(keeper.list([]).chats).toEqual([])
    expect(keeper.read('c1')).toBeNull()
    expect(keeper.remove('c1')).toEqual({ gone: false })
    expect(keeper.removeAll()).toEqual([])
    // What the server holds of a chat is listed all the same.
    expect(keeper.list([live('c1', [said(1, 'Kept')])]).chats.map((chat) => chat.chatId)).toEqual(['c1'])
    chmodSync(folder, 0o700)
    expect(keeper.read('c1')?.turns).toHaveLength(1)
  })

  it('says so where the workspace has a file in the folder’s place', () => {
    writeFileSync(folder, 'not a folder')
    const keeper = createKeeper(dir, nobodyWorks)
    expect(() => keeper.keep(live('c1', [said(1, 'One')]))).not.toThrow()
    expect(keeper.list([]).problem).toBe('The folder “.chats” of the workspace could not be written: a file or a link stands in its place.')
    expect(readFileSync(folder, 'utf8')).toBe('not a folder')
  })

  it('orders by the times in the heads, not by the files’ own', () => {
    const keeper = createKeeper(dir, nobodyWorks)
    keeper.keep(live('first', [later(said(1, 'First'), 10)]))
    keeper.keep(live('second', [later(said(1, 'Second'), 5)]))
    utimesSync(fileIn(fileOf('first')), new Date(DAY - 1e9), new Date(DAY - 1e9))
    expect(keeper.list([]).chats.map((chat) => chat.chatId)).toEqual(['first', 'second'])
  })
})
