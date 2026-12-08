import { describe, expect, it } from 'vitest'
import { asideLabel, countsLabel, DIMMED_SAYS, focusLabel, layerLabel, PLAYHEAD_SAYS, plural } from './statusText'

describe('plural', () => {
  it('uses the singular only for exactly one', () => {
    expect(plural(0, 'shape')).toBe('0 shapes')
    expect(plural(1, 'shape')).toBe('1 shape')
    expect(plural(2, 'shape')).toBe('2 shapes')
    expect(plural(2, 'person', 'people')).toBe('2 people')
  })
})

describe('countsLabel', () => {
  it('counts the diagram when nothing is selected', () => {
    expect(countsLabel({ nodes: 12, edges: 9, selectedNodes: 0, selectedEdges: 0 })).toBe('12 shapes, 9 connectors')
    expect(countsLabel({ nodes: 1, edges: 1, selectedNodes: 0, selectedEdges: 0 })).toBe('1 shape, 1 connector')
    expect(countsLabel({ nodes: 0, edges: 0, selectedNodes: 0, selectedEdges: 0 })).toBe('0 shapes, 0 connectors')
  })

  it('counts the selection instead when there is one', () => {
    expect(countsLabel({ nodes: 12, edges: 9, selectedNodes: 3, selectedEdges: 0 })).toBe('3 shapes selected')
    expect(countsLabel({ nodes: 12, edges: 9, selectedNodes: 1, selectedEdges: 0 })).toBe('1 shape selected')
    expect(countsLabel({ nodes: 12, edges: 9, selectedNodes: 0, selectedEdges: 2 })).toBe('2 connectors selected')
    expect(countsLabel({ nodes: 12, edges: 9, selectedNodes: 2, selectedEdges: 1 })).toBe('3 selected')
  })
})

describe('countsLabel while only some shapes are shown', () => {
  it('says how many of the shapes are on the stage', () => {
    expect(countsLabel({ nodes: 41, edges: 30, selectedNodes: 0, selectedEdges: 0, shownNodes: 12 })).toBe('12 of 41 shapes shown')
    expect(countsLabel({ nodes: 1, edges: 0, selectedNodes: 0, selectedEdges: 0, shownNodes: 1 })).toBe('1 of 1 shape shown')
  })

  it('still counts the selection first, and is silent while everything is shown', () => {
    expect(countsLabel({ nodes: 41, edges: 30, selectedNodes: 2, selectedEdges: 0, shownNodes: 12 })).toBe('2 shapes selected')
    expect(countsLabel({ nodes: 41, edges: 30, selectedNodes: 0, selectedEdges: 0, shownNodes: null })).toBe('41 shapes, 30 connectors')
  })
})

describe('layerLabel', () => {
  it('shows the name, and why drawing on the layer may not work', () => {
    expect(layerLabel({ name: 'Services', visible: true, locked: false })).toBe('Services')
    expect(layerLabel({ name: 'Services', visible: true, locked: true })).toBe('Services (locked)')
    expect(layerLabel({ name: 'Services', visible: false, locked: true })).toBe('Services (hidden)')
    expect(layerLabel({ name: '  ', visible: true, locked: false })).toBe('Unnamed layer')
  })
})

describe('asideLabel', () => {
  it('says how many layers an agent took off this window', () => {
    expect(asideLabel(1)).toBe('1 layer hidden here')
    expect(asideLabel(3)).toBe('3 layers hidden here')
  })
})

describe('focusLabel', () => {
  it('says how many layers stay bright while the rest are dimmed', () => {
    expect(focusLabel(1)).toBe('Dimmed: all but 1 layer')
    expect(focusLabel(2)).toBe('Dimmed: all but 2 layers')
    expect(focusLabel(12)).toBe('Dimmed: all but 12 layers')
  })
})

describe('what two facts of the status bar say at a rest of the pointer', () => {
  it('says how far the run has played and what the dimmed layers are, to the letter, each with the menu that ends it (a guard: the status bar reads them where they stood)', () => {
    expect(PLAYHEAD_SAYS).toBe('How far the run on the stage has played. Play or pause it from the Factory menu.')
    expect(DIMMED_SAYS).toBe('Shapes on the other layers are dimmed and cannot be selected. Turn dimming off from the Layers menu.')
  })
})
