import { describe, expect, it } from 'vitest'
import type { Selection } from '../model/types'
import { canvasToolsFilmed, canvasToolsHidden, connectorDrawnHovered, connectorDrawnSelected, loopDrawnLit, loopDrawnPicked, selectionDrawn, shapeDrawnHovered, shapeDrawnSelected, shapeHoveredDrawn } from './canvasToolsHidden'
import type { Hover } from './canvasToolsHidden'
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

describe('whether a shape or a connector is drawn as selected', () => {
  const person: Selection = { nodeIds: ['vat', 'mill'], edgeIds: ['pipe'] }
  const laid: Selection = { nodeIds: ['oven'], edgeIds: ['duct'] }
  const work = { exporting: false, filmShowsTools: false, filmSelection: laid, selection: person }
  const film = { ...work, exporting: true, filmShowsTools: true }
  const answers = (ui: Parameters<typeof selectionDrawn>[0]) => ({ vat: shapeDrawnSelected(ui, 'vat'), oven: shapeDrawnSelected(ui, 'oven'), pipe: connectorDrawnSelected(ui, 'pipe'), duct: connectorDrawnSelected(ui, 'duct') })

  it.each([
    ['at work is what the person holds', work, { vat: true, oven: false, pipe: true, duct: false }],
    ['in the film that asked is what the film laid', film, { vat: false, oven: true, pipe: false, duct: true }],
    ['in a capture that did not ask is nothing', { ...work, exporting: true }, { vat: false, oven: false, pipe: false, duct: false }],
    ['in the film that asked and laid nothing is nothing', { ...film, filmSelection: null }, { vat: false, oven: false, pipe: false, duct: false }],
  ])('%s', (_, ui, drawn) => {
    expect(answers(ui)).toEqual(drawn)
  })

  it('never takes a connector for a shape of the same id, nor a shape for a connector', () => {
    expect([shapeDrawnSelected(work, 'pipe'), connectorDrawnSelected(work, 'vat')]).toEqual([false, false])
  })

  it('makes the set of a list of eight ids or more once: asked 1,000 times, the list is walked 1 time', () => {
    const ids = Array.from({ length: 12 }, (_, at) => `duct-${at}`)
    let walks = 0
    const walk = ids[Symbol.iterator].bind(ids)
    const scan = ids.includes.bind(ids)
    ids[Symbol.iterator] = () => {
      walks += 1
      return walk()
    }
    ids.includes = (...asked) => {
      walks += 1
      return scan(...asked)
    }
    const ui = { ...film, filmSelection: { nodeIds: [], edgeIds: ids } }
    let drawn = 0
    for (let asked = 0; asked < 1000; asked++) if (connectorDrawnSelected(ui, `duct-${asked % 20}`)) drawn += 1
    expect(drawn).toBe(600)
    expect(walks).toBe(1)
  })
})

