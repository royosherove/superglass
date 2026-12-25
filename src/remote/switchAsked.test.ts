// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, refusedBecause, SWITCH_STANDS_ALONE } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { FACTORY_ONLY } from '../commands/interface'
import { getCommand } from '../commands/registry'
import { factoryDoc } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { useTake } from '../record/takeSession'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { asksAtOnce, BEHIND_EARLIER_SAID, droppedAtOnceSaid, SHOWN_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { SEND_SAID } from './sendAsked'
import { press } from './speedAsked'
import { MOST_SWITCH_TURNS, SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'
import { applyAndTell, heldForTalk } from './uiActions'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * The three switches of the page of the person that a `view` action turns, obeyed on a page over the real
 * registry of commands and the real store: what the store and the browser hold afterwards, and what the answer
 * says of it. Counts, and a clock that a row hands and moves: none waits.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** A smokehouse of two shapes. */
function smokehouse(): ArchDocument {
  return factoryDoc([{ id: 'rack', label: 'Rack' }, { id: 'kiln', label: 'Kiln' }], [{ id: 'rackToKiln', from: 'rack', to: 'kiln' }])
}

const ui = () => useUI.getState()
const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const theme = (to: string): Promise<string> => ask({ type: 'view', theme: to })
const waits = (on: boolean): Promise<string> => ask({ type: 'view', waits: on })
const spotlight = (on: boolean): Promise<string> => ask({ type: 'view', spotlight: on })
/** Dark turned to light or light to dark, whichever the page is not. */
const flip = (): Promise<string> => theme(ui().theme === 'dark' ? 'light' : 'dark')
/** What the browser keeps, key by key. */
const kept = (): Record<string, string> => Object.fromEntries(Array.from({ length: localStorage.length }, (_, at) => localStorage.key(at) ?? '').map((key) => [key, localStorage.getItem(key) ?? '']))
/** The keys of the browser whose value differs between two readings. */
const turnedKeys = (before: Record<string, string>, after: Record<string, string>): string[] => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key])
/** What the page itself reads of its clock and of an event: a row hands its own in their place. */
const pageReads = { ...SWITCH_READS }
/** The clock that the page is handed, in thousandths of a second: a row moves it, and none waits. */
let thousandths = 0
const later = (by: number = SWITCH_REST_MS): number => (thousandths += by)
/** The events that a row marks as made by the person: a test page marks none so by itself. */
const ofPerson = new WeakSet<Event>()
/** The person presses a key of the page, or does what `event` says. */
function personPresses(event: Event = new KeyboardEvent('keydown', { key: 'Shift' })): void {
  ofPerson.add(event)
  window.dispatchEvent(event)
}
const drawing = () => [useDoc.getState().doc, useDoc.getState().past, useDoc.getState().revision]

const startUi = useUI.getState()
const startTake = useTake.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  SWITCH_READS.now = () => thousandths
  SWITCH_READS.ofPerson = (event) => ofPerson.has(event)
  useUI.setState({ appMode: 'factory', factoryView: 'build', toasts: [], presenting: false, exporting: false, dialog: null, editing: null, gesture: null, showUI: true })
  ui().setTheme('dark')
  ui().setWaits(true)
  ui().setRoomLight(true)
  useDoc.getState().setDocument(smokehouse())
  personPresses()
  later()
})
afterEach(() => {
  useUI.setState(startUi, true)
  useTake.setState(startTake, true)
  Object.assign(SWITCH_READS, pageReads)
})

describe('dark or light turned by an action', () => {
  it('turns the page to what is asked, keeps it in the one key of the browser, and writes nothing into the drawing', async () => {
    const [before, drawn] = [kept(), drawing()]
    expect(await theme('light')).toBe('done; the page is light now, and the browser of the person keeps it as after their own press.')
    expect(ui().theme).toBe('light')
    const keys = turnedKeys(before, kept())
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatch(/theme$/)
    expect(drawing()).toEqual(drawn)
    later()
    expect(await theme('dark')).toBe(SWITCH_SAID.done('the page is dark'))
    expect(ui().theme).toBe('dark')
  })

  it('has nothing to do where the page stands as asked, and presses nothing', async () => {
    const before = kept()
    expect(await theme('dark')).toBe('nothing to do; the page is dark already.')
    expect([ui().theme, turnedKeys(before, kept())]).toEqual(['dark', []])
  })
})

