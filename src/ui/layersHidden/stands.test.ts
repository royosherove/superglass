import { describe, expect, it } from 'vitest'
import { sampleDocument } from '../../commands/defs/testkit'
import { layersListed } from './stands'

/* Whether the list "Layers hidden here" stands, and with which layers: the one answer that the list, the status bar and the chip of the simple UI read. */

const { layers } = sampleDocument()
const ids = layers.map((layer) => layer.id)
const SHOWN = { showUI: true, presenting: false, exporting: false }
const listed = (asideLayerIds: string[], ui: Partial<typeof SHOWN> = {}) => layersListed(layers, { ...SHOWN, ...ui, asideLayerIds }).map((layer) => layer.id)

describe('the layers of the list “Layers hidden here”', () => {
  it('are none while no layer is hidden here: the list does not stand', () => {
    expect(listed([])).toEqual([])
  })

  it('are the layers of the drawing that are hidden here, each once, the top layer first, whatever the order of the set', () => {
    expect(ids).toEqual(['base', 'mid', 'top'])
    expect(listed(['mid'])).toEqual(['mid'])
    expect(listed(['base', 'top'])).toEqual(['top', 'base'])
    expect(listed(['base', 'mid', 'top'])).toEqual(['top', 'mid', 'base'])
  })

  it('have no row for a layer that the drawing does not hold, and with such layers alone the list does not stand', () => {
    expect(listed(['gone', 'mid'])).toEqual(['mid'])
    expect(listed(['gone'])).toEqual([])
  })

  it('are none with the interface off, while someone presents, and while a picture or a film of the stage is made', () => {
    expect(listed(['mid'], { showUI: false })).toEqual([])
    expect(listed(['mid'], { presenting: true })).toEqual([])
    expect(listed(['mid'], { exporting: true })).toEqual([])
  })
})