describe('what the canvas draws as under the pointer and as the picked loop', () => {
  /** The person points at the vat and at the pipe and has picked the loop of the rinse; a film laid the oven, the duct and the loop of the bake. */
  const laid: Hover = { nodeId: 'oven', edgeId: 'duct', loopId: 'bake' }
  const work = { exporting: false, filmShowsTools: false, filmHover: laid, hoveredNodeId: 'vat', hoveredEdgeId: 'pipe', pickedHomeLoopId: 'rinse' }
  const film = { ...work, exporting: true, filmShowsTools: true }
  const drawn = (ui: Omit<typeof work, 'filmHover'> & { filmHover: Hover | null }) => ({
    vat: shapeDrawnHovered(ui, 'vat'),
    oven: shapeDrawnHovered(ui, 'oven'),
    pipe: connectorDrawnHovered(ui, 'pipe'),
    duct: connectorDrawnHovered(ui, 'duct'),
    loop: loopDrawnPicked(ui),
  })
  const nothing = { vat: false, oven: false, pipe: false, duct: false, loop: null }
  const ofThePerson = { vat: true, oven: false, pipe: true, duct: false, loop: 'rinse' }

  it.each([
    ['at work is what the person has, whatever a film left laid', work, ofThePerson],
    ['at work, though a film asked and no capture runs, is what the person has', { ...work, filmShowsTools: true }, ofThePerson],
    ['in a capture that did not ask is nothing, though a hover lies laid', { ...work, exporting: true }, nothing],
    ['in the film that asked and laid nothing is nothing', { ...film, filmHover: null }, nothing],
    ['in the film that asked is what the film laid, and nothing of the person', film, { vat: false, oven: true, pipe: false, duct: true, loop: 'bake' }],
    ['in the film that laid a shape alone is that shape, no connector and no loop', { ...film, filmHover: { nodeId: 'oven', edgeId: null, loopId: null } }, { ...nothing, oven: true }],
  ])('%s', (_, ui, answer) => {
    expect(drawn(ui)).toEqual(answer)
  })

  it('names the shape that is drawn as under the pointer: that of the person at work, the laid one in the film that asked, and none in any other capture', () => {
    const asked = [work, film, { ...work, exporting: true }, { ...film, filmHover: null }].map((ui) => shapeHoveredDrawn(ui))
    expect(asked).toEqual(['vat', 'oven', null, null])
  })

  it('never takes a connector or a loop for a shape of the same id, nor a shape for either', () => {
    const one = { ...film, filmHover: { nodeId: 'oven', edgeId: 'duct', loopId: 'bake' } }
    expect([shapeDrawnHovered(one, 'duct'), shapeDrawnHovered(one, 'bake'), connectorDrawnHovered(one, 'oven'), connectorDrawnHovered(one, 'bake')]).toEqual([false, false, false, false])
    expect(loopDrawnPicked({ ...film, filmHover: { nodeId: 'oven', edgeId: 'duct', loopId: null } })).toBeNull()
  })

  it('finds nothing laid in a store at rest, and draws what the store holds of the person', () => {
    const rest = useUI.getInitialState()
    expect(rest.filmHover).toBeNull()
    expect([shapeDrawnHovered(rest, 'vat'), connectorDrawnHovered(rest, 'pipe'), loopDrawnPicked(rest)]).toEqual([false, false, null])
  })
})

describe('the loop that the canvas draws as lit', () => {
  /** The person rests the pointer on the loop of the proof; a film laid the loop of the reprint as lit. */
  const laid: Hover = { nodeId: null, edgeId: null, loopId: null, litLoopId: 'reprint' }
  const work = { exporting: false, filmShowsTools: false, filmHover: laid as Hover | null, hoveredNodeId: null, hoveredEdgeId: null, pickedHomeLoopId: null }
  const film = { ...work, exporting: true, filmShowsTools: true }

  it.each([
    ['at work is the one of the person, whatever a film left laid', work, 'proof', 'proof'],
    ['at work is none where the person lights none, whatever a film left laid', { ...work, filmShowsTools: true }, null, null],
    ['in the film that asked is the laid one, and never the one of the person', film, 'proof', 'reprint'],
    ['in a capture that did not ask is none, though one lies laid and the person lights one', { ...work, exporting: true }, 'proof', null],
    ['in the film that asked is none where the laid entry names none', { ...film, filmHover: { nodeId: 'press', edgeId: null, loopId: 'proof' } }, 'proof', null],
    ['in the film that asked and laid nothing is none', { ...film, filmHover: null }, 'proof', null],
  ])('%s', (_, ui, ofThePerson, answer) => {
    expect(loopDrawnLit(ui, ofThePerson)).toBe(answer)
  })

  it('is read apart from the picked loop: an entry that names a lit loop alone lays no picked one, and a picked one no lit one', () => {
    expect([loopDrawnPicked(film), loopDrawnLit(film, null)]).toEqual([null, 'reprint'])
    const picked = { ...film, filmHover: { nodeId: null, edgeId: null, loopId: 'reprint' } }
    expect([loopDrawnPicked(picked), loopDrawnLit(picked, null)]).toEqual(['reprint', null])
  })
})
