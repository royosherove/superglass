import { describe, expect, it } from 'vitest'
import { announcement } from '../chrome/announce'
import type { StageFacts } from '../chrome/announce'
import { contextHint, statusHint } from '../chrome/hints'
import type { HintContext } from '../chrome/hints'
import { keyNames } from '../chrome/keyNames'
import { aboveCutMessage, cutSentence, cutShowing, pinLabel, rowCut, rowSummary } from './layerMath'

describe('the one sentence said while a cut stands', () => {
  it('says what is on the stage and how everything comes back, held and pinned', () => {
    expect(cutSentence({ name: 'Agents', beneath: 4, held: true })).toBe('Showing Agents and the 4 layers beneath it. Let go to show everything.')
    expect(cutSentence({ name: 'Agents', beneath: 4, held: false })).toBe('Showing Agents and the 4 layers beneath it. Esc shows everything.')
  })

  it('counts one layer beneath as one, and says "alone" of the lowest', () => {
    expect(cutSentence({ name: 'Computers', beneath: 1, held: false })).toBe('Showing Computers and the layer beneath it. Esc shows everything.')
    expect(cutSentence({ name: 'Computers', beneath: 1, held: true })).toBe('Showing Computers and the layer beneath it. Let go to show everything.')
    expect(cutSentence({ name: 'Systems of record', beneath: 0, held: true })).toBe('Showing Systems of record alone. Let go to show everything.')
    expect(cutSentence({ name: 'Systems of record', beneath: 0, held: false })).toBe('Showing Systems of record alone. Esc shows everything.')
    expect(cutShowing('Agents', 2)).toBe('Showing Agents and the 2 layers beneath it')
  })

  it('does not say that a layer whose own eye is closed is showing: the cut does not open it', () => {
    expect(cutSentence({ name: 'Agents', beneath: 4, held: true, hidden: true })).toBe('Showing the 4 layers beneath Agents, which is hidden. Let go to show everything.')
    expect(cutSentence({ name: 'Computers', beneath: 1, held: false, hidden: true })).toBe('Showing the layer beneath Computers, which is hidden. Esc shows everything.')
    expect(cutSentence({ name: 'Systems of record', beneath: 0, held: false, hidden: true })).toBe('Nothing is showing: Systems of record is hidden. Esc shows everything.')
    // an eye that is open reads as before
    expect(cutSentence({ name: 'Agents', beneath: 4, held: true, hidden: false })).toBe('Showing Agents and the 4 layers beneath it. Let go to show everything.')
  })

  it('held over a cut pinned at another layer, says what letting go gives back', () => {
    expect(cutSentence({ name: 'Workflows', beneath: 5, held: true, pinnedBelow: 'Agents' })).toBe('Showing Workflows and the 5 layers beneath it. Let go to go back to Agents.')
  })
})

describe('the status bar while a cut stands', () => {
  const base: HintContext = {
    tool: 'select',
    gesture: null,
    viewMode: '3d',
    editing: false,
    panHeld: false,
    placing: null,
    selection: { nodes: 0, edges: 0 },
    empty: false,
    keys: keyNames(false),
  }
  const pinned = { name: 'Agents', beneath: 4, held: false }
  const held = { name: 'Agents', beneath: 4, held: true }

  it('says the sentence where it says "Showing only…": in Basic and in AI factory, flat and 3D', () => {
    const sentence = 'Showing Agents and the 4 layers beneath it. Esc shows everything.'
    expect(contextHint({ ...base, cut: pinned })).toBe(sentence)
    expect(contextHint({ ...base, viewMode: '2d', cut: pinned })).toBe(sentence)
    expect(statusHint({ ...base, cut: pinned }, { view: 'Press P to play.' })).toBe(sentence)
  })

  it('says it while the layer is held whatever is selected: the button is down', () => {
    const sentence = 'Showing Agents and the 4 layers beneath it. Let go to show everything.'
    expect(contextHint({ ...base, cut: held, selection: { nodes: 2, edges: 0 } })).toBe(sentence)
    expect(statusHint({ ...base, cut: held }, { focus: 'Enter opens the row.' })).toBe(sentence)
  })

  it('gives way to what Esc takes away first: a selection, an armed tool, "show only"', () => {
    expect(contextHint({ ...base, cut: pinned, selection: { nodes: 1, edges: 0 } })).not.toContain('Showing Agents')
    expect(contextHint({ ...base, cut: pinned, tool: 'hand' })).not.toContain('Showing Agents')
    expect(contextHint({ ...base, cut: pinned, showing: { shown: 3, total: 9 } })).toContain('Showing only 3 of 9 shapes')
  })

  it('comes before the way out of the diagram inside a shape, as Esc does', () => {
    expect(contextHint({ ...base, cut: pinned, inside: 'Checkout' })).toBe('Showing Agents and the 4 layers beneath it. Esc shows everything.')
  })

  it('says nothing of a cut while there is none', () => {
    expect(contextHint({ ...base, cut: null })).toBe(contextHint(base))
  })
})

