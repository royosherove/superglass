import { describe, expect, it } from 'vitest'
import type { NodeItem } from '../../../model/types'
import { faceLabelBox } from '../../../scene/nodes/labelLayout'
import { fontVariant, layoutText } from '../../../scene/nodes/textFit'
import { c4Model } from '../c4Model'

/** Every component of the bike share: the boxes of each diagram inside whose one sheet is named "Components". */
const components = (): NodeItem[] =>
  Object.values(c4Model().diagrams ?? {})
    .filter((diagram) => diagram.layers.every((layer) => layer.name === 'Components'))
    .flatMap((diagram) => Object.values(diagram.nodes))

describe('the components of the bike share', () => {
  it('are drawn with the C4 component, in the diagrams inside the rentals service and more', () => {
    expect(components().map((node) => node.concept)).toEqual(components().map(() => 'c4-component'))
    expect(components().map((node) => node.label.split('\n')[0])).toEqual(expect.arrayContaining(['Unlocking', 'Dock reports', 'Rides', 'Fares']))
  })

  it('say on their second line what kind of part each is, in one or two short words after "Component:"', () => {
    for (const node of components()) expect(node.label.split('\n')[1], node.label).toMatch(/^\[Component: [A-Za-z]+( [A-Za-z]+)?\]$/)
  })

  it('write that second line on one line of the box: the name and the kind are two lines, and no word is split', () => {
    for (const node of components()) {
      const room = faceLabelBox(node.kind, node.size, node.style.fontSize)
      const block = layoutText(node.label, node.style.fontSize, room.maxWidth, fontVariant(node.style.bold, node.style.italic))
      expect([block.lines, block.brokenWords], node.label).toEqual([2, 0])
    }
  })
})
