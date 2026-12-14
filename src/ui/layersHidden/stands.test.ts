import { describe, expect, it } from 'vitest'
import { sampleDocument } from '../../commands/defs/testkit'
import { layersListed, listEndsWithPutBack, raisedToPutBack } from './stands'

/*
 * Whether the list "Layers hidden here" stands, and with which layers: the one answer that the list, the status bar
 * and the chip of the simple UI read. And whether the one button stands in its place, and for which raised layers,
 * and whether the list ends with the row that puts every layer back.
 */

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

describe('the raised layers that the one button puts back', () => {
  const IN_3D = { ...SHOWN, viewMode: '3d' as const }
  const raised = (room: Record<string, number>, asideLayerIds: string[] = [], ui: Partial<typeof IN_3D> | { viewMode: '2d' } = {}) =>
    raisedToPutBack(layers, room, { ...IN_3D, ...ui, asideLayerIds }).map((layer) => `${layer.name} ${layer.room}`)

  it('are none while no layer is raised: the button does not stand', () => {
    expect(raised({})).toEqual([])
    expect(raised({ mid: 0 })).toEqual([])
  })

  it('are the layers with room of their own under them, bottom to top; a layer that only rides on a raised one is none', () => {
    expect(raised({ mid: 120 })).toEqual(['Mid 120'])
    expect(raised({ top: 60, mid: 120 })).toEqual(['Mid 120', 'Top 60'])
  })

  it('are none while a layer of the drawing is hidden here: the list stands in that place; a hidden layer that the drawing does not hold takes nothing', () => {
    expect(raised({ mid: 120 }, ['top'])).toEqual([])
    expect(raised({ mid: 120 }, ['mid'])).toEqual([])
    expect(raised({ mid: 120 }, ['gone'])).toEqual(['Mid 120'])
  })

  it('are none in the flat view, with the interface off, while someone presents, and while a picture or a film of the stage is made', () => {
    expect(raised({ mid: 120 }, [], { viewMode: '2d' })).toEqual([])
    expect(raised({ mid: 120 }, [], { showUI: false })).toEqual([])
    expect(raised({ mid: 120 }, [], { presenting: true })).toEqual([])
    expect(raised({ mid: 120 }, [], { exporting: true })).toEqual([])
  })
})

describe('whether the list ends with the row that puts every layer back', () => {
  const ends = (room: Record<string, number>, asideLayerIds: string[], ui: Partial<typeof SHOWN> = {}) => listEndsWithPutBack(layers, room, { ...SHOWN, ...ui, asideLayerIds })

  it('does while a layer of the drawing is hidden here and a layer has room of its own, whichever layers they are', () => {
    expect(ends({ mid: 120 }, ['top'])).toBe(true)
    expect(ends({ mid: 120 }, ['mid'])).toBe(true)
    expect(ends({ top: 60, mid: 120 }, ['base'])).toBe(true)
  })

  it('does not while no layer is raised: the list is the rows of its layers', () => {
    expect(ends({}, ['top'])).toBe(false)
    expect(ends({ mid: 0 }, ['top'])).toBe(false)
  })

  it('does not while the list does not stand: no layer of the drawing is hidden here, the interface is off, someone presents, or a picture or a film of the stage is made', () => {
    expect(ends({ mid: 120 }, [])).toBe(false)
    expect(ends({ mid: 120 }, ['gone'])).toBe(false)
    expect(ends({ mid: 120 }, ['top'], { showUI: false })).toBe(false)
    expect(ends({ mid: 120 }, ['top'], { presenting: true })).toBe(false)
    expect(ends({ mid: 120 }, ['top'], { exporting: true })).toBe(false)
  })
})
