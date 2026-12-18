import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import type { FlowFade } from './flowFade'
import { createLayerWatch, layerFlowFade, layerPacketFade, watchLayers } from './layerFade'

/** What a frame of the flow asks the interface: a count that the reader of "faint" may not raise. */

afterEach(() => vi.restoreAllMocks())

describe('a frame of the flow', () => {
  it('asks the interface once for a packet, once for a counter and once a layer for the watch', () => {
    const doc = createDocument('Reads')
    const layerId = doc.layers[0].id
    const out: FlowFade = { strength: 1, scale: 1 }
    const asked = vi.spyOn(useUI, 'getState')
    layerPacketFade(layerId, out)
    expect(asked).toHaveBeenCalledTimes(1)
    layerFlowFade(layerId, out)
    expect(asked).toHaveBeenCalledTimes(2)
    watchLayers(doc, createLayerWatch())
    expect(asked).toHaveBeenCalledTimes(2 + doc.layers.length)
  })
})