describe('the signs for waiting work turned by an action', () => {
  it('hides them and draws them again, with the one key of the browser', async () => {
    const before = kept()
    expect(await waits(false)).toBe('done; the signs for waiting work are hidden now, and the browser of the person keeps it as after their own press.')
    expect(ui().waits).toBe(false)
    const keys = turnedKeys(before, kept())
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatch(/waits$/)
    expect(await waits(false)).toBe('nothing to do; the signs for waiting work are hidden already.')
    later()
    expect(await waits(true)).toBe(SWITCH_SAID.done('the signs for waiting work are drawn'))
    expect(ui().waits).toBe(true)
  })

  it('is refused on a page in Basic with the reason of the command of the person', async () => {
    useUI.setState({ appMode: 'basic' })
    expect(await waits(false)).toBe(refusedBecause(FACTORY_ONLY))
    expect(ui().waits).toBe(true)
  })
})

describe('the spotlight while presenting turned by an action', () => {
  it('turns it off and on with the one key of the browser, and the command tells the person', async () => {
    const before = kept()
    expect(await spotlight(false)).toBe('done; the spotlight while presenting is off now, and the browser of the person keeps it as after their own press.')
    expect(ui().roomLight).toBe(false)
    const keys = turnedKeys(before, kept())
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatch(/roomLight$/)
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['Spotlight is off: while you present, the whole drawing is shown as it is.'])
    expect(await spotlight(false)).toBe('nothing to do; the spotlight while presenting is off already.')
    later()
    expect(await spotlight(true)).toBe(SWITCH_SAID.done('the spotlight while presenting is on'))
  })

  it('turns in Basic too, as dark and light do', async () => {
    useUI.setState({ appMode: 'basic' })
    expect(await spotlight(false)).toBe(SWITCH_SAID.done('the spotlight while presenting is off'))
    expect(await theme('light')).toBe(SWITCH_SAID.done('the page is light'))
  })
})

describe('a switch asked while the page is not free', () => {
  const ALL = [{ type: 'view', theme: 'light' }, { type: 'view', waits: false }, { type: 'view', spotlight: false }]
  const stands = () => [ui().theme, ui().waits, ui().roomLight]
  const askAll = (): Promise<string[]> => Promise.all(ALL.map(ask))

  it('is refused while a film or a picture of the stage is made', async () => {
    useUI.setState({ exporting: true })
    expect(await askAll()).toEqual([SEND_SAID.filming, SEND_SAID.filming, SEND_SAID.filming])
    expect(stands()).toEqual(['dark', true, true])
  })

  it('is dropped while the person types and while a window stands', async () => {
    useUI.setState({ editing: { type: 'node', id: 'rack' } })
    const typing = `${DID.busy}. ${handBusySaid('typing')}`
    expect(await askAll()).toEqual([typing, typing, typing])
    useUI.setState({ editing: null })
    ui().openDialog('settings')
    expect(await askAll()).toEqual([WINDOW_STANDS_SAID, WINDOW_STANDS_SAID, WINDOW_STANDS_SAID])
    expect(stands()).toEqual(['dark', true, true])
  })

  it('is held while the person presents, the spotlight in a sentence that says to ask before a talk, and never in the sentence of the camera', async () => {
    useUI.setState({ presenting: true })
    expect(await askAll()).toEqual([SHOWN_SAID.presenting, SHOWN_SAID.presenting, SHOWN_SAID.spotlightInTalk])
    expect(SHOWN_SAID.spotlightInTalk).toBe('held back: The person is presenting, and the spotlight is part of their talk: nothing was changed. Ask before a talk begins.')
    for (const action of ALL) expect(heldForTalk([action])).toBe(false)
    expect(heldForTalk([{ type: 'view', mode: '2d' }])).toBe(true)
    expect(stands()).toEqual(['dark', true, true])
  })

  it('is held while the person records a take', async () => {
    useTake.setState({ phase: 'recording' })
    expect(await askAll()).toEqual([SHOWN_SAID.recording, SHOWN_SAID.recording, SHOWN_SAID.recording])
    expect(stands()).toEqual(['dark', true, true])
  })

  it('is dropped as its list arrives: under a busy hand, in a talk, in a take, behind an earlier list, and refused beside another action', () => {
    for (const action of ALL) {
      expect(asksAtOnce([action])).toBe(true)
      expect(droppedAtOnceSaid([action], 'free', false)).toBeNull()
      expect(droppedAtOnceSaid([action], 'dragging', false)).toBe(`${DID.busy}. ${handBusySaid('dragging')}`)
      expect(droppedAtOnceSaid([action], 'free', true)).toBe(BEHIND_EARLIER_SAID)
      expect(droppedAtOnceSaid([action, { type: 'toast', message: 'Smoked' }], 'free', false)).toBe(refusedBecause(SWITCH_STANDS_ALONE))
      expect(droppedAtOnceSaid([{ type: 'view', mode: '3d' }, action], 'free', false)).toBe(refusedBecause(SWITCH_STANDS_ALONE))
    }
    expect(asksAtOnce([{ type: 'view', mode: '3d' }])).toBe(false)
    useUI.setState({ presenting: true })
    expect(ALL.map((action) => droppedAtOnceSaid([action], 'free', false))).toEqual([SHOWN_SAID.presenting, SHOWN_SAID.presenting, SHOWN_SAID.spotlightInTalk])
    useUI.setState({ presenting: false })
    useTake.setState({ phase: 'recording' })
    expect(ALL.map((action) => droppedAtOnceSaid([action], 'free', false))).toEqual([SHOWN_SAID.recording, SHOWN_SAID.recording, SHOWN_SAID.recording])
  })

  it('is not obeyed where the action carries a field more, or a value that its word does not take', async () => {
    const made = [{ type: 'view', theme: 'light', mode: '2d' }, { type: 'view', theme: 'light', waits: false }, { type: 'view', theme: 'bright' }, { type: 'view', waits: 'off' }, { type: 'view', spotlight: 0 }]
    for (const action of made) expect((await applyAndTell([action]))[0].understood, JSON.stringify(action)).toBe(false)
    expect([...stands(), ui().viewMode]).toEqual(['dark', true, true, startUi.viewMode])
  })
})

