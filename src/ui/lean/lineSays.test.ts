import { describe, expect, it } from 'vitest'
import { deletedSays } from '../../factory/words/deleted'
import { leftEmptySentence } from '../../model/layersLeft'
import { MIN_READING_MS, OFFER_READING_MS } from '../chrome/toastTiming'
import { anotherDrawing, crossedToLine, handedOver, heard, historyMoved, laterIsOver, laterStandsFor, listed, namesUndo, notRead, NOTHING_SAID, ROWS_KEPT, stopsForGood, takenBack, turnEnded, wasRead, withoutWayBack } from './lineSays'
import type { Deeds, Heard, Said } from './lineSays'

/*
 * The model of what the simple UI's (UI-v2's) place line says at its right and of what "Said earlier" keeps.
 * Pure: every moment, every turn and persistence's answer are handed in, and no clock runs.
 */

const HIDDEN = 'The interface is hidden. Press ⌘\\ to bring it back.'
const KEYS = 'Presenting. Right click or → for the next step, left click or ← to go back, Esc to leave.'
const NO_ROOM = 'This browser has no room left to keep '
const KEY = '⌘Z'

/** A line of sayings told to the model one after the other, with what the hearer was asked to do. */
class Line {
  said: Said = NOTHING_SAID
  deeds: Deeds = { forget: [], left: [], say: [] }
  private id = 0
  private turn = 0
  private at = 1000
  private past: unknown = ['a step']

  private take([said, deeds]: [Said, Deeds]): void {
    this.said = said
    this.deeds = { forget: [...this.deeds.forget, ...deeds.forget], left: [...this.deeds.left, ...deeds.left], say: [...this.deeds.say, ...deeds.say] }
  }

  /** A saying, in the turn that runs; `more` turns what the hearer says of it. */
  hear(asSaid: string, tone: Heard['tone'] = 'info', more: Partial<Heard> = {}): number {
    this.id += 1
    this.at += 10
    this.take(heard(this.said, { id: this.id, asSaid, shown: asSaid, tone, at: this.at, speaks: true, turn: this.turn, stepped: false, past: this.past, undoKey: KEY, saysAnew: (message, up) => message !== up && message.startsWith(NO_ROOM) && up.startsWith(NO_ROOM), logged: true, ...more }))
    return this.id
  }

  /** The turn ends, and the next begins. */
  next(): this {
    this.said = turnEnded(this.said)
    this.turn += 1
    return this
  }

  /** A saying in a turn of its own. */
  say(asSaid: string, tone: Heard['tone'] = 'info', more: Partial<Heard> = {}): number {
    const id = this.hear(asSaid, tone, more)
    this.next()
    return id
  }

  /** A step of the history, by an edit: its steps are another array from here on. */
  edit(): unknown {
    this.past = [...(this.past as unknown[]), 'a step']
    this.take(historyMoved(this.said, this.past, null))
    return this.past
  }

  step(step: 'undo' | 'redo'): void {
    this.past = ['a step']
    this.take(historyMoved(this.said, this.past, step))
  }

  back(back: { id?: number; words?: string }): void {
    this.take(takenBack(this.said, back))
  }

  drawing(): void {
    this.take(anotherDrawing(this.said, this.turn))
  }

  crossing(now: number): void {
    this.take(crossedToLine(this.said, now))
  }

  handed(popups: Parameters<typeof handedOver>[1]): void {
    this.take(handedOver(this.said, popups))
  }

  stops(failed: boolean, now: number): void {
    this.take(stopsForGood(this.said, failed, now))
  }

  read(id?: number): void {
    this.take(wasRead(this.said, id))
  }

  /** The time of the later saying that stands before one that stays is over. */
  later(): void {
    this.take(laterIsOver(this.said))
  }

  get now(): number {
    return this.at
  }

  /** The words that stand at the right, or null. */
  get right(): string | null {
    return this.said.rows.find((row) => row.key === this.said.standing?.key)?.asSaid ?? null
  }

