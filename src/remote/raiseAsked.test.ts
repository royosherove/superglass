// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, HELD_PRESENTING, refusedBecause } from '../api/view'
import { registerEveryCommand } from '../commands/defs/everyCommand'
import { LET_LAYER_DOWN, PUT_ALL_LAYERS_BACK, RAISE_LAYER, raiseStep } from '../commands/defs/layerRaise'
import { ONE_LAYER, SWITCH_TO_3D } from '../commands/defs/reasons'
import { commandUnavailable } from '../commands/meta'
import { runCommand } from '../commands/registry'
import { createDocument, createLayer } from '../model/defaults'
import { layerElevation } from '../model/layers'
import { GAP_MAX } from '../model/stageGaps'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { RAISE_SAID } from './raiseAsked'
import { applyAndTell } from './uiActions'
import { hideLayersAsPerson, setLayersAside } from './viewReach'

/*
 * A `raiseLayer` action obeyed on a page, over the real registry of commands and the real stores: the room
 * under the layers, what the answer says of it, and what stays as it was. Counts, and no clock.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('../commands/defs/standIns')).persistenceStandIn() }))
vi.mock('../samples', async () => (await import('../persistence/testing/app')).fakeSamplesModule())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/** An aquarium of three layers, bottom to top: Gravel, Water and Lid. */
function aquarium(): ArchDocument {
  const doc = createDocument('Aquarium')
  doc.layers[0] = { ...doc.layers[0], id: 'gravel', name: 'Gravel' }
  doc.groundLayerId = 'gravel'
  doc.layers.push(createLayer('Water', 1, 'water'), createLayer('Lid', 2, 'lid'))
  return doc
}

const store = () => useDoc.getState()
const room = (): Record<string, number> => ({ ...store().layerGaps() })
const height = (layer: string): number => layerElevation(store().doc, layer)
const step = (): number => raiseStep(store().doc.settings.layerSpacing)
/** What the page answers to one action. */
const ask = async (action: object): Promise<string> => (await applyAndTell([action]))[0].did
const raise = (layer: unknown): Promise<string> => ask({ type: 'raiseLayer', do: 'raise', layer })
const letDown = (layer: unknown): Promise<string> => ask({ type: 'raiseLayer', do: 'letDown', layer })
const putAllBack = (): Promise<string> => ask({ type: 'raiseLayer', do: 'putAllBack' })
/** What a refusal leaves as it was: the room, the revision, the steps of Undo and the layer in hand. */
const kept = (): unknown => [room(), store().revision, store().past.length, store().doc, useUI.getState().activeLayerId]

const startUi = useUI.getState()

beforeAll(() => registerEveryCommand())
beforeEach(() => {
  store().setDocument(aquarium())
  useUI.setState({ viewMode: '3d', activeLayerId: 'gravel', asideLayerIds: [], toasts: [], presenting: false, dialog: null, editing: null })
})
afterEach(() => useUI.setState(startUi, true))

describe('a layer raised by an action', () => {
  it('lays one step of room under the middle layer, lifts the layer above by the same, and says the name and the number', async () => {
    const [water, lid] = [height('water'), height('lid')]
    expect(await raise('water')).toBe(`${DID.done}; Water raised ${Math.round(step())}`)
    expect(room()).toEqual({ water: step() })
    expect(height('water') - water).toBeCloseTo(step(), 9)
    expect(height('lid') - lid).toBeCloseTo(step(), 9)
    expect(height('gravel')).toBe(0)
  })

  it('goes a step higher each time until it is as high as it goes, and is refused there in the words of the command', async () => {
    const answers: string[] = []
    for (let i = 0; i < 200 && !answers.at(-1)?.startsWith(DID.refused); i++) {
      answers.push(await raise('water'))
      expect(room().water).toBeLessThanOrEqual(GAP_MAX)
    }
    const steps = Math.ceil(GAP_MAX / step())
    expect(answers).toHaveLength(steps + 1)
    expect(answers.slice(0, steps).every((answer) => answer.startsWith(`${DID.done}; Water raised `))).toBe(true)
    expect(answers[steps - 1]).toBe(`${DID.done}; Water raised ${GAP_MAX}`)
    expect(answers[steps]).toBe(refusedBecause('This layer is as high as it goes'))
    expect(room().water).toBe(GAP_MAX)
  })

  it('comes down as many steps, is down again, and then there is nothing to do', async () => {
    await raise('water')
    await raise('water')
    expect(await letDown('water')).toBe(`${DID.done}; Water raised ${Math.round(step())}`)
    expect(await letDown('water')).toBe(`${DID.done}; Water is down again`)
    expect(room()).toEqual({})
    const before = kept()
    expect(await letDown('water')).toBe(`${DID.nothing}; This layer is not raised`)
    expect(kept()).toEqual(before)
  })

  it('never takes the layer in hand: a layer that is not in hand is raised, and the one in hand stays', async () => {
    useUI.setState({ activeLayerId: 'gravel' })
    expect(await raise('lid')).toBe(`${DID.done}; Lid raised ${Math.round(step())}`)
    expect(useUI.getState().activeLayerId).toBe('gravel')
    expect(await letDown('lid')).toBe(`${DID.done}; Lid is down again`)
    expect(useUI.getState().activeLayerId).toBe('gravel')
  })

  it('writes nothing into the drawing and makes no step of Undo', async () => {
    const [doc, steps, dirty] = [store().doc, store().past.length, store().dirty]
    await raise('water')
    await letDown('water')
    await raise('lid')
    await putAllBack()
    expect(store().doc).toEqual(doc)
    expect(store().past).toHaveLength(steps)
    expect(store().dirty).toBe(dirty)
  })

  it('says what the two keys of the person say, and the keys do what they did after it', async () => {
    await raise('water')
    useUI.setState({ activeLayerId: 'water' })
    expect(runCommand(RAISE_LAYER)).toBe(true)
    expect(room()).toEqual({ water: 2 * step() })
    expect(runCommand(LET_LAYER_DOWN)).toBe(true)
    expect(await letDown('water')).toBe(`${DID.done}; Water is down again`)
    expect(commandUnavailable(LET_LAYER_DOWN)).toBe('This layer is not raised')
  })
})

