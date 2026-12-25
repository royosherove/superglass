// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, HELD_PRESENTING, refusedBecause, SWITCH_STANDS_ALONE } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { factoryDoc } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { BEHIND_EARLIER_SAID, SHOWN_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { SEND_SAID } from './sendAsked'
import { SWITCH_READS, SWITCH_REST_MS, SWITCH_SAID } from './switchAsked'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream, workspace } from './testkit'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * A switch of the page of the person is turned at once or not at all. Each list is handed to the listener of
 * the stream of a page, as the server sends it, over the real registry of commands and the made clock of the
 * runner: a list that holds a switch is answered as it arrives, nothing of it is done after a wait, and the
 * page writes nothing to its workspace for it. What the store holds is read, never timed.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

const go = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

/** A cannery of two shapes. */
function cannery(): ArchDocument {
  return factoryDoc([{ id: 'filler', label: 'Filler' }, { id: 'sealer', label: 'Sealer' }], [{ id: 'fillerToSealer', from: 'filler', to: 'sealer' }])
}

/** A page that follows the cannery in AI factory: what it answered to each numbered request, and how often it wrote the drawing to its workspace. */
async function page() {
  workspace({ cannery: cannery() })
  const answered = new Map<number, string[]>()
  const wrote = { times: 0 }
  const served = globalThis.fetch
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const said = String(input).endsWith('/ui') && init?.body ? (JSON.parse(String(init.body)) as { request?: number; did?: string[] }) : {}
    if (said.request !== undefined && said.did !== undefined) answered.set(said.request, said.did)
    // The drawing is written by a PUT to its own address; what the page says of a list goes to the address of its view.
    if (init?.method === 'PUT' && /\/diagrams\/[^/]+$/.test(String(input))) wrote.times++
    return served(input, init)
  })
  expect(await openWorkspaceDiagram('cannery')).toBe(true)
  await go(500)
  useUI.setState({ toasts: [], dialog: null })
  wrote.times = 0
  /** Hands the listener a list as the server sends it. */
  const send = (request: number, ...actions: object[]): void => Stream.open[Stream.open.length - 1].emit('ui', { diagram: null, request, actions })
  return { answered, send, wrote }
}

