// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, refusedBecause, SWITCH_STANDS_ALONE } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { MOTION_HELD_COMMAND, MOTION_HELD_SWITCHED, MOTION_HELD_TITLE, SYSTEM_REDUCES_MOTION } from '../commands/defs/motionHeldWords'
import { getCommand, runCommand } from '../commands/registry'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useTake } from '../record/takeSession'
import { marchStands } from '../scene/edges/march'
import { useDoc } from '../store/docStore'
import { motionIsHeld, useMotionHeld } from '../store/motionHeld'
import { useUI } from '../store/uiStore'
import { asksAtOnce, BEHIND_EARLIER_SAID, droppedAtOnceSaid, SHOWN_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { SEND_SAID } from './sendAsked'
import { MOST_SWITCH_TURNS, SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'
import { applyAndTell } from './uiActions'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * `moving`, the fourth switch of the page of the person that a `view` action turns: every travelling dash and
 * pulsing glow of the page holds still or moves again, by the command of the person. Obeyed on a page over the
 * real registry of commands and the real stores. Counts, and a clock that a row hands and moves: none waits.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** A belfry: a bell and a tower, a dashed pull that travels and a glowing chime that pulses between them. */
function belfry(): ArchDocument {
  const drawing = createDocument('Belfry')
  const layer = drawing.layers[0].id
  drawing.nodes.bell = createNode({ id: 'bell', label: 'Bell', x: 0, z: 0, layerId: layer })
  drawing.nodes.tower = createNode({ id: 'tower', label: 'Tower', x: 500, z: 0, layerId: layer })
  const pull = createEdge({ id: 'pull', source: 'bell', target: 'tower' })
  drawing.edges.pull = { ...pull, style: { ...pull.style, dash: 'dashed', animate: 'march' } }
  const chime = createEdge({ id: 'chime', source: 'tower', target: 'bell' })
  drawing.edges.chime = { ...chime, style: { ...chime.style, glow: 0.6, animate: 'pulse' } }
  return drawing
}

const HOLDS = 'the page holds dashes and glows still'
const MOVES = 'the page lets dashes and glows move'

const ui = () => useUI.getState()
const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const moving = (to: boolean): Promise<string> => ask({ type: 'view', moving: to })
/** The sentences that stand on the page. */
const sentences = (): string[] => ui().toasts.map((one) => one.message)
const ticked = (): boolean => getCommand(MOTION_HELD_COMMAND)?.checked?.() ?? false
/** The text of the drawing on the page, as a save writes it. */
const saved = (): string => serializeDocument(useDoc.getState().doc)
/** What the browser keeps, key by key, in both of its memories. */
const kept = (): Record<string, string> => Object.fromEntries([localStorage, sessionStorage].flatMap((memory) => Array.from({ length: memory.length }, (_, at) => memory.key(at) ?? '').map((key) => [key, memory.getItem(key) ?? ''])))
const turnedKeys = (before: Record<string, string>, after: Record<string, string>): string[] => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key])
/** The fields of the page store that are another value than before. */
const written = (before: object): string[] => Object.entries(ui()).flatMap(([field, value]) => (Object.is(value, (before as Record<string, unknown>)[field]) ? [] : [field]))
/** The system asks for less motion, as the rows of the command make it ask. */
const lessMotionAsked = () => vi.stubGlobal('matchMedia', () => ({ matches: true }))
/** What the page itself reads of its clock and of an event: a row hands its own in their place. */
const pageReads = { ...SWITCH_READS }
/** The clock that the page is handed, in thousandths of a second: a row moves it, and none waits. */
let thousandths = 0
const later = (by: number = SWITCH_REST_MS): number => (thousandths += by)
/** The events that a row marks as made by the person: a test page marks none so by itself. */
const ofPerson = new WeakSet<Event>()
function personPresses(): void {
  const event = new KeyboardEvent('keydown', { key: 'Shift' })
  ofPerson.add(event)
  window.dispatchEvent(event)
}
/** Held and moving by turns, `times` over, each `apart` thousandths after the one before: the answers. */
async function turns(times: number, apart: number = SWITCH_REST_MS): Promise<string[]> {
  const answers: string[] = []
  for (let turn = 0; turn < times; turn++) {
    later(apart)
    answers.push(await moving(motionIsHeld()))
  }
  return answers
}