describe('a raise that is refused', () => {
  it.each<[string, () => void, string, string]>([
    ['the bottom layer', () => {}, 'gravel', 'The bottom layer stays where it is. Raise a layer above it'],
    ['a drawing of one layer', () => store().setDocument({ ...aquarium(), layers: aquarium().layers.slice(0, 1) }), 'gravel', ONE_LAYER],
    ['the flat view', () => useUI.setState({ viewMode: '2d' }), 'water', SWITCH_TO_3D],
  ])('%s: the reason of the greyed command, and nothing moves', async (_name, lay, layer, why) => {
    lay()
    const before = kept()
    expect(await raise(layer)).toBe(refusedBecause(why))
    expect(kept()).toEqual(before)
  })

  it('where the layers lie together: one sentence that names the operation, and nothing is spread', async () => {
    store().apply((draft) => void (draft.settings.layerSpacing = 0), { history: false })
    const before = kept()
    expect(await raise('water')).toBe(RAISE_SAID.lieTogether)
    expect(RAISE_SAID.lieTogether).toMatch(/^refused: The layers lie together .*"setSettings".*"layerSpacing"/)
    expect(kept()).toEqual(before)
    expect(store().doc.settings.layerSpacing).toBe(0)
  })

  it('a layer that rests on a raised layer beneath it is not let down: the sentence of the command names both', async () => {
    await raise('water')
    const before = kept()
    expect(await letDown('lid')).toBe(refusedBecause('\u201cLid\u201d rests on \u201cWater\u201d. Let that layer down'))
    expect(kept()).toEqual(before)
  })

  it.each<[string, object]>([
    ['a verb in capitals', { type: 'raiseLayer', do: 'RAISE', layer: 'water' }],
    ['no verb', { type: 'raiseLayer', layer: 'water' }],
    ['a layer that the drawing does not have', { type: 'raiseLayer', do: 'raise', layer: 'Water' }],
    ['a list of layers', { type: 'raiseLayer', do: 'raise', layer: ['water', 'lid'] }],
    ['no layer', { type: 'raiseLayer', do: 'letDown' }],
    ['putAllBack with a layer', { type: 'raiseLayer', do: 'putAllBack', layer: 'water' }],
  ])('%s, handed to the page as it is, is not understood and changes nothing', async (_name, action) => {
    await raise('lid')
    const before = kept()
    expect(await applyAndTell([action])).toEqual([{ understood: false, did: 'not understood' }])
    expect(kept()).toEqual(before)
  })

  it('is held back while the person presents, and done all the same with evenPresenting', async () => {
    useUI.setState({ presenting: true })
    const before = kept()
    expect(await raise('water')).toBe(HELD_PRESENTING)
    expect(await putAllBack()).toBe(HELD_PRESENTING)
    expect(kept()).toEqual(before)
    expect(await ask({ type: 'raiseLayer', do: 'raise', layer: 'water', evenPresenting: true })).toBe(`${DID.done}; Water raised ${Math.round(step())}`)
  })
})

describe('all layers put back by an action', () => {
  it('lets two raised layers down, brings back the layers hidden on the page, and says whose hiding it ended', async () => {
    const lost = createLayer('Lamp', 3, 'lamp')
    store().setDocument({ ...aquarium(), layers: [...aquarium().layers, lost] })
    await raise('water')
    await raise('lid')
    hideLayersAsPerson(['lid'])
    setLayersAside(['lid', 'lamp'])
    expect(await putAllBack()).toBe(`${DID.done}; 2 raised layers came down; "Lamp" is back on the screen; "Lid" is back: the person had hidden it`)
    expect(room()).toEqual({})
    expect(useUI.getState().asideLayerIds).toEqual([])
  })

  it('counts one raised layer as one', async () => {
    await raise('water')
    expect(await putAllBack()).toBe(`${DID.done}; 1 raised layer came down`)
  })

  it('has nothing to do where no layer is raised or hidden, in the sentence of the greyed command', async () => {
    const before = kept()
    expect(await putAllBack()).toBe(`${DID.nothing}; ${commandUnavailable(PUT_ALL_LAYERS_BACK)}`)
    expect(commandUnavailable(PUT_ALL_LAYERS_BACK)).toBe('No layer is raised or hidden here')
    expect(kept()).toEqual(before)
  })
})
