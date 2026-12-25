// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The data flow reads routes through the real router; straight ones stand in so that the rows hold the flow alone.
vi.mock('../geometry/routing', async (original) => {
  const { straightRoutes } = await import('../sim/testkit')
  return { ...(await original<typeof import('../geometry/routing')>()), getRoutes: straightRoutes }
})
vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

import { DID, refusedBecause } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import type { ArchDocument } from '../model/types'
import { useTake } from '../record/takeSession'
import { packetLimitReached } from '../sim/liveFeed'
import { BASIC_ONLY, flowEngine, useSim } from '../sim/simStore'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { SHOWN_SAID } from './doneAtOnce'
import { handBusySaid } from './hand'
import { SEND_SAID } from './sendAsked'
import { applyAndTell } from './uiActions'
import { WINDOW_STANDS_SAID } from './windowDoors'

/*
 * The verb `burst` of a `flow` action obeyed on a page, over the real registry of commands and the real stores:
 * the packets that leave are counted in the engine of the flow, and the answer says the same count, or the
 * sentence that the page says to the person where none left.
 */

/** A dairy: the milking parlour and the goat shed each send to the cheese vat. */
function dairy(): ArchDocument {
  return docOf(
    [
      { id: 'parlour', x: 0, label: 'Milking parlour', sim: { rate: 2 } },
      { id: 'shed', x: 0, z: 240, label: 'Goat shed', sim: { rate: 5 } },
      { id: 'vat', x: 240, label: 'Cheese vat' },
    ],
    [
      { id: 'parlourToVat', source: 'parlour', target: 'vat' },
      { id: 'shedToVat', source: 'shed', target: 'vat' },
    ],
  )
}

const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const burst = (): Promise<string> => ask({ type: 'flow', do: 'burst' })
const onTheWay = (): number => flowEngine.stats.inFlight
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

const startUi = useUI.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  useUI.setState({ appMode: 'basic', toasts: [], presenting: false, exporting: false, dialog: null, editing: null, gesture: null })
  useDoc.getState().setDocument(dairy())
  useSim.getState().stop()
})
afterEach(() => {
  useSim.getState().stop()
  useUI.setState(startUi, true)
})

describe('a burst asked of a page in Basic', () => {
  it('sends one packet from each of two sources and says two, with nothing written and nothing said to the person', async () => {
    const before = useDoc.getState()
    expect(await burst()).toBe(`${DID.done}; 2 packets went on their way`)
    expect(onTheWay()).toBe(2)
    expect([useDoc.getState().doc, useDoc.getState().past, useDoc.getState().revision]).toEqual([before.doc, before.past, before.revision])
    expect(said()).toEqual([])
  })

  it('sends two more when it is asked again, and does not start the flow', async () => {
    await burst()
    expect(await burst()).toBe(`${DID.done}; 2 packets went on their way`)
    expect([onTheWay(), useSim.getState().playing]).toEqual([4, false])
  })

  it('sends from the selected shape alone, as the key of the person does', async () => {
    useUI.getState().select({ nodeIds: ['shed'], edgeIds: [] })
    expect(await burst()).toBe(`${DID.done}; 1 packet went on its way`)
    expect(onTheWay()).toBe(1)
  })

  it('answers the sentence of the page, never done, where nothing sends data', async () => {
    useDoc.getState().setDocument(docOf([{ id: 'churn', x: 0, label: 'Lone churn' }]))
    const answer = await burst()
    expect(said()).toHaveLength(1)
    expect(answer).toBe(refusedBecause(said()[0]))
    expect(onTheWay()).toBe(0)
  })

  it('answers a sentence of its own where the same words stand on the page already', async () => {
    useDoc.getState().setDocument(docOf([{ id: 'churn', x: 0, label: 'Lone churn' }]))
    await burst()
    expect(await burst()).toBe(refusedBecause(SEND_SAID.noPacket))
    expect(said()).toHaveLength(1)
  })

  it('answers the sentence of the limit where the drawing is at its packet limit', async () => {
    const doc = dairy()
    doc.settings.sim.maxPackets = 2
    useDoc.getState().setDocument(doc)
    expect(await burst()).toBe(`${DID.done}; 2 packets went on their way`)
    expect(await burst()).toBe(refusedBecause(packetLimitReached(2)))
    expect(onTheWay()).toBe(2)
  })

  it('is refused in AI factory with the sentence that stands there', async () => {
    useUI.setState({ appMode: 'factory' })
    expect(await burst()).toBe(refusedBecause(BASIC_ONLY))
    expect(onTheWay()).toBe(0)
  })

  it('is refused while a film or a picture of the stage is made', async () => {
    useUI.setState({ exporting: true })
    expect(await burst()).toBe(SEND_SAID.filming)
    expect(onTheWay()).toBe(0)
  })

  it('sends nothing while the person presents and while they record a take, and says why', async () => {
    useUI.setState({ presenting: true })
    expect(await burst()).toBe(SHOWN_SAID.presenting)
    useUI.setState({ presenting: false })
    useTake.setState({ phase: 'recording' })
    expect(await burst()).toBe(SHOWN_SAID.recording)
    useTake.setState({ phase: 'idle' })
    expect(onTheWay()).toBe(0)
  })

  it('is dropped under a busy hand and over a window, as it is obeyed', async () => {
    useUI.setState({ editing: { type: 'node', id: 'vat' } })
    expect(await burst()).toBe(`${DID.busy}. ${handBusySaid('typing')}`)
    useUI.setState({ editing: null })
    useUI.getState().openDialog('settings')
    expect(await burst()).toBe(WINDOW_STANDS_SAID)
    expect(onTheWay()).toBe(0)
  })

  it('is not understood beside a list of colours, which the server refuses before any page', async () => {
    expect(await ask({ type: 'flow', do: 'burst', only: [] })).not.toContain(DID.done)
    expect(onTheWay()).toBe(0)
  })
})

describe('the verbs of the flow that stood', () => {
  it('still say nothing to the person', async () => {
    for (const action of [{ type: 'flow', do: 'play' }, { type: 'flow', only: ['Goat shed'] }, { type: 'flow', do: 'pause' }, { type: 'flow', do: 'stop' }]) {
      expect(await ask(action)).toBe(DID.done)
    }
    expect(said()).toEqual([])
  })
})

describe('what the burst says', () => {
  it('is short', () => {
    expect([SEND_SAID.burst(1), SEND_SAID.burst(50)]).toEqual([`${DID.done}; 1 packet went on its way`, `${DID.done}; 50 packets went on their way`])
    expect(Math.max(SEND_SAID.filming.length, refusedBecause(SEND_SAID.noPacket).length)).toBeLessThan(200)
  })
})