const startUi = useUI.getState()
const startTake = useTake.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  SWITCH_READS.now = () => thousandths
  SWITCH_READS.ofPerson = (event) => ofPerson.has(event)
  useUI.setState({ appMode: 'factory', factoryView: 'build', toasts: [], presenting: false, exporting: false, dialog: null, editing: null, gesture: null, showUI: true })
  useDoc.getState().setDocument(belfry())
  useMotionHeld.setState({ held: false })
  personPresses()
  later()
})
afterEach(() => {
  vi.unstubAllGlobals()
  useMotionHeld.setState({ held: false })
  useUI.setState(startUi, true)
  useTake.setState(startTake, true)
  Object.assign(SWITCH_READS, pageReads)
})

describe('what moves on the page held and started by an action', () => {
  it('holds every dash and glow still by the command of the person: its tick, its one sentence, and an answer that says how the switch stands', async () => {
    expect(await moving(false)).toBe('done; the page holds dashes and glows still now: the switch holds until the page is loaded again, and no drawing is changed.')
    expect([motionIsHeld(), ticked(), sentences()]).toEqual([true, true, [MOTION_HELD_SWITCHED.held]])
  })

  it('starts them again with the other sentence alone', async () => {
    await moving(false)
    later()
    expect(await moving(true)).toBe(SWITCH_SAID.doneHere(MOVES))
    expect([motionIsHeld(), ticked(), sentences()]).toEqual([false, false, [MOTION_HELD_SWITCHED.moving]])
  })

  it('has nothing to do where the switch stands as asked: nothing is pressed and no sentence is laid', async () => {
    expect(await moving(true)).toBe('nothing to do; the page lets dashes and glows move already.')
    expect([motionIsHeld(), sentences()]).toEqual([false, []])
    await moving(false)
    for (let again = 0; again < 20; again++) expect(await moving(false)).toBe(SWITCH_SAID.stands(HOLDS))
    expect([motionIsHeld(), sentences()]).toEqual([true, [MOTION_HELD_SWITCHED.held]])
  })

  it('leaves the drawing the same object, a save the same text, Undo with no step more and every key of the browser as it was', async () => {
    const [drawing, text, steps, keys] = [useDoc.getState().doc, saved(), useDoc.getState().past.length, kept()]
    for (const answer of await turns(2)) expect(answer).toMatch(/^done; /)
    expect(useDoc.getState().doc).toBe(drawing)
    expect([saved(), useDoc.getState().past.length]).toEqual([text, steps])
    expect(turnedKeys(keys, kept())).toEqual([])
  })

  it('writes the page store for the sentence of the command and for nothing else', async () => {
    const before = ui()
    await moving(false)
    expect(written(before)).toEqual(['toasts'])
  })

  it('holds the lines by the reason of the hand of the person, after the turn of a program as after their own press', async () => {
    const stands = () => marchStands('demand', useDoc.getState().doc)
    await moving(false)
    expect(stands()).toBe('held')
    later()
    await moving(true)
    const free = stands()
    expect(free).not.toBe('held')
    runCommand(MOTION_HELD_COMMAND)
    expect(stands()).toBe('held')
    runCommand(MOTION_HELD_COMMAND)
    expect(stands()).toBe(free)
  })

  it('does not obey the word with a field more or with a value that it does not take', async () => {
    expect(await ask({ type: 'view', moving: false, mode: '3d' })).not.toMatch(/^done/)
    expect(await ask({ type: 'view', moving: 'false' })).not.toMatch(/^done/)
    expect([motionIsHeld(), sentences()]).toEqual([false, []])
  })

  it('is dropped as its list arrives: twice in one list, beside another action, under a busy hand, in a talk, in a take and behind an earlier list', () => {
    const action = { type: 'view', moving: false }
    expect(asksAtOnce([action])).toBe(true)
    expect(droppedAtOnceSaid([action], 'free', false)).toBeNull()
    expect(droppedAtOnceSaid([action, action], 'free', false)).toBe(refusedBecause(SWITCH_STANDS_ALONE))
    expect(droppedAtOnceSaid([action, { type: 'view', moving: true }], 'free', false)).toBe(refusedBecause(SWITCH_STANDS_ALONE))
    expect(droppedAtOnceSaid([action, { type: 'toast', message: 'Rung' }], 'free', false)).toBe(refusedBecause(SWITCH_STANDS_ALONE))
    expect(droppedAtOnceSaid([action], 'dragging', false)).toBe(`${DID.busy}. ${handBusySaid('dragging')}`)
    expect(droppedAtOnceSaid([action], 'free', true)).toBe(BEHIND_EARLIER_SAID)
    useUI.setState({ presenting: true })
    expect(droppedAtOnceSaid([action], 'free', false)).toBe(SHOWN_SAID.presenting)
    useUI.setState({ presenting: false })
    useTake.setState({ phase: 'recording' })
    expect(droppedAtOnceSaid([action], 'free', false)).toBe(SHOWN_SAID.recording)
  })
})