describe('the most turns of one switch by a program', () => {
  const title = (id: string): string => getCommand(id)?.title ?? ''
  /** Dark and light by turns, `times` over, each `apart` thousandths after the one before: the answers. */
  async function flashes(times: number, apart: number = SWITCH_REST_MS): Promise<string[]> {
    const answers: string[] = []
    for (let turn = 0; turn < times; turn++) {
      later(apart)
      answers.push(await flip())
    }
    return answers
  }

  it('is eight: the ninth is refused in a sentence that says the number and the command of the person by its title, and the page stays', async () => {
    const answers = await flashes(MOST_SWITCH_TURNS)
    expect(MOST_SWITCH_TURNS).toBe(8)
    expect(answers.every((answer) => answer.startsWith(DID.done))).toBe(true)
    expect(ui().theme).toBe('dark')
    const ninth = await theme('light')
    expect(ninth).toBe(`refused: 8 turns by a program are the most for one page. Tell the person: their command "${title('view.theme')}" turns it. Do nothing else: no reload, no change to what they made.`)
    expect([await theme('light'), ui().theme]).toEqual([ninth, 'dark'])
  })

  it('counts each switch by itself, and does not count an ask that had nothing to do', async () => {
    await flashes(MOST_SWITCH_TURNS)
    for (let ask = 0; ask < 20; ask++) expect(await theme('dark')).toBe(SWITCH_SAID.stands('the page is dark'))
    expect(await waits(false)).toBe(SWITCH_SAID.done('the signs for waiting work are hidden'))
    expect(await spotlight(false)).toBe(SWITCH_SAID.done('the spotlight while presenting is off'))
  })

  it('is counted anew after a key or a button of the person, whose own command is never counted', async () => {
    await flashes(MOST_SWITCH_TURNS)
    expect((await theme('light')).startsWith(DID.refused)).toBe(true)
    personPresses()
    later()
    expect(await theme('light')).toBe(SWITCH_SAID.done('the page is light'))
    await flashes(MOST_SWITCH_TURNS - 1)
    expect((await flashes(1))[0].startsWith(DID.refused)).toBe(true)
    personPresses(new Event('pointerdown'))
    expect((await flashes(1))[0].startsWith(DID.done)).toBe(true)
  })

  it('stays where it is after a key and a press that the page made itself: only what the browser marks as of the person counts', async () => {
    SWITCH_READS.ofPerson = pageReads.ofPerson
    await flashes(MOST_SWITCH_TURNS)
    const most = SWITCH_SAID.most(title('view.theme'))
    const made = [new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }), new Event('pointerdown', { bubbles: true }), new MouseEvent('pointerdown', { bubbles: true })]
    for (const event of made) {
      document.body.dispatchEvent(event)
      expect([event.isTrusted, (await flashes(1))[0]], event.constructor.name).toEqual([false, most])
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
    expect((await flashes(1))[0]).toBe(most)
    expect(pageReads.ofPerson({ isTrusted: true } as Event)).toBe(true)
  })
})

