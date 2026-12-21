import { describe, expect, it } from 'vitest'
import { layersNamed } from '../../model/testing/storeyStack'
import { cutIn } from '../../scene/stage/sheets/layerCut'
import { LIMITS } from '../../model/validate'
import { statusHint } from '../chrome/hints'
import type { HintContext } from '../chrome/hints'
import { keyNames } from '../chrome/keyNames'
import { aboveCutMessage, cutSentence, cutShowing, onlyShowing, pinLabel, rowSummary } from './layerMath'

describe('the sentences of a cut at a layer that shares its storey', () => {
  it('say the one layer beside it by its name, in short words: the layer in hand, the layer beside, the layers beneath, then the way out', () => {
    expect(cutSentence({ name: 'Yard', beneath: 3, held: false, mates: ['Barn'] })).toBe('Showing Yard, Barn and the 3 layers beneath. Esc shows everything.')
    expect(cutSentence({ name: 'Yard', beneath: 1, held: true, mates: ['Barn'] })).toBe('Showing Yard, Barn and the layer beneath. Let go to show everything.')
    expect(cutSentence({ name: 'Yard', beneath: 0, held: false, mates: ['Barn'] })).toBe('Showing Yard and Barn. Esc shows everything.')
  })

  it('count several layers beside it, never a list of names', () => {
    expect(cutShowing('Yard', 2, false, ['Barn', 'Shed'])).toBe('Showing Yard, 2 layers beside it and 2 beneath')
    expect(cutShowing('Yard', 0, false, ['Barn', 'Shed', 'Mill'])).toBe('Showing Yard and 3 layers beside it')
  })

  it('say what is on the stage where the layer of the cut is hidden and a layer beside it shows', () => {
    expect(cutShowing('Yard', 3, true, ['Barn'])).toBe('Yard is hidden: showing Barn and the 3 layers beneath')
    expect(cutShowing('Yard', 1, true, ['Barn', 'Shed'])).toBe('Yard is hidden: showing 2 layers beside it and 1 beneath')
    expect(cutShowing('Yard', 0, true, ['Barn'])).toBe('Yard is hidden: showing Barn')
  })

  it('cut a long name in the name and never in the way out: with names at the bound of a layer name the pinned sentence has 74 letters at the most', () => {
    const long = (letter: string) => `${letter}${'o'.repeat(LIMITS.name - 1)}`
    const way = ' Esc shows everything.'
    for (const beneath of [0, 1, 7, 240]) {
      for (const mates of [[long('B')], ['Barn'], [long('B'), long('S')]]) {
        for (const name of [long('Y'), 'Yard']) {
          const said = cutSentence({ name, beneath, held: false, mates })
          expect(said.length, said).toBeLessThanOrEqual(74)
          expect(said.endsWith(way), said).toBe(true)
          const hidden = cutSentence({ name, beneath, held: false, hidden: true, mates })
          expect(hidden.length, hidden).toBeLessThanOrEqual(84)
          expect(hidden.endsWith(way), hidden).toBe(true)
        }
      }
    }
    expect(cutSentence({ name: long('Y'), beneath: 3, held: false, mates: [long('B')] })).toBe(`Showing Y${'o'.repeat(6)}…, B${'o'.repeat(6)}… and the 3 layers beneath. Esc shows everything.`)
    // A short name leaves its room to the long one, and a name that fits is said whole.
    expect(cutSentence({ name: 'Yard', beneath: 3, held: false, mates: [long('B')] })).toBe(`Showing Yard, B${'o'.repeat(10)}… and the 3 layers beneath. Esc shows everything.`)
    expect(cutSentence({ name: 'Services', beneath: 1, held: false, mates: ['Services 2'] })).toBe('Showing Services, Services 2 and the layer beneath. Esc shows everything.')
  })

  it('are the sentences of a layer alone on its storey where none beside it shows', () => {
    expect(cutSentence({ name: 'Yard', beneath: 3, held: false, mates: [] })).toBe(cutSentence({ name: 'Yard', beneath: 3, held: false }))
    expect(cutShowing('Yard', 0, false, [])).toBe('Showing Yard alone')
    expect(cutShowing('Yard', 2, true, [])).toBe('Showing the 2 layers beneath Yard, which is hidden')
    expect(pinLabel('Yard', true, [])).toBe(pinLabel('Yard', true))
    expect(aboveCutMessage('Loft', 'Yard', [])).toBe(aboveCutMessage('Loft', 'Yard'))
    expect(rowSummary('Yard', 2, { cut: 'at', cutMates: [] })).toBe(rowSummary('Yard', 2, { cut: 'at' }))
  })

  it('the pin, the refusal of a row above and the row of the layer say the layers beside it too', () => {
    expect(pinLabel('Yard', true, ['Barn'])).toBe('Let go here to keep showing only Yard with Barn on the same floor and the layers beneath them')
    expect(pinLabel('Yard', false, ['Barn', 'Shed'])).toBe(
      'Only Yard with Barn and 1 other on the same floor and the layers beneath them are showing. Click to show every layer',
    )
    expect(aboveCutMessage('Loft', 'Yard', ['Barn'])).toBe(
      'Loft is not showing: only Yard with Barn on the same floor and the layers beneath them are. Hold its row to look at it, or press Esc to show everything.',
    )
    expect(onlyShowing('Yard')).toBe('only Yard and the layers beneath it are')
    expect(onlyShowing('Yard', ['Barn', 'Shed'])).toBe('only Yard with Barn and 1 other on the same floor and the layers beneath them are')
    expect(rowSummary('Yard', 2, { cut: 'at', cutMates: ['Barn'] })).toBe('Yard, 2 shapes, only this layer with Barn on the same floor and those beneath them are showing')
  })

  it('reach the status bar from where the cut stands, with no word of the caller', () => {
    const layers = layersNamed('cellar', 'yard', 'barn+', 'loft')
    const cut = cutIn({ layerCutId: 'barn', layerCutHeldId: null }, { layers })
    const stage: HintContext = { tool: 'select', gesture: null, viewMode: '3d', editing: false, placing: null, selection: { nodes: 0, edges: 0 }, empty: false, keys: keyNames(false), cut }
    expect(statusHint(stage)).toBe('Showing barn, yard and the layer beneath. Esc shows everything.')
    layers[2].visible = false
    expect(cutSentence(cutIn({ layerCutId: 'barn', layerCutHeldId: null }, { layers })!)).toBe('barn is hidden: showing yard and the layer beneath. Esc shows everything.')
  })
})