describe('the turns of the fourth switch by a program', () => {
  it('are eight: the ninth is refused with the title of the command of the person, and one sentence stands on the page', async () => {
    const answers = await turns(MOST_SWITCH_TURNS)
    expect(answers).toEqual([SWITCH_SAID.doneHere(HOLDS), SWITCH_SAID.doneHere(MOVES), SWITCH_SAID.doneHere(HOLDS), SWITCH_SAID.doneHere(MOVES), SWITCH_SAID.doneHere(HOLDS), SWITCH_SAID.doneHere(MOVES), SWITCH_SAID.doneHere(HOLDS), SWITCH_SAID.doneHere(MOVES)])
    expect(sentences()).toEqual([MOTION_HELD_SWITCHED.moving])
    later()
    const ninth = await moving(false)
    expect(ninth).toBe(`refused: 8 turns by a program are the most for one page. Tell the person: their command "${MOTION_HELD_TITLE}" turns it. Do nothing else: no reload, no change to what they made.`)
    expect([motionIsHeld(), sentences()]).toEqual([false, [MOTION_HELD_SWITCHED.moving]])
  })

  it('are counted anew after a key of the person, and apart from the turns of another switch', async () => {
    await turns(MOST_SWITCH_TURNS)
    later()
    expect(await ask({ type: 'view', theme: ui().theme === 'dark' ? 'light' : 'dark' })).toMatch(/^done; /)
    expect(await moving(false)).toMatch(/^refused: 8 turns/)
    personPresses()
    expect(await moving(false)).toBe(SWITCH_SAID.doneHere(HOLDS))
  })

  it('refuses a turn sooner than the rest, which counts as none of the eight', async () => {
    await moving(false)
    later(SWITCH_REST_MS - 1)
    expect(await moving(true)).toBe(SWITCH_SAID.soon)
    expect(motionIsHeld()).toBe(true)
    later(1)
    const more = await turns(MOST_SWITCH_TURNS - 1, SWITCH_REST_MS)
    expect(more.every((answer) => answer.startsWith(DID.done))).toBe(true)
    later()
    expect(await moving(motionIsHeld())).toMatch(/^refused: 8 turns/)
  })

  it('rests after a turn of the person by their command, for this switch and for no other', async () => {
    runCommand(MOTION_HELD_COMMAND)
    later(SWITCH_REST_MS - 1)
    expect(await moving(true)).toBe(SWITCH_SAID.soon)
    expect(await ask({ type: 'view', theme: ui().theme === 'dark' ? 'light' : 'dark' })).toMatch(/^done; /)
    later(1)
    expect(await moving(true)).toBe(SWITCH_SAID.doneHere(MOVES))
  })

  it('never holds the person: their command turned twice in one instant turns twice', async () => {
    await moving(false)
    expect([runCommand(MOTION_HELD_COMMAND), motionIsHeld()]).toEqual([true, false])
    expect([runCommand(MOTION_HELD_COMMAND), motionIsHeld()]).toEqual([true, true])
  })
})