describe('the rest between two turns of one switch by a program', () => {
  const SOON = 'refused: This switch was turned a moment ago, and a program turns one switch once in 2 seconds at the most: nothing was changed. Tell the person so; do not try again at once.'
  /** `times` flips of dark and light, the first now and each next `apart` thousandths later: how many were done. */
  async function done(times: number, apart: number): Promise<number> {
    let count = 0
    for (let turn = 0; turn < times; turn++) {
      if (turn > 0) later(apart)
      if ((await flip()).startsWith(DID.done)) count++
    }
    return count
  }

  it('is two seconds: of nine turns in one instant one is done, the others are refused in one fixed sentence, and the page turned once', async () => {
    const answers: string[] = []
    for (let turn = 0; turn < MOST_SWITCH_TURNS + 1; turn++) answers.push(await flip())
    expect(SWITCH_REST_MS).toBe(2000)
    expect(answers).toEqual([SWITCH_SAID.done('the page is light'), ...Array.from({ length: MOST_SWITCH_TURNS }, () => SOON)])
    expect(ui().theme).toBe('light')
    expect([SWITCH_SAID.soon, SOON.length < 200, SOON.startsWith(`${DID.refused}: `)]).toEqual([SOON, true, true])
  })

  it('counts a turn that came too soon as none of the eight: seven more are done after it, and the next is the ninth', async () => {
    expect(await done(MOST_SWITCH_TURNS + 1, 0)).toBe(1)
    later()
    expect(await done(MOST_SWITCH_TURNS - 1, SWITCH_REST_MS)).toBe(MOST_SWITCH_TURNS - 1)
    later()
    expect(await flip()).toBe(SWITCH_SAID.most(getCommand('view.theme')?.title ?? ''))
  })

  it('does turns that are two seconds and a thousandth apart, up to the eight', async () => {
    expect(await done(MOST_SWITCH_TURNS + 4, SWITCH_REST_MS + 1)).toBe(MOST_SWITCH_TURNS)
  })

  it('refuses a turn a thousandth sooner than two seconds, which does not move the clock: a thousandth later it is done', async () => {
    expect(await flip()).toBe(SWITCH_SAID.done('the page is light'))
    later(SWITCH_REST_MS - 1)
    expect([await flip(), await flip(), ui().theme]).toEqual([SOON, SOON, 'light'])
    later(1)
    expect([await flip(), ui().theme]).toEqual([SWITCH_SAID.done('the page is dark'), 'dark'])
  })

  it('goes by a clock of its own for each of the three, and holds no ask that has nothing to do', async () => {
    expect([await theme('light'), await waits(false), await spotlight(false)].every((answer) => answer.startsWith(DID.done))).toBe(true)
    expect([await theme('dark'), await waits(true), await spotlight(true)]).toEqual([SOON, SOON, SOON])
    expect(await theme('light')).toBe(SWITCH_SAID.stands('the page is light'))
    later()
    expect(await waits(true)).toBe(SWITCH_SAID.done('the signs for waiting work are drawn'))
    expect([await theme('dark'), await spotlight(true)].every((answer) => answer.startsWith(DID.done))).toBe(true)
  })

  it('is not ended by a press of the person, and never holds their own command', async () => {
    expect(await theme('light')).toBe(SWITCH_SAID.done('the page is light'))
    personPresses()
    expect(await theme('dark')).toBe(SOON)
    expect([press('view.theme'), ui().theme]).toEqual([true, 'dark'])
    expect([press('view.theme'), ui().theme]).toEqual([true, 'light'])
    expect(await theme('dark')).toBe(SOON)
  })
})

