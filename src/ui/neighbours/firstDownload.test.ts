import { describe, expect, it } from 'vitest'
import { loadedWith } from '../../testing/imports'

/**
 * The map and the card: the card will import the map, so the map never imports the card. It reads the card's
 * leaves (the store of the card that is open, the id of the command that opens it). Held from the text of the
 * imports.
 */
describe('what the map of a shape’s neighbours loads', () => {
  it('never loads the card itself, nor the card that is open', () => {
    const { files } = loadedWith('src/ui/neighbours/NeighbourMap.tsx')

    expect(files).not.toContain('src/ui/whatIs/WhatIsCard.tsx')
    expect(files).not.toContain('src/ui/whatIs/OpenCard.tsx')
  })
})