const SWITCHES = [{ type: 'view', theme: 'light' }, { type: 'view', waits: false }, { type: 'view', spotlight: false }] as const
/** How the three switches stand. */
const stands = (): unknown[] => [useUI.getState().theme, useUI.getState().waits, useUI.getState().roomLight]
const AS_LAID = ['dark', true, true]
/** The clock that the page is handed, in thousandths of a second: it steps past the rest of a switch after each laying, which turns the switches as the person does. */
const pageNow = SWITCH_READS.now
let thousandths = 0

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  vi.useFakeTimers()
  SWITCH_READS.now = () => thousandths
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, dialog: null, toasts: [], editing: null, gesture: null })
  useUI.getState().setTheme('dark')
  useUI.getState().setWaits(true)
  useUI.getState().setRoomLight(true)
  thousandths += SWITCH_REST_MS
})
afterEach(() => {
  SWITCH_READS.now = pageNow
  disconnectFromWorkspace()
  useUI.setState({ presenting: false, dialog: null, editing: null, toasts: [], gesture: null, exporting: false })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a list that turns a switch of the page, at the listener of the stream of a page', () => {
  it('turns each at once on a page that is free, and the page writes nothing to its workspace', async () => {
    const p = await page()
    // One after another: a list that arrives while an earlier one is in work is dropped.
    for (const [at, action] of SWITCHES.entries()) {
      p.send(at + 1, action)
      await go(100)
    }
    expect([p.answered.get(1), p.answered.get(2), p.answered.get(3)]).toEqual([
      [SWITCH_SAID.done('the page is light')],
      [SWITCH_SAID.done('the signs for waiting work are hidden')],
      [SWITCH_SAID.done('the spotlight while presenting is off')],
    ])
    expect(stands()).toEqual(['light', false, false])
    await go(40_000)
    expect(p.wrote.times).toBe(0)
    // The count is a true one: a change of the drawing by the person is written.
    useDoc.getState().updateNode('filler', { label: 'Filler two' })
    await go(40_000)
    expect(p.wrote.times).toBeGreaterThan(0)
  })

  it.each(SWITCHES)('%j is answered busy while Settings stands, and nothing is done then or after Settings is closed', async (action) => {
    const p = await page()
    useUI.getState().openDialog('settings')
    p.send(1, action)
    await go(1)
    expect(p.answered.get(1)).toEqual([WINDOW_STANDS_SAID])
    useUI.getState().openDialog(null)
    await go(40_000)
    expect([stands(), p.answered.size]).toEqual([AS_LAID, 1])
  })

  it.each(SWITCHES)('%j is dropped while a name is typed, and nothing is done when the name is entered', async (action) => {
    const p = await page()
    useUI.setState({ editing: { type: 'node', id: 'filler' } })
    p.send(1, action)
    await go(1)
    expect(p.answered.get(1)).toEqual([`${DID.busy}. ${handBusySaid('typing')}`])
    useUI.setState({ editing: null })
    await go(40_000)
    expect(stands()).toEqual(AS_LAID)
  })

  it.each(SWITCHES)('%j is dropped behind an earlier list that is in work, with the word of that', async (action) => {
    const p = await page()
    p.send(1, { type: 'factory', view: 'observe' })
    p.send(2, action)
    await go(1)
    expect(p.answered.get(2)).toEqual([BEHIND_EARLIER_SAID])
    await go(40_000)
    expect([useUI.getState().factoryView, stands()]).toEqual(['observe', AS_LAID])
  })

  it('is held while the person presents, in the sentence of a switch and never in the one that names the tool of a talk', async () => {
    const p = await page()
    useUI.setState({ presenting: true })
    SWITCHES.forEach((action, at) => p.send(at + 1, action))
    await go(100)
    const said = [p.answered.get(1), p.answered.get(2), p.answered.get(3)]
    expect(said).toEqual([[SHOWN_SAID.presenting], [SHOWN_SAID.presenting], [SHOWN_SAID.spotlightInTalk]])
    expect(said.flat()).not.toContain(HELD_PRESENTING)
    await go(40_000)
    expect(stands()).toEqual(AS_LAID)
  })

  it('is refused while a film of the stage is made, then and later', async () => {
    const p = await page()
    useUI.setState({ exporting: true })
    p.send(1, SWITCHES[0])
    await go(100)
    expect(p.answered.get(1)).toEqual([SEND_SAID.filming])
    useUI.setState({ exporting: false })
    await go(40_000)
    expect(stands()).toEqual(AS_LAID)
  })

  it('is refused whole in a list of two, before the other action and behind it, and neither is done', async () => {
    const p = await page()
    p.send(1, SWITCHES[0], { type: 'toast', message: 'Tins up' })
    p.send(2, { type: 'view', mode: '2d' }, SWITCHES[1])
    await go(100)
    const alone = refusedBecause(SWITCH_STANDS_ALONE)
    expect([p.answered.get(1), p.answered.get(2)]).toEqual([[alone, alone], [alone, alone]])
    await go(40_000)
    expect([stands(), useUI.getState().toasts]).toEqual([AS_LAID, []])
  })
})

describe('a list of the view that holds no switch', () => {
  it('waits for the hand as before: a zoom under a busy hand is done when the hand is free', async () => {
    const p = await page()
    useUI.getState().openDialog('export')
    p.send(1, { type: 'view', zoom: 'in' })
    await go(1000)
    expect(p.answered.has(1)).toBe(false)
    useUI.getState().openDialog(null)
    await go(5000)
    expect(p.answered.get(1)?.[0].startsWith(DID.waited)).toBe(true)
  })
})
