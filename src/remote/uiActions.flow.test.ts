import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The data flow reads routes through the real router; straight ones stand in so that the rows hold the flow alone.
vi.mock('../geometry/routing', async (original) => {
  const { straightRoutes } = await import('../sim/testkit')
  return { ...(await original<typeof import('../geometry/routing')>()), getRoutes: straightRoutes }
})

import { DID } from '../api/view'
import { flowLines } from '../sim/flowLines'
import { syncFlowTopology } from '../sim/runtime'
import { showAll, showOnly, useShownAlone } from '../sim/shownAlone'
import { advanceFlow, BASIC_ONLY, PLAY_FIRST, useSim } from '../sim/simStore'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyAndTell, applyUiAction, currentViewState } from './uiActions'

/**
 * The action `flow` on a page: an agent plays, pauses and stops the data flow of Basic and shows some of its
 * sources alone through the state that the list of colours writes, and a refusal changes nothing.
 */

/** A and B each send to C: two starting points, so data flows in two colours. */
const twoStarts = () =>
  docOf(
    [
      { id: 'a', x: 0, label: 'Alpha\n[Person]', sim: { rate: 4 } },
      { id: 'b', x: 0, z: 240, label: 'Beta', sim: { rate: 3 } },
      { id: 'c', x: 240, label: 'Store' },
    ],
    [
      { id: 'ac', source: 'a', target: 'c' },
      { id: 'bc', source: 'b', target: 'c' },
    ],
  )

/** The colour of the line of a shape while data flows. */
const colourOf = (id: string) => flowLines(useDoc.getState().doc.nodes, syncFlowTopology(), true).lines.find((line) => line.shapeId === id)?.color

const did = async (action: Record<string, unknown>): Promise<string> => (await applyAndTell([action]))[0].did
const picked = () => useShownAlone.getState().picked
const frames = (seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) advanceFlow(1 / 60, true)
}

const startUi = useUI.getState()

beforeEach(() => {
  useUI.setState({ appMode: 'basic', toasts: [] })
  useDoc.getState().setDocument(twoStarts())
  useSim.getState().stop()
})

afterEach(() => {
  useSim.getState().stop()
  useUI.setState(startUi, true)
})