  get number(): number {
    return notRead(this.said).length
  }
}

const words = (rows: readonly { asSaid: string }[]): string[] => rows.map((row) => row.asSaid)

describe('what the place line says at its right, and what “Said earlier” keeps', () => {
  it('keeps twelve sayings as twelve rows, the newest first, each with its moment; the same words again are one row, with its last moment, said twice', () => {
    const line = new Line()
    for (let n = 1; n <= 12; n++) line.say(`Saying ${n}.`)
    const { unread, rest } = listed(line.said)
    expect(unread).toEqual([])
    expect(words(rest)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => `Saying ${n}.`))
    expect(rest.map((row) => row.at)).toEqual([...rest.map((row) => row.at)].sort((a, b) => b - a))
    line.say('Saying 3.')
    const again = listed(line.said).rest
    expect([again.length, again[0].asSaid, again[0].times, again[0].at]).toEqual([12, 'Saying 3.', 2, line.now])
  })

  it('lets a saying replace what stood at the right and nothing else: the model holds no left part, no chip and no part of the classic UI; heard while the line speaks it stands; of one turn the last error stands, else the last', () => {
    const line = new Line()
    expect(Object.keys(NOTHING_SAID).sort()).toEqual(['front', 'inTurn', 'lasting', 'nextKey', 'order', 'popped', 'rows', 'standing', 'told', 'turn', 'turnFrom'])
    line.say('Copied.')
    expect(line.right).toBe('Copied.')
    line.say('Saved.')
    expect(line.right).toBe('Saved.')
    // One turn: an error, then the deed's own sentence: the error stays in sight.
    line.hear('No room left.', 'error')
    line.hear('New drawing.')
    line.next()
    expect(line.right).toBe('No room left.')
    // One turn: two plain sayings, the last stands; two errors, the last stands.
    line.hear('First.')
    line.hear('Second.')
    line.next()
    expect(line.right).toBe('Second.')
    line.hear('An error.', 'error')
    line.hear('Another error.', 'error')
    line.next()
    expect(line.right).toBe('Another error.')
    // Heard while a pop-up has the voice it does not stand.
    line.say('Said over a dialog.', 'info', { speaks: false })
    expect(line.right).toBe('Another error.')
  })

  it('changes nothing at the right when the store lets go of a message, makes way for a fifth, or the line is crossed away from (a guard)', () => {
    const line = new Line()
    line.say('Text size: large.')
    const was = line.said
    // The hearer tells the model nothing of a message whose time in the store was up or that made way: no function of the model is called.
    expect(line.said).toBe(was)
    expect(line.right).toBe('Text size: large.')
    // A crossing to the line with nothing popped meanwhile: what stood stands again.
    line.crossing(line.now + 60_000)
    expect([line.right, line.deeds]).toEqual(['Text size: large.', { forget: [], left: [], say: [] }])
  })

  it('takes a saying from the right when the app takes it back, by its id and by its words: its row stays and is read, and the place goes to the newest error that was not read, else to nothing', () => {
    const line = new Line()
    line.say('An older error.', 'error')
    line.say('A newer error.', 'error')
    const id = line.say('This is the simple UI.')
    expect([line.right, line.number]).toEqual(['This is the simple UI.', 2])
    line.back({ id })
    expect([line.right, line.number]).toEqual(['A newer error.', 1])
    line.back({ words: 'A newer error.' })
    expect([line.right, line.number]).toEqual(['An older error.', 0])
    line.back({ words: 'An older error.' })
    expect([line.right, line.number, line.said.rows.length, line.said.rows.every((row) => row.read)]).toEqual([null, 0, 3, true])
    // Persistence is told that each left: the plain one as it was taken back, each error as it was read.
    expect(line.deeds.left).toEqual(['This is the simple UI.', 'A newer error.', 'An older error.'])
  })

  it('gives the place back to what was covered in the same turn when the app takes the covering saying back in it, and to no saying of a turn before', () => {
    const line = new Line()
    line.say('Copied.')
    line.hear('Tidying stopped when you left the drawing.')
    line.hear('Started a new diagram.')
    line.back({ words: 'Started a new diagram.' })
    line.next()
    expect([line.right, line.number]).toEqual(['Tidying stopped when you left the drawing.', 0])
    line.hear('Started another.')
    line.back({ words: 'Started another.' })
    expect(line.right).toBeNull()
  })

  it('tells the line’s regions no more of a saying that the app takes back, by its id and by its words, an error among them: what they were told of another saying stays; one that still stands, heard again under a later id, is still told; said again after a taking back it is told again', () => {
    const line = new Line()
    const told = (): [string, boolean][] => line.said.told.map((one) => [one.words, one.alert])
    line.say('Copied.')
    const reading = line.say('Reading the picture of “Router”…')
    line.say('The file could not be opened.', 'error')
    expect(told()).toEqual([['Copied.', false], ['Reading the picture of “Router”…', false], ['The file could not be opened.', true]])
    line.back({ id: reading })
    expect(told()).toEqual([['Copied.', false], ['The file could not be opened.', true]])
    line.back({ words: 'The file could not be opened.' })
    expect(told()).toEqual([['Copied.', false]])
    line.say('Reading the picture of “Router”…')
    expect(told()).toEqual([['Copied.', false], ['Reading the picture of “Router”…', false]])
    // Heard twice: taken back under its first id, it still stands under its second.
    const first = line.say('Saved.')
    line.say('Saved.')
    line.back({ id: first })
    expect([line.right, told().filter(([words]) => words === 'Saved.').length]).toEqual(['Saved.', 2])
  })

  it('keeps the sentence of the hidden interface and the keys of presenting as rows that never stand at the right', () => {
    const line = new Line()
    line.say('Copied.')
    line.say(HIDDEN)
    line.say(KEYS)
    expect(line.right).toBe('Copied.')
    expect(words(listed(line.said).rest)).toEqual([KEYS, HIDDEN, 'Copied.'])
    // Nor do they come to the right at a crossing, though a pop-up showed them.
    line.say(HIDDEN, 'info', { speaks: false })
    line.crossing(line.now + 100)
    expect(line.right).toBe('Copied.')
  })

  it('lets one that says anew take the standing one’s place and row; two errors of the browser’s room of which the first left the right part are two rows, each with its names', () => {
    const line = new Line()
    line.say(`${NO_ROOM}“One” once this window is closed.`, 'error')
    line.say(`${NO_ROOM}“Two” and “One” once this window is closed.`, 'error')
    expect([line.said.rows.length, line.right, line.said.rows[0].times]).toEqual([1, `${NO_ROOM}“Two” and “One” once this window is closed.`, 1])
    line.say('Saved.')
    line.say(`${NO_ROOM}“Three” once this window is closed.`, 'error')
    expect(words(line.said.rows)).toEqual([`${NO_ROOM}“Two” and “One” once this window is closed.`, 'Saved.', `${NO_ROOM}“Three” once this window is closed.`])
  })

  it('counts what was not read: four errors, each replaced, then a save: 4, however long each stood; the first of two sayings of one turn, and not the second; never the one that stands; opening and closing the list reads them, and so does a pop-up pressed away', () => {
    const line = new Line()
    for (let n = 1; n <= 4; n++) line.say(`File ${n} could not be opened.`, 'error', { at: n * 100_000 })
    expect(line.number).toBe(3)
    line.say('Saved.')
    expect([line.number, line.right]).toEqual([4, 'Saved.'])
    expect(words(listed(line.said).unread)).toEqual([4, 3, 2, 1].map((n) => `File ${n} could not be opened.`))
    line.read()
    expect([line.number, listed(line.said).unread, words(listed(line.said).rest)[0]]).toEqual([0, [], 'Saved.'])
    line.hear('A breakpoint on Dreaming will not stop this run.')
    line.hear('A breakpoint on Skills will not stop this run.')
    line.next()
    expect([line.number, words(notRead(line.said)), line.right]).toEqual([1, ['A breakpoint on Dreaming will not stop this run.'], 'A breakpoint on Skills will not stop this run.'])
    // An error that a pop-up showed is not read until its pop-up is pressed away.
    const id = line.say('Said over a dialog.', 'error', { speaks: false })
    expect(line.number).toBe(2)
    line.read(id)
    expect(line.number).toBe(1)
  })

  it('says what the hearer is to forget in the store and when persistence is told that a message left: a plain saying as it is replaced, an error only when it is read; and one whose “Undo” has gone is forgotten', () => {
    const line = new Line()
    const plain = line.say('“Checkout” is closed. Its changes are kept: File, Recent diagrams.')
    const error = line.say('File 1 could not be opened.', 'error')
    expect(line.deeds).toEqual({ forget: [plain], left: ['“Checkout” is closed. Its changes are kept: File, Recent diagrams.'], say: [] })
    line.say('Saved.')
    expect(line.deeds.forget).toEqual([plain, error])
    expect(line.deeds.left).toHaveLength(1)
    line.read()
    expect(line.deeds.left).toEqual(['“Checkout” is closed. Its changes are kept: File, Recent diagrams.', 'File 1 could not be opened.'])
    const deleted = line.say(deletedSays({ name: 'Dreaming', shapes: 1, connectors: 0 }, KEY), 'success', { stepped: true })
    line.edit()
    expect(line.deeds.forget).toEqual([plain, error, expect.any(Number), deleted])
  })

  it('gives at most one button, “Undo”: to the house’s own sentences that name Undo, said in the turn of a step of the history; to no error, to no sentence that holds ⌥⌘Z alone and to none said in a turn without a step; it goes at an edit, and an undo or a redo takes the saying itself', () => {
    const own = [
      ...[{ name: 'Dreaming', shapes: 1, connectors: 0 }, { name: 'Dreaming', shapes: 1, connectors: 2 }, { shapes: 3, connectors: 0 }, { shapes: 3, connectors: 4 }, { shapes: 0, connectors: 2 }].map((went) => deletedSays(went, KEY)),
      deletedSays({ name: 'Dreaming', shapes: 1, connectors: 0 }, undefined),
      leftEmptySentence({ gone: [{ id: 'l', name: 'Agents' }], locked: [], to: null } as unknown as Parameters<typeof leftEmptySentence>[0]),
      `Deleted the layer “Agents”. Press ${KEY} to bring it back.`,
      `Merged “Agents” into “Core”. Press ${KEY} to undo.`,
    ]
    for (const sentence of own) {
      expect(namesUndo(sentence, KEY), sentence).toBe(true)
      const line = new Line()
      line.say(sentence, 'success', { stepped: true })
      expect([line.said.standing?.undo, line.said.standing?.gaveUndo], sentence).toEqual([['a step'], true])
    }
    const none = new Line()
    none.say(own[0], 'error', { stepped: true })
    expect(none.said.standing?.undo).toBeNull()
    none.say(own[0], 'info', { stepped: false })
    expect(none.said.standing?.undo).toBeNull()
    none.say('Nothing to undo in this diagram. Reopen previous diagram (⌥⌘Z) brings back the one you had open.', 'info', { stepped: true })
    expect([none.said.standing?.undo, namesUndo('Redo is ⇧⌘Z.', KEY), namesUndo('Press Alt+Ctrl+Z.', 'Ctrl+Z'), namesUndo('Press Ctrl+Z.', 'Ctrl+Z')]).toEqual([null, false, false, true])
    // It stands while the history is the same array, and goes at an edit; the saying stays.
    const line = new Line()
    line.say(own[0], 'success', { stepped: true })
    line.edit()
    expect([line.right, line.said.standing?.undo, line.said.standing?.gaveUndo]).toEqual([own[0], null, true])
    // An undo takes the saying that was given the button, whether or not the button still stands; a redo too.
    line.step('undo')
    expect([line.right, line.said.rows.length]).toEqual([null, 1])
    line.say(own[2], 'success', { stepped: true })
    line.step('redo')
    expect(line.right).toBeNull()
    // One that was given no button stays through an undo.
    line.say('Copied.')
    line.step('undo')
    expect(line.right).toBe('Copied.')
  })

  it('prints a saying beside its own “Undo” without its last sentence where that sentence only names the way back, in each of the house’s wordings; a last sentence that says more stays, and so does a saying of one sentence', () => {
    const leftOff: [said: string, printed: string][] = [
      [deletedSays({ name: 'Dreaming', shapes: 1, connectors: 2 }, KEY), 'Deleted Dreaming and 2 connectors.'],
      [deletedSays({ name: 'Dreaming', shapes: 1, connectors: 0 }, undefined), 'Deleted Dreaming.'],
      [`“Ticket” is gone from “Scale”. It stays in earlier phases. Deleted Deploy pipeline and 2 connectors. ${KEY} brings them back.`, '“Ticket” is gone from “Scale”. It stays in earlier phases. Deleted Deploy pipeline and 2 connectors.'],
      [`Deleted the layer “Agents”. Press ${KEY} to bring it back.`, 'Deleted the layer “Agents”.'],
      [`Merged “Agents” into “Core”. Press ${KEY} to undo.`, 'Merged “Agents” into “Core”.'],
      [`Deleted the scenario “Night”. Undo (${KEY}) brings it back.`, 'Deleted the scenario “Night”.'],
      [`Moved 2 shapes into “Core”. ${KEY} puts them back.`, 'Moved 2 shapes into “Core”.'],
      [`Gave 3 shapes to “Platform”. ${KEY} takes it back.`, 'Gave 3 shapes to “Platform”.'],
      ['Deleted the layer “Agents”. Press Ctrl+Z to bring it back.', 'Deleted the layer “Agents”.'],
    ]
    for (const [said, printed] of leftOff) expect(withoutWayBack(said, said.includes('Ctrl+Z') ? 'Ctrl+Z' : KEY), said).toBe(printed)
    const whole = [
      `The theme is Slate. Undo (${KEY}) brings back the theme it had.`,
      `Gave 3 shapes to “Platform”. ${KEY} takes that back. Teams are shown.`,
      `Moved 2 shapes. Redo is ⇧${KEY}.`,
      `${KEY} brings it back.`,
      'Undo brings it back.',
      'Copied.',
    ]
    for (const said of whole) expect(withoutWayBack(said, KEY), said).toBe(said)
  })

  it('takes from the right what stood when another drawing comes to the front, and leaves what is said in that turn; an error among what stood stays not read and does not come back over the other drawing', () => {
    const line = new Line()
    line.say('File 1 could not be opened.', 'error')
    line.drawing()
    line.hear('Opened Checkout factory.')
    line.next()
    expect([line.right, line.number]).toEqual(['Opened Checkout factory.', 1])
    line.back({ words: 'Opened Checkout factory.' })
    expect(line.right).toBeNull()
    // Said in the turn of the change, before the change itself: it stands.
    line.hear('Opened another.')
    line.drawing()
    line.next()
    expect(line.right).toBe('Opened another.')
  })

  it('brings to the right, at a crossing to the line, the newest of what popped meanwhile and still stood: an error that was not pressed away, another within its reading time, and no other; one handed over that the model never heard gets its row; it is told by the line only where no list of pop-ups was on the page', () => {
    const line = new Line()
    line.say('Copied.')
    // Over a dialog: a plain saying whose reading time is over at the crossing, an error, a plain one that was pressed away.
    line.say('Exported one file.', 'info', { speaks: false })
    line.say('The file could not be written.', 'error', { speaks: false })
    const pressed = line.say('Pressed away.', 'info', { speaks: false })
    line.read(pressed)
    const told = line.said.told.length
    line.crossing(line.now + 60_000)
    expect([line.right, line.said.told.length - told, line.said.popped]).toEqual(['The file could not be written.', 0, []])
    // Within its reading time a plain saying comes too, the newest of them; said where no list was on the page, the line tells it.
    line.say('Kept before the lines came.', 'info', { speaks: false, logged: false })
    line.crossing(line.now + 500)
    expect([line.right, line.said.told.at(-1)?.words]).toEqual(['Kept before the lines came.', 'Kept before the lines came.'])
    // What the pop-ups hand over: what the model heard is no second row; what it never heard gets its row, and the newest of those comes to the right if it is newer than what stands.
    const rows = line.said.rows.length
    line.handed([{ id: 3, asSaid: 'The file could not be written.', shown: 'The file could not be written.', tone: 'error', at: line.now - 5 }, { id: 90, asSaid: 'Said before the folder came.', shown: 'Said before the folder came.', tone: 'info', at: line.now + 1 }, { id: -1, asSaid: 'Brought back to be read.', shown: 'Brought back to be read.', tone: 'info', at: line.now + 2 }])
    expect([line.said.rows.length - rows, line.right]).toEqual([2, 'Said before the folder came.'])
  })

  it('has an error that stands go with the person where the line stops speaking for good: it is forgotten in the store and said again through the store, its row is read and it is no second row; a plain saying stays; where the line failed, whatever stood within its reading time goes too', () => {
    const line = new Line()
    line.say('Saved.')
    line.stops(false, line.now + 10)
    expect([line.right, line.deeds.say]).toEqual(['Saved.', []])
    const id = line.say('The file could not be written.', 'error')
    line.stops(false, line.now + 10)
    expect([line.right, line.deeds.say, line.deeds.forget.at(-1), line.number]).toEqual([null, [{ message: 'The file could not be written.', tone: 'error' }], id, 0])
    // The hearer's own saying of it is that row again, not counted and no second row.
    const rows = line.said.rows.length
    line.say('The file could not be written.', 'error', { speaks: false, own: true })
    expect([line.said.rows.length, line.number, line.said.rows.find((row) => row.tone === 'error')?.times]).toEqual([rows, 0, 1])
    const failed = new Line()
    failed.say('Deleted Dreaming.')
    failed.stops(true, failed.now + 1000)
    expect(failed.deeds.say).toEqual([{ message: 'Deleted Dreaming.', tone: 'info' }])
    const late = new Line()
    late.say('Deleted Dreaming.')
    late.stops(true, late.now + 60_000)
    expect(late.deeds.say).toEqual([])
  })

  it(`keeps ${ROWS_KEPT} rows: the 201st drops the oldest that was read, never one that was not`, () => {
    const line = new Line()
    line.say('The first error.', 'error')
    for (let n = 1; n <= ROWS_KEPT; n++) line.say(`Saying ${n}.`)
    expect(line.said.rows.length).toBe(ROWS_KEPT)
    expect(words(line.said.rows).slice(0, 2)).toEqual(['The first error.', 'Saying 2.'])
    expect(line.number).toBe(1)
  })
})