describe('the fourth switch asked while the page is not free', () => {
  const asIt = () => [motionIsHeld(), sentences()]

  it('is refused while a film or a picture of the stage is made', async () => {
    useUI.setState({ exporting: true })
    expect([await moving(false), asIt()]).toEqual([SEND_SAID.filming, [false, []]])
  })

  it('is dropped while the person types and while a window stands', async () => {
    useUI.setState({ editing: { type: 'node', id: 'bell' } })
    expect([await moving(false), asIt()]).toEqual([`${DID.busy}. ${handBusySaid('typing')}`, [false, []]])
    useUI.setState({ editing: null })
    ui().openDialog('settings')
    expect([await moving(false), asIt()]).toEqual([WINDOW_STANDS_SAID, [false, []]])
  })

  it('is held while the person presents, in the sentence of a talk and not in the one of the spotlight', async () => {
    useUI.setState({ presenting: true })
    expect([await moving(false), asIt()]).toEqual([SHOWN_SAID.presenting, [false, []]])
    expect(SHOWN_SAID.presenting).not.toBe(SHOWN_SAID.spotlightInTalk)
  })

  it('is held while the person records a take', async () => {
    useTake.setState({ phase: 'recording' })
    expect([await moving(false), asIt()]).toEqual([SHOWN_SAID.recording, [false, []]])
  })
})

describe('the fourth switch where the system of the person asks for less motion', () => {
  it('is refused with the reason of the command, whatever is asked, and nothing is pressed', async () => {
    lessMotionAsked()
    const before = ui()
    expect(await moving(false)).toBe(`refused: The page of the person says "${SYSTEM_REDUCES_MOTION}": every moving dash and pulsing glow holds still there already, and nothing was changed.`)
    expect(await moving(true)).toBe(SWITCH_SAID.lessMotion)
    expect([motionIsHeld(), ticked(), written(before)]).toEqual([false, false, []])
  })

  it('is refused both ways where the switch was held before less motion came, and the tick stays', async () => {
    await moving(false)
    lessMotionAsked()
    later()
    const before = ui()
    expect([await moving(true), await moving(false)]).toEqual([SWITCH_SAID.lessMotion, SWITCH_SAID.lessMotion])
    expect([motionIsHeld(), ticked(), written(before)]).toEqual([true, true, []])
  })

  it('counts as none of the eight and begins no rest: eight turns are done behind twenty refusals, the first at once', async () => {
    lessMotionAsked()
    for (let again = 0; again < 20; again++) expect(await moving(false)).toBe(SWITCH_SAID.lessMotion)
    vi.unstubAllGlobals()
    expect(await moving(false)).toBe(SWITCH_SAID.doneHere(HOLDS))
    const more = await turns(MOST_SWITCH_TURNS - 1)
    expect(more.every((answer) => answer.startsWith(DID.done))).toBe(true)
  })

  it('answers that a film is made where one is, as the other switches do', async () => {
    lessMotionAsked()
    useUI.setState({ exporting: true })
    expect(await moving(false)).toBe(SEND_SAID.filming)
  })
})

describe('the sentences of the fourth switch', () => {
  it('are each under 200 letters with their first word, and name nothing of the drawing', () => {
    const all = [SWITCH_SAID.doneHere(HOLDS), SWITCH_SAID.doneHere(MOVES), SWITCH_SAID.stands(HOLDS), SWITCH_SAID.stands(MOVES), SWITCH_SAID.lessMotion, SWITCH_SAID.most(MOTION_HELD_TITLE), SWITCH_SAID.soon, SWITCH_SAID.notHere]
    for (const sentence of all) {
      expect(sentence.length, sentence).toBeLessThan(200)
      expect(sentence).toMatch(/^(done|nothing to do|refused)[;:] /)
      expect(sentence).not.toMatch(/Bell|Tower|pull|chime|belfry/i)
    }
    expect(SWITCH_SAID.lessMotion).toContain(SYSTEM_REDUCES_MOTION)
  })

  it('leave the sentence of a switch that a browser keeps as it was', () => {
    expect(SWITCH_SAID.done('the page is dark')).toBe('done; the page is dark now, and the browser of the person keeps it as after their own press.')
  })
})

describe('a view action that says only a word that the page does not know', () => {
  it('turns nothing: the switch, the page store and the drawing stand as they stood', async () => {
    const [before, drawing] = [ui(), useDoc.getState().doc]
    await ask({ type: 'view', drifting: false })
    expect([motionIsHeld(), written(before), useDoc.getState().doc === drawing]).toEqual([false, [], true])
  })
})