describe('an agent plays the data flow of Basic and shows sources alone', () => {
  it('plays it and shows one source alone through the state of the list of colours, and writes nothing into the drawing', async () => {
    const before = useDoc.getState()
    expect(await did({ type: 'flow', do: 'play', only: ['Alpha [Person]'] })).toBe(DID.done)
    expect(useSim.getState().playing).toBe(true)
    expect(picked()).toEqual([colourOf('a')])
    expect(currentViewState().flow).toEqual({ state: 'playing', only: ['Alpha [Person]'] })
    expect(useDoc.getState().doc).toBe(before.doc)
    expect(useDoc.getState().past).toBe(before.past)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('names a source by the id of its shape, several sources as several colours, and none as every colour', async () => {
    await did({ type: 'flow', do: 'play' })
    expect(await did({ type: 'flow', only: ['b', 'ALPHA   [person]'] })).toBe(DID.done)
    expect(picked()).toEqual([colourOf('b'), colourOf('a')])
    expect(currentViewState().flow?.only).toEqual(['Alpha [Person]', 'Beta'])
    expect(await did({ type: 'flow', only: [] })).toBe(DID.done)
    expect(picked()).toEqual([])
  })

  it('shows exactly what it names, whatever a person had picked', async () => {
    await did({ type: 'flow', do: 'play' })
    showOnly(colourOf('a') ?? '')
    await did({ type: 'flow', only: ['Alpha [Person]'] })
    expect(picked()).toEqual([colourOf('a')])
    await did({ type: 'flow', only: ['Beta'] })
    expect(picked()).toEqual([colourOf('b')])
  })

  it('pauses and stops as the bar does: a pause keeps what is shown alone, Stop ends it', async () => {
    await did({ type: 'flow', do: 'play', only: ['Beta'] })
    frames(1)
    expect(await did({ type: 'flow', do: 'pause' })).toBe(DID.done)
    expect(currentViewState().flow).toEqual({ state: 'paused', only: ['Beta'] })
    expect(await did({ type: 'flow', do: 'stop' })).toBe(DID.done)
    expect(currentViewState().flow).toEqual({ state: 'stopped', only: [] })
  })

  it('says nothing to do where nothing of the flow changed', async () => {
    await did({ type: 'flow', do: 'play', only: ['Beta'] })
    expect(await did({ type: 'flow', do: 'play', only: ['beta'] })).toBe(DID.nothing)
    expect(await did({ type: 'flow', do: 'pause' })).toBe(DID.done)
    expect(await did({ type: 'flow', do: 'pause' })).toBe(DID.nothing)
  })
})

describe('a refusal of the action changes nothing and puts nothing on the screen', () => {
  it('refuses a name that matches no row of the legend, names it back with the rows that there are, and does nothing of the action', async () => {
    await did({ type: 'flow', do: 'play', only: ['Beta'] })
    expect(await did({ type: 'flow', do: 'pause', only: ['Alpha', 'Beta'] })).toBe(
      'refused: The data flow legend has no row named "Alpha". Rows: "Alpha [Person]", "Beta". Did you mean "Alpha [Person]"?',
    )
    expect(useSim.getState().playing).toBe(true)
    expect(picked()).toEqual([colourOf('b')])
    expect(useUI.getState().toasts).toEqual([])
  })

  it('refuses names while the flow is stopped and the action does not play it, and a play with a name that matches no row plays nothing', async () => {
    expect(await did({ type: 'flow', only: ['Beta'] })).toBe(`refused: ${PLAY_FIRST}`)
    expect(await did({ type: 'flow', do: 'pause', only: ['Beta'] })).toBe(`refused: ${PLAY_FIRST}`)
    expect(await did({ type: 'flow', do: 'play', only: ['Gamma'] })).toMatch(/^refused: The data flow legend has no row named "Gamma"\./)
    expect(useSim.getState().playing).toBe(false)
    expect(picked()).toEqual([])
    // An empty list while the flow is stopped shows every colour, as it is.
    expect(await did({ type: 'flow', only: [] })).toBe(DID.nothing)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('refuses a play of a drawing that has nothing to play with the sentence of the bar, and shows no message', async () => {
    useDoc.getState().setDocument(docOf([{ id: 'a', x: 0, label: 'Alone' }]))
    expect(await did({ type: 'flow', do: 'play' })).toMatch(/^refused: \S/)
    expect(useSim.getState().playing).toBe(false)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('changes nothing in AI factory and answers the sentence that the data flow has there; the page says nothing of its flow', async () => {
    useUI.setState({ appMode: 'factory' })
    expect(await did({ type: 'flow', do: 'play', only: ['Beta'] })).toBe(`refused: ${BASIC_ONLY}`)
    expect(useSim.getState().playing).toBe(false)
    expect(currentViewState()).not.toHaveProperty('flow')
    expect(useUI.getState().toasts).toEqual([])
  })

  it('does not understand a verb that is none, a list that is none and an action with neither', async () => {
    expect(await applyUiAction({ type: 'flow', do: 'fly' })).toBe(false)
    expect(await applyUiAction({ type: 'flow', only: 'Beta' })).toBe(false)
    expect(await applyUiAction({ type: 'flow' })).toBe(false)
    expect(useSim.getState().playing).toBe(false)
  })

  it('is obeyed while the person presents', async () => {
    useUI.setState({ presenting: true })
    expect(await did({ type: 'flow', do: 'play', only: ['Beta'] })).toBe(DID.done)
    expect(picked()).toEqual([colourOf('b')])
    showAll()
  })
})
