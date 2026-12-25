import { describe, expect, it } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import { createLayer } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { resolveUiActions, UiActionError } from './view'

/**
 * A `raiseLayer` action that names a layer by a name that more than one layer bears: it is refused with the
 * ids of those layers. Every other reader of a layer takes what it took.
 */

/** A bakery, bottom first: a cellar, then as many floors as `names` says. */
function bakery(names: readonly string[]): ArchDocument {
  const doc = factoryDoc([{ id: 'oven', label: 'Oven' }, { id: 'rack', label: 'Cooling rack' }], [{ id: 'ovenToRack', from: 'oven', to: 'rack' }])
  doc.layers[0] = { ...doc.layers[0], id: 'cellar', name: 'Flour cellar' }
  doc.groundLayerId = 'cellar'
  for (const shape of Object.values(doc.nodes)) shape.layerId = 'cellar'
  names.forEach((name, at) => doc.layers.push(createLayer(name, at + 1, `floor${at + 1}`)))
  return doc
}

/** Two floors that are both called Ovens, under a counter. */
const TWO_OVENS = ['Ovens', 'Ovens', 'Counter'] as const

function read(action: unknown, doc: ArchDocument = bakery(TWO_OVENS)): unknown {
  return resolveUiActions(doc, action)[0]
}

function refused(action: unknown, doc: ArchDocument = bakery(TWO_OVENS)): string {
  try {
    resolveUiActions(doc, action)
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

const letters = (code: number, count: number): string => String.fromCharCode(code).repeat(count)

describe('a raiseLayer action by a name that two layers bear', () => {
  it.each(['raise', 'letDown'] as const)('%s is refused in one sentence with the count and the ids, top first', (verb) => {
    const said = refused({ type: 'raiseLayer', do: verb, layer: 'Ovens' })
    expect(said).toContain('"layer" "Ovens" is ambiguous: 2 layers')
    expect(said).toContain('have that name (top first: floor2, floor1). Use the id of the layer that is meant.')
    expect(said.split('\n')).toHaveLength(1)
  })

  it('forgives capitals and blanks before it counts', () => {
    expect(refused({ type: 'raiseLayer', do: 'raise', layer: '  oVENS ' })).toContain('is ambiguous: 2 layers')
  })

  it('names eight ids at the most and then how many more', () => {
    const said = refused({ type: 'raiseLayer', do: 'raise', layer: 'Shelf' }, bakery(Array.from({ length: 11 }, () => 'Shelf')))
    expect(said).toContain('11 layers')
    expect(said).toContain('(top first: floor11, floor10, floor9, floor8, floor7, floor6, floor5, floor4 and 3 more)')
  })

  it('writes the name out and cuts it', () => {
    const name = `${letters(0x1b, 1)}[2J${letters(0x202e, 1)}${letters(0x71, 3000)}`
    const said = refused({ type: 'raiseLayer', do: 'raise', layer: name }, bakery([name, name]))
    expect(said).toContain('\\u001b[2J\\u202e')
    expect([...said].filter((mark) => mark.charCodeAt(0) < 0x20 || mark.charCodeAt(0) === 0x202e)).toEqual([])
    expect(said.length).toBeLessThan(260)
  })

  it('stays under the longest refusal of a layer with eight ids of twenty letters and a name of sixty', () => {
    const doc = bakery(Array.from({ length: 8 }, () => letters(0x6d, 60)))
    doc.layers.slice(1).forEach((layer, at) => { layer.id = `${letters(0x61 + at, 19)}${at}` })
    const said = refused({ type: 'raiseLayer', do: 'raise', layer: letters(0x6d, 60) }, doc)
    expect(said).toContain('is ambiguous: 8 layers')
    expect(said.length).toBeLessThan(463)
  })
})

describe('what the reader of a layer takes as before', () => {
  it('a name that one layer bears, in capitals and with blanks', () => {
    expect(read({ type: 'raiseLayer', do: 'raise', layer: ' COUNTER ' })).toEqual({ type: 'raiseLayer', do: 'raise', layer: 'floor3' })
  })

  it('a reference that is the id of one layer and the name of two others is the layer of the id', () => {
    const doc = bakery(['floor1', 'floor1', 'Counter'])
    doc.layers[1].name = 'Proving room'
    expect(read({ type: 'raiseLayer', do: 'raise', layer: 'floor1' }, doc)).toEqual({ type: 'raiseLayer', do: 'raise', layer: 'floor1' })
  })

  it('putAllBack names no layer and is taken on a drawing with two layers of one name', () => {
    expect(read({ type: 'raiseLayer', do: 'putAllBack' })).toEqual({ type: 'raiseLayer', do: 'putAllBack' })
  })

  it('focusLayers with layers, hide and show takes the first layer of the name', () => {
    expect(read({ type: 'focusLayers', layers: ['Ovens'] })).toMatchObject({ type: 'focusLayers', layers: ['floor1'] })
    expect(read({ type: 'focusLayers', hide: ['Ovens'] })).toMatchObject({ type: 'focusLayers', hide: ['floor1'] })
    expect(read({ type: 'focusLayers', show: ['Ovens'] })).toMatchObject({ type: 'focusLayers', show: ['floor1'] })
  })

  it('a view with layers takes the first layer of the name', () => {
    expect(read({ type: 'view', layers: ['Ovens'] })).toMatchObject({ type: 'view', layers: ['floor1'] })
  })
})