describe('the rest after a turn of the person themselves', () => {
  const SOON = SWITCH_SAID.soon
  /** The person turns a switch by their own command: true where it ran. */
  const personTurns = (command: 'view.theme' | 'factory.waits' | 'factory.present.spotlight'): boolean => press(command) === true

  it('refuses a program 1,999 thousandths after the person turned the switch, and counts that ask as none of the eight', async () => {
    expect([personTurns('view.theme'), ui().theme]).toEqual([true, 'light'])
    later(SWITCH_REST_MS - 1)
    expect([await theme('dark'), await theme('dark'), ui().theme]).toEqual([SOON, SOON, 'light'])
    for (let turn = 0; turn < MOST_SWITCH_TURNS; turn++) {
      later()
      expect(await flip(), `turn ${turn + 1}`).toMatch(new RegExp(`^${DID.done};`))
    }
    later()
    expect(await flip()).toBe(SWITCH_SAID.most(getCommand('view.theme')?.title ?? ''))
  })

  it('does the turn of a program 2,000 thousandths after the turn of the person, for each of the three', async () => {
    expect([personTurns('view.theme'), personTurns('factory.waits'), personTurns('factory.present.spotlight')]).toEqual([true, true, true])
    expect([ui().theme, ui().waits, ui().roomLight]).toEqual(['light', false, false])
    later(SWITCH_REST_MS - 1)
    expect([await theme('dark'), await waits(true), await spotlight(true)]).toEqual([SOON, SOON, SOON])
    later(1)
    expect([await theme('dark'), await waits(true), await spotlight(true)]).toEqual([SWITCH_SAID.done('the page is dark'), SWITCH_SAID.done('the signs for waiting work are drawn'), SWITCH_SAID.done('the spotlight while presenting is on')])
  })

  it('lets a program turn another switch at once after the person turned one', async () => {
    expect(personTurns('view.theme')).toBe(true)
    expect([await waits(false), await spotlight(false)]).toEqual([SWITCH_SAID.done('the signs for waiting work are hidden'), SWITCH_SAID.done('the spotlight while presenting is off')])
    expect([await theme('dark'), ui().theme]).toEqual([SOON, 'light'])
  })

  it('never holds the person: the same switch turned twice in one instant is turned twice', () => {
    expect([personTurns('view.theme'), ui().theme]).toEqual([true, 'light'])
    expect([personTurns('view.theme'), ui().theme]).toEqual([true, 'dark'])
    expect([personTurns('factory.waits'), personTurns('factory.waits'), ui().waits]).toEqual([true, true, true])
  })

  it('does the turn of the person at once after a turn of a program, and counts the rest of the program from the later of the two', async () => {
    expect(await theme('light')).toBe(SWITCH_SAID.done('the page is light'))
    expect([personTurns('view.theme'), ui().theme]).toEqual([true, 'dark'])
    later(SWITCH_REST_MS - 500)
    expect([personTurns('view.theme'), ui().theme]).toEqual([true, 'light'])
    later(500)
    expect([await theme('dark'), ui().theme]).toEqual([SOON, 'light'])
    later(SWITCH_REST_MS - 501)
    expect(await theme('dark')).toBe(SOON)
    later(1)
    expect(await theme('dark')).toBe(SWITCH_SAID.done('the page is dark'))
  })
})

describe('the sentences of a switch', () => {
  const title = (id: string): string => getCommand(id)?.title ?? ''

  it('says every sentence of a switch in under 200 letters with its first word, and names nothing of the drawing', () => {
    const ways = ['the page is light', 'the page is dark', 'the signs for waiting work are drawn', 'the signs for waiting work are hidden', 'the spotlight while presenting is on', 'the spotlight while presenting is off']
    const titles = ['view.theme', 'factory.waits', 'factory.present.spotlight'].map(title)
    expect(titles.every((one) => one.length > 0)).toBe(true)
    const all = [...ways.flatMap((way) => [SWITCH_SAID.done(way), SWITCH_SAID.stands(way)]), SWITCH_SAID.notHere, ...titles.map(SWITCH_SAID.most), SWITCH_SAID.soon, SHOWN_SAID.spotlightInTalk, refusedBecause(SWITCH_STANDS_ALONE), refusedBecause(FACTORY_ONLY)]
    for (const sentence of all) {
      expect(sentence.length, sentence).toBeLessThan(200)
      expect(sentence).not.toMatch(/Rack|Kiln|smokehouse/i)
    }
    expect(Math.max(...all.map((sentence) => sentence.length))).toBe(SWITCH_SAID.most(title('factory.waits')).length)
  })
})
