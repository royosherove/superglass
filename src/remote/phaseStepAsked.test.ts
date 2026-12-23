// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { DID, readDid } from '../api/view'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { discardTake, startTake, stopTake, useTake } from '../record/takeSession'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyAndTell, heldForTalk } from './uiActions'

/**
 * A step of the phase in hand as a program asks for it on a page: where the page goes from each phase, that it
 * stays at an end, what it answers, and that the tab, the drawing and a take are as with a phase by its id.
 */

/** A bakery drawn in the phases that are named, p1 onward. */
const bakery = (...names: string[]): ArchDocument =>
  applyOps(createDocument('Bakery'), [{ op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' }, ...names.map((name) => ({ op: 'setPhase' as const, name }))]).doc
const THREE = ['Corner shop', 'Second oven', 'Three towns']

let clock = 0
let frames: FrameRequestCallback[] = []
/** Every frame that was asked for is drawn, at this time of the clock. */
const frameAt = (ms: number): void => {
  clock = ms
  for (const frame of frames.splice(0)) frame(0)
}
/** A list that waits for frames of the page, with those frames drawn as they are asked for. */
async function done<T>(asked: Promise<T>): Promise<T> {
  let ended = false
  void asked.finally(() => (ended = true))
  while (!ended) {
    await Promise.resolve()
    frameAt(clock)
  }
  return asked
}
const step = (word: unknown) => ({ type: 'view', phase: { step: word } })
/** What the page answers to one action. */
const told = async (action: unknown): Promise<string> => (await done(applyAndTell([action])))[0].did

const phaseIds = (): string[] => (useDoc.getState().doc.phases ?? []).map((phase) => phase.id)
const inHand = (): string | null => useUI.getState().phaseAt
const tab = () => [useUI.getState().appMode, useUI.getState().factoryView, useUI.getState().presenting, useUI.getState().record, useUI.getState().toasts.length]
/** The drawing, its steps of Undo and its unsaved mark: what a view command leaves alone. */
const kept = () => [useDoc.getState().doc, useDoc.getState().past.length, useDoc.getState().dirty]
const open = (doc: ArchDocument): void => {
  useDoc.getState().setDocument(doc)
  useUI.getState().showPhase(null)
}

beforeEach(() => {
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, showUI: true, viewMode: '2d' })
  open(bakery(...THREE))
})

afterEach(() => {
  discardTake()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a step of the phase in hand, as a program asks for it', () => {
  it('from every phase next is the first and back is the last, and the answer names the phase and its place', async () => {
    const [first, , last] = phaseIds()
    expect(await told(step('next'))).toBe('done; the phase in hand is “Corner shop”, phase 1 of 3')
    expect(inHand()).toBe(first)
    useUI.getState().showPhase(null)
    expect(await told(step('back'))).toBe('done; the phase in hand is “Three towns”, phase 3 of 3')
    expect(inHand()).toBe(last)
  })

  it('goes one on and one back from a phase: the tab, the drawing, Undo and the unsaved mark are as they were, and nothing is said in a toast', async () => {
    const [first, second] = phaseIds()
    const before = [tab(), kept()]
    useUI.getState().showPhase(first)
    expect(await told(step('next'))).toBe('done; the phase in hand is “Second oven”, phase 2 of 3')
    expect(inHand()).toBe(second)
    expect(await told(step('back'))).toBe('done; the phase in hand is “Corner shop”, phase 1 of 3')
    expect(inHand()).toBe(first)
    expect([tab(), kept()]).toEqual(before)
  })

  it('twelve phases are walked in twelve steps, and the thirteenth stays at the last: nothing goes round and no phase is made', async () => {
    open(bakery(...Array.from({ length: LIMITS.phases }, (_, at) => `Shop ${at + 1}`)))
    const ids = phaseIds()
    expect(ids).toHaveLength(12)
    const walked: Array<string | null> = []
    for (let at = 0; at < ids.length; at += 1) {
      expect(await told(step('next')), `step ${at + 1}`).toBe(`done; the phase in hand is “Shop ${at + 1}”, phase ${at + 1} of 12`)
      walked.push(inHand())
    }
    expect(walked).toEqual(ids)
    expect(await told(step('next'))).toBe('nothing to do; “Shop 12” is the last phase')
    expect([inHand(), phaseIds()]).toEqual([ids[11], ids])
  })

  it('back from the first phase stays there and says which phase is the first', async () => {
    const [first] = phaseIds()
    useUI.getState().showPhase(first)
    expect(await told(step('back'))).toBe('nothing to do; “Corner shop” is the first phase')
    expect([inHand(), tab()[4]]).toEqual([first, 0])
  })

  it('a drawing of one phase: a step goes to it, and the next one stays', async () => {
    open(bakery('Only stall'))
    expect(await told(step('back'))).toBe('done; the phase in hand is “Only stall”, phase 1 of 1')
    expect(await told(step('next'))).toBe('nothing to do; “Only stall” is the last phase')
    expect(await told(step('back'))).toBe('nothing to do; “Only stall” is the first phase')
  })

  it('a page whose drawing has no phases drops the step', async () => {
    open(bakery())
    expect(await told(step('next'))).toBe('dropped: this drawing has no phases')
    expect(inHand()).toBeNull()
  })

  it.each([
    ['a word that is no step', { step: 'sideways' }, 'an object'],
    ['a step in another letter case', { step: 'Next' }, 'an object'],
    ['a step with a field beside it', { step: 'next', by: 2 }, 'an object'],
    ['the word as a text: a text is an id, and no phase bears it', 'next', '"next"'],
  ])('%s is dropped as a phase that is not there: the phase in hand stays', async (_, phase, shown) => {
    const [first] = phaseIds()
    useUI.getState().showPhase(first)
    expect(await told({ type: 'view', phase })).toBe(`dropped: the phase ${shown} is not there`)
    expect(inHand()).toBe(first)
  })

  it('a phase that bears the id next is put in hand by a text and stepped past by a step', async () => {
    open({ ...bakery(), phases: [{ id: 'next', name: 'Stall' }, { id: 'p8', name: 'Shop' }] })
    useUI.getState().showPhase('p8')
    expect(await told({ type: 'view', phase: 'next' })).toBe(DID.done)
    expect(inHand()).toBe('next')
    expect(await told(step('next'))).toBe('done; the phase in hand is “Shop”, phase 2 of 2')
    expect(inHand()).toBe('p8')
  })

  it('a name with a mark that turns the direction of the text is passed on by the server with the mark written out', async () => {
    const turns = String.fromCodePoint(0x202e)
    open(bakery(`Shop${turns}nwot`, 'Town'))
    const said = readDid([await told(step('next'))])
    expect(said).toHaveLength(1)
    expect(said[0].includes(turns)).toBe(false)
    expect(said[0]).toBe('done; the phase in hand is “Shop\\u202enwot”, phase 1 of 2')
  })
})

describe('a step under a take of Record and before a room', () => {
  it('a take that is being recorded holds a step at its moment', async () => {
    const [first, second] = phaseIds()
    useUI.setState({ record: true })
    startTake()
    frameAt(200)
    await told(step('next'))
    frameAt(400)
    await told(step('next'))
    frameAt(600)
    frameAt(900)
    stopTake()
    const { take } = useTake.getState()
    expect(take?.look.rest?.phaseAt).toBeNull()
    const held = take?.looks.map((look) => look.is.rest?.phaseAt) ?? []
    expect(held).toContain(first)
    expect(held.at(-1)).toBe(second)
  })

  it('while the person presents a step is held back, and goes with the word for a tab that presents', () => {
    useUI.setState({ presenting: true })
    expect(heldForTalk([step('next')])).toBe(true)
    expect(heldForTalk([{ ...step('back'), evenPresenting: true }])).toBe(false)
  })
})