describe('the screen reader hears the cut once', () => {
  const facts: StageFacts = {
    documentId: 'd',
    documentName: 'Doc',
    depth: 0,
    inside: null,
    viewMode: '3d',
    layer: { id: 'agents', name: 'Agents', visible: true, locked: false },
    selectedNodes: 0,
    selectedEdges: 0,
    selectionKey: '',
    shape: null,
    connector: null,
    showing: null,
    playing: false,
    appMode: 'factory',
    factoryView: 'build',
    running: false,
    keeping: null,
  }
  const held = { name: 'Agents', beneath: 4, held: true }
  const pinned = { name: 'Agents', beneath: 4, held: false }

  it('says the status bar\'s sentence when the cut comes, also when its layer became the active one with it', () => {
    const before = { ...facts, layer: { id: 'tools', name: 'Tools', visible: true, locked: false } }
    expect(announcement(before, { ...facts, cut: held })).toBe('Showing Agents and the 4 layers beneath it. Let go to show everything.')
  })

  it('says it again when the held cut is pinned, and says when every layer is back', () => {
    expect(announcement({ ...facts, cut: held }, { ...facts, cut: pinned })).toBe('Showing Agents and the 4 layers beneath it. Esc shows everything.')
    expect(announcement({ ...facts, cut: pinned }, { ...facts, cut: null })).toBe('Showing every layer')
    expect(announcement({ ...facts, cut: held }, facts)).toBe('Showing every layer')
  })

  it('says nothing more while the cut stands as it is', () => {
    expect(announcement({ ...facts, cut: pinned }, { ...facts, cut: { ...pinned } })).toBeNull()
    expect(announcement(facts, { ...facts })).toBeNull()
  })
})

describe('the rows of the pane while a cut stands', () => {
  it('tells the row the cut is at from the rows above it, and from every other', () => {
    expect(rowCut(null, [], 'a')).toBeNull()
    expect(rowCut('mid', ['top', 'roof'], 'mid')).toBe('at')
    expect(rowCut('mid', ['top', 'roof'], 'top')).toBe('above')
    expect(rowCut('mid', ['top', 'roof'], 'base')).toBeNull()
  })

  it('is read out with the row', () => {
    expect(rowSummary('Workflows', 9, { cut: 'above' })).toBe('Workflows, 9 shapes, not showing')
    expect(rowSummary('Agents', 7, { cut: 'at' })).toBe('Agents, 7 shapes, only this layer and those beneath it are showing')
    expect(rowSummary('Tools', 7, { cut: null })).toBe('Tools, 7 shapes')
  })

  it('names the pin for what it does, held and pinned', () => {
    expect(pinLabel('Agents', true)).toBe('Let go here to keep showing only Agents and the layers beneath it')
    expect(pinLabel('Agents', false)).toBe('Only Agents and the layers beneath it are showing. Click to show every layer')
  })

  it('says why a click on a row above the cut does not make its layer the one worked on', () => {
    expect(aboveCutMessage('Workflows', 'Agents')).toBe('Workflows is not showing: only Agents and the layers beneath it are. Hold its row to look at it, or press Esc to show everything.')
  })
})
