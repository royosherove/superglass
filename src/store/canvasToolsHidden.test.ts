import { describe, expect, it } from 'vitest'
import { canvasToolsFilmed, canvasToolsHidden } from './canvasToolsHidden'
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
