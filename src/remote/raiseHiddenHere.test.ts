// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { raiseStep } from '../commands/defs/layerRaise'
import { createDocument, createLayer } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { RAISE_SAID } from './raiseAsked'
import { applyAndTell } from './uiActions'

/*
 * A `raiseLayer` action for a layer that is hidden on the page, or that the drawing itself hides: the layer is
 * stepped as any other, and the answer ends with one clause that says where the layer itself is hidden.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** A beehive of three layers, bottom to top: Stand, Brood box and Honey super. */
function beehive(): ArchDocument {
  const doc = createDocument('Beehive')
  doc.layers[0] = { ...doc.layers[0], id: 'stand', name: 'Stand' }
  doc.groundLayerId = 'stand'
  doc.layers.push(createLayer('Brood box', 1, 'brood'), createLayer('Honey super', 2, 'super'))
  return doc
}

const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const step = (): number => raiseStep(useDoc.getState().doc.settings.layerSpacing)
const startUi = useUI.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  useDoc.getState().setDocument(beehive())
  useUI.setState({ viewMode: '3d', activeLayerId: 'stand', asideLayerIds: ['brood'], toasts: [], presenting: false, dialog: null, editing: null })
})
afterEach(() => useUI.setState(startUi, true))

describe('a raise of a layer that is hidden on the page', () => {
  it('steps the layer and ends with the clause that says it is hidden there', async () => {
    expect(await ask({ type: 'raiseLayer', do: 'raise', layer: 'brood' })).toBe(`${DID.done}; Brood box raised ${step()}; ${RAISE_SAID.hiddenHere}`)
    expect(useDoc.getState().layerGaps()).toEqual({ brood: step() })
    expect(useUI.getState().asideLayerIds).toEqual(['brood'])
  })

  it('says the same of a hidden layer that is let down', async () => {
    await ask({ type: 'raiseLayer', do: 'raise', layer: 'brood' })
    expect(await ask({ type: 'raiseLayer', do: 'letDown', layer: 'brood' })).toMatch(new RegExp(`^${DID.done}; .*; ${RAISE_SAID.hiddenHere}$`))
  })

  it('says nothing of it for a layer that shows, also over a hidden one', async () => {
    expect(await ask({ type: 'raiseLayer', do: 'raise', layer: 'super' })).toBe(`${DID.done}; Honey super raised ${step()}`)
  })

  it('adds nothing to a refusal or to a let down with nothing to do', async () => {
    expect(await ask({ type: 'raiseLayer', do: 'letDown', layer: 'brood' })).not.toContain(RAISE_SAID.hiddenHere)
    useUI.setState({ asideLayerIds: ['stand'] })
    expect(await ask({ type: 'raiseLayer', do: 'raise', layer: 'stand' })).not.toContain(RAISE_SAID.hiddenHere)
  })

  it('says in a clause of its own that the drawing hides the layer, also on a page that hides it too', async () => {
    const doc = beehive()
    doc.layers[2] = { ...doc.layers[2], visible: false }
    useDoc.getState().setDocument(doc)
    expect(await ask({ type: 'raiseLayer', do: 'raise', layer: 'super' })).toBe(`${DID.done}; Honey super raised ${step()}; ${RAISE_SAID.hiddenByDrawing}`)
    useUI.setState({ asideLayerIds: ['super'] })
    expect(await ask({ type: 'raiseLayer', do: 'raise', layer: 'super' })).toMatch(new RegExp(`^${DID.done}; .*; ${RAISE_SAID.hiddenByDrawing}$`))
    expect(RAISE_SAID.hiddenByDrawing).toBe('the drawing itself hides the layer')
  })

  it('keeps the clause in everyday words and the whole answer short', async () => {
    expect(RAISE_SAID.hiddenHere).toBe('the layer itself is hidden on this page')
    expect((await ask({ type: 'raiseLayer', do: 'raise', layer: 'brood' })).length).toBeLessThan(80)
  })
})
