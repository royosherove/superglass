import { describe, expect, it } from 'vitest'
import type { Selection } from '../model/types'
import { canvasToolsFilmed, canvasToolsHidden, selectionDrawn } from './canvasToolsHidden'
import { useUI } from './uiStore'

describe('the tools of the canvas', () => {
  it.each([
    ['no capture runs', { exporting: false, filmShowsTools: false }, false],
    ['a capture runs and nothing asked for them', { exporting: true, filmShowsTools: false }, true],
    ['a capture runs for a film that asked for them', { exporting: true, filmShowsTools: true }, false],
    ['a film asked for them and no capture runs', { exporting: false, filmShowsTools: true }, false],
  ])('are hidden or not where %s', (_, ui, hidden) => {
    expect(canvasToolsHidden(ui)).toBe(hidden)
  })

  it.each([
    ['no capture runs', { exporting: false, filmShowsTools: false }, false],
    ['a capture runs and nothing asked for them', { exporting: true, filmShowsTools: false }, false],
    ['a capture runs for a film that asked for them', { exporting: true, filmShowsTools: true }, true],
    ['a film asked for them and no capture runs', { exporting: false, filmShowsTools: true }, false],
  ])('are drawn for a film, not for a person, only where %s', (_, ui, filmed) => {
    expect(canvasToolsFilmed(ui)).toBe(filmed)
  })

  it('finds no film that asked for them in a store at rest', () => {
    expect(useUI.getInitialState().filmShowsTools).toBe(false)
    expect(canvasToolsHidden(useUI.getInitialState())).toBe(false)
  })
})

describe('the selection that the canvas draws', () => {
  const person: Selection = { nodeIds: ['vat', 'mill', 'oven', 'rack', 'sieve'], edgeIds: ['pipe'] }
  const laid: Selection = { nodeIds: ['mill'], edgeIds: [] }
  const flags = { exporting: false, filmShowsTools: false, filmSelection: null, selection: person }

  it('is that of the person at work, the very object, whatever a film left laid', () => {
    expect(selectionDrawn(flags)).toBe(person)
    expect(selectionDrawn({ ...flags, filmShowsTools: true, filmSelection: laid })).toBe(person)
  })

  it.each([
    ['a picture or a clip', { exporting: true, filmShowsTools: false, filmSelection: null }],
    ['a capture that did not ask, though a selection lies laid', { exporting: true, filmShowsTools: false, filmSelection: laid }],
    ['the film that asked and laid nothing', { exporting: true, filmShowsTools: true, filmSelection: null }],
  ])('is nothing in %s, though the person holds five shapes', (_, capture) => {
    const drawn = selectionDrawn({ ...flags, ...capture })
    expect(drawn).toEqual({ nodeIds: [], edgeIds: [] })
    // The same object for the same answer.
    expect(selectionDrawn({ ...flags, ...capture, selection: { nodeIds: ['oven'], edgeIds: [] } })).toBe(drawn)
  })

  it('is what the film laid, the very object, in the film that asked', () => {
    expect(selectionDrawn({ ...flags, exporting: true, filmShowsTools: true, filmSelection: laid })).toBe(laid)
  })

  it('finds nothing laid in a store at rest, and draws the selection of the store', () => {
    const rest = useUI.getInitialState()
    expect(rest.filmSelection).toBeNull()
    expect(selectionDrawn(rest)).toBe(rest.selection)
  })
})