describe('a saying that offers a command', () => {
  it('stands with the id of that command, and a saying that offers none stands with none', () => {
    const line = new Line()
    line.say('Made a Sankey from 8 rows.', 'info', { action: 'edit.pasteAsText' })
    expect(line.said.standing?.action).toBe('edit.pasteAsText')
    line.say('Copied.')
    expect(line.said.standing !== null && 'action' in line.said.standing).toBe(false)
  })
})

describe('a saying that stays until what it tells of ends', () => {
  const PLAN = 'Tidying 240 connectors…'
  const STAYS = { stays: true, action: 'arrange.stop' } as const

  it('comes back with its button when the later saying is over, and is not forgotten in the store meanwhile', () => {
    const line = new Line()
    const plan = line.say(PLAN, 'info', STAYS)
    const later = line.say('Downloaded bakery.json')
    expect([line.right, line.deeds.forget]).toEqual(['Downloaded bakery.json', []])

    line.later()
    expect([line.right, line.said.standing?.action, line.said.standing?.id]).toEqual([PLAN, 'arrange.stop', plan])
    expect([line.deeds.forget, line.deeds.left, line.number]).toEqual([[later], ['Downloaded bakery.json'], 0])
  })

  it('does not come back once it was taken back, by its words or by its id', () => {
    for (const by of ['words', 'id'] as const) {
      const line = new Line()
      const id = line.say(PLAN, 'info', STAYS)
      line.say('Downloaded bakery.json')
      line.back(by === 'id' ? { id } : { words: PLAN })
      expect(laterStandsFor(line.said)).toBeNull()
      line.later()
      expect(line.right).toBe('Downloaded bakery.json')
    }
  })

  it('gives a later saying its reading time, and more to one with a button and to an error', () => {
    const line = new Line()
    line.say(PLAN, 'info', STAYS)
    expect(laterStandsFor(line.said)).toBeNull()
    line.say('Copied.')
    expect(laterStandsFor(line.said)).toBe(MIN_READING_MS)
    line.say('Made a Sankey from 8 rows.', 'info', { action: 'edit.pasteAsText' })
    expect(laterStandsFor(line.said)).toBe(OFFER_READING_MS)
    line.say('The file could not be written.', 'error')
    expect(laterStandsFor(line.said)).toBe(OFFER_READING_MS)
  })

  it('leaves an error that it takes the place of among what was not read, and gives it the place when it ends', () => {
    const line = new Line()
    line.say(PLAN, 'info', STAYS)
    line.say('The file could not be written.', 'error')
    line.later()
    expect([line.right, line.number]).toEqual([PLAN, 1])
    line.back({ words: PLAN })
    expect(line.right).toBe('The file could not be written.')
  })

  it('changes nothing of a saying that no other waits behind', () => {
    const line = new Line()
    line.say('Copied.')
    line.say('Downloaded bakery.json')
    expect(laterStandsFor(line.said)).toBeNull()
    line.later()
    expect(line.right).toBe('Downloaded bakery.json')
  })

  it('of two that stay lets the newest stand, and the other when that one ends', () => {
    const line = new Line()
    line.say('Files were updated.', 'info', { stays: true, action: 'page.reload' })
    line.say(PLAN, 'info', STAYS)
    expect(laterStandsFor(line.said)).toBeNull()
    line.back({ words: PLAN })
    expect([line.right, line.said.standing?.action]).toEqual(['Files were updated.', 'page.reload'])
  })

  it('stands on over another drawing, for only its own end ends it', () => {
    const line = new Line()
    line.say('Files were updated.', 'info', { stays: true, action: 'page.reload' })
    line.drawing()
    expect(line.right).toBe('Files were updated.')
    line.say('Opened Bakery.')
    line.drawing()
    line.next()
    line.drawing()
    expect(line.right).toBe('Files were updated.')
  })

  it('comes to the line at a crossing however long ago it was said, and goes with the person where the line stops for good', () => {
    const line = new Line()
    line.say(PLAN, 'info', { ...STAYS, speaks: false })
    line.crossing(line.now + 60_000)
    expect([line.right, line.said.standing?.action]).toEqual([PLAN, 'arrange.stop'])

    line.say('Copied.')
    line.stops(false, line.now + 10)
    expect(line.deeds.say).toEqual([{ message: PLAN, tone: 'info', stays: true, action: 'arrange.stop' }])
    const again = line.say(PLAN, 'info', { ...STAYS, speaks: false, own: true })
    line.crossing(line.now + 60_000)
    line.later()
    expect([line.right, line.said.standing?.id]).toEqual([PLAN, again])
  })

  it(`is kept among the ${ROWS_KEPT} rows while it lasts`, () => {
    const line = new Line()
    line.say(PLAN, 'info', STAYS)
    for (let n = 0; n <= ROWS_KEPT; n++) line.say(`Copied ${n}.`)
    line.later()
    expect([line.right, line.said.rows.length]).toEqual([PLAN, ROWS_KEPT])
  })
})
