import { describe, expect, it } from 'vitest'
import { DID, droppedSaid, toldBack } from '../src/api/view'
import { viewActions } from './commands/view'
import { UsageError } from './errors'

/** `superglass view <diagram> zoom / pan / hide / frame --layer`: the command line's own grammar over the same actions. */

describe('the verbs an agent zooms, steps sideways and hides a layer with', () => {
  it('zoom takes in, out or a percent as the status bar shows it', () => {
    expect(viewActions('zoom', ['in'])).toEqual([{ type: 'view', zoom: 'in' }])
    expect(viewActions('zoom', ['OUT'])).toEqual([{ type: 'view', zoom: 'out' }])
    expect(viewActions('zoom', ['100'])).toEqual([{ type: 'view', zoom: 100 }])
    expect(viewActions('zoom', ['62.5%'])).toEqual([{ type: 'view', zoom: 62.5 }])
  })

  it('zoom with nothing, with two words or with another word says what it takes', () => {
    for (const rest of [[], ['in', 'out'], ['closer']]) {
      expect(() => viewActions('zoom', rest)).toThrow(UsageError)
      expect(() => viewActions('zoom', rest)).toThrow(/"view zoom" needs in, out or a percent from 5 to 800/)
    }
  })

  it('pan takes one of the four ways', () => {
    expect(viewActions('pan', ['left'])).toEqual([{ type: 'view', pan: 'left' }])
    expect(viewActions('pan', ['Down'])).toEqual([{ type: 'view', pan: 'down' }])
    expect(() => viewActions('pan', ['north'])).toThrow(/"view pan" needs one of left, right, up, down/)
  })

  it('orbit takes one of the four ways', () => {
    expect(viewActions('orbit', ['left'])).toEqual([{ type: 'view', orbit: 'left' }])
    expect(viewActions('orbit', ['Up'])).toEqual([{ type: 'view', orbit: 'up' }])
    for (const rest of [[], ['left', 'up'], ['north']]) expect(() => viewActions('orbit', rest)).toThrow(/"view orbit" needs one of left, right, up, down: one step round the 3D view/)
  })

  it('3d takes the projection as it was typed: the server says which two there are', () => {
    expect(viewActions('3d', [], { projection: 'orthographic' })).toEqual([{ type: 'view', mode: '3d', projection: 'orthographic' }])
    expect(viewActions('3d', [], { projection: 'flat' })).toEqual([{ type: 'view', mode: '3d', projection: 'flat' }])
  })

  it('--projection goes with 3d alone: with 2d and with any other verb the command says so and sends nothing', () => {
    const others: Array<[string, string[]]> = [['2d', []], ['orbit', ['left']], ['pan', ['left']], ['zoom', ['in']], ['frame', ['all']], ['show-all', []], ['present', []]]
    for (const [verb, rest] of others) {
      expect(() => viewActions(verb, rest, { projection: 'orthographic' }), verb).toThrow(UsageError)
      expect(() => viewActions(verb, rest, { projection: 'orthographic' }), verb).toThrow(/^--projection goes with 3d: .+ view <diagram> 3d --projection orthographic$/)
    }
  })

  it('hide names layers to take off the screen, and with none ends the hiding', () => {
    expect(viewActions('hide', ['People and surfaces'])).toEqual([{ type: 'focusLayers', hide: ['People and surfaces'] }])
    expect(viewActions('hide', [])).toEqual([{ type: 'focusLayers', hide: [] }])
  })

  it('show names the layers to bring back and sends nothing else; with none it says what to type and names show-all', () => {
    expect(viewActions('show', ['People and surfaces', 'Data'])).toEqual([{ type: 'focusLayers', show: ['People and surfaces', 'Data'] }])
    expect(() => viewActions('show', [])).toThrow(UsageError)
    expect(() => viewActions('show', [])).toThrow('"view show" needs the layers to bring back (show-all brings back every layer).')
  })

  it('frame goes to a layer with --layer, alone or with shapes, and keeps the zoom with --keep-zoom', () => {
    expect(viewActions('frame', [], { layers: ['Systems of record'] })).toEqual([{ type: 'view', layers: ['Systems of record'] }])
    expect(viewActions('frame', ['Lead agent'], { layers: ['Agents'], keepZoom: true })).toEqual([{ type: 'view', fit: ['Lead agent'], layers: ['Agents'], keepZoom: true }])
    expect(viewActions('frame', [])).toEqual([{ type: 'view', fit: 'all' }])
  })

  it('frame --saved goes to a saved view, alone or with --zoom, and with nothing that frames', () => {
    expect(viewActions('frame', [], { saved: 'Overview' })).toEqual([{ type: 'view', saved: 'Overview' }])
    expect(viewActions('frame', [], { saved: 'Overview', zoom: '120' })).toEqual([{ type: 'view', saved: 'Overview', zoom: 120 }])
    expect(() => viewActions('frame', ['Lead agent'], { saved: 'Overview' })).toThrow(/--saved goes to a saved view as it was saved/)
  })

  it('frame, 2d and 3d take --zoom: what is framed stands at that percent, in one command', () => {
    expect(viewActions('frame', ['Ledger system'], { zoom: '100' })).toEqual([{ type: 'view', fit: ['Ledger system'], zoom: 100 }])
    expect(viewActions('3d', [], { frame: 'all', zoom: 'in' })).toEqual([{ type: 'view', mode: '3d', fit: 'all', zoom: 'in' }])
    expect(viewActions('2d', [], { zoom: '50%' })).toEqual([{ type: 'view', mode: '2d', zoom: 50 }])
    expect(() => viewActions('frame', ['Ledger system'], { zoom: 'closer' })).toThrow(/--zoom needs in, out or a percent from 5 to 800/)
  })
})

describe('how a view command’s answer ends, by the command line and the MCP server alike', () => {
  const sees = 'The person now sees: the 2D view (flat, from above), at 100 %, 5 of 5 shapes in the window.'

  it('is what the person now sees, alone, where every action was done', () => {
    expect(toldBack({ did: [DID.done, DID.done], sees })).toBe(sees)
  })

  it('says first that it waited for the person’s hand', () => {
    expect(toldBack({ did: [DID.waited], sees })).toBe(`Waited for the person's hand, then done.\n${sees}`)
  })

  it('says what became of the actions where that is more than done', () => {
    expect(toldBack({ did: [DID.done, DID.nothing], sees })).toBe(`What became of it: done; nothing to do.\n${sees}`)
    expect(toldBack({ did: ['done; left out: "Archive" has no shapes'], sees })).toContain('left out: "Archive" has no shapes')
  })

  it('is empty for an answer with no report in it, and gives the note where no page answered', () => {
    expect(toldBack({})).toBe('')
    expect(toldBack({ did: null, note: 'No page said what it did.' })).toBe('No page said what it did.')
  })

  it('a list a busy hand dropped is said by its one sentence', () => {
    const busy = "The person's hand was busy (typing): nothing was changed. Try again."
    expect(droppedSaid({ did: [`${DID.busy}. ${busy}`] })).toBe(busy)
    expect(droppedSaid({ did: [DID.done] })).toBeNull()
    expect(droppedSaid({})).toBeNull()
  })
})
