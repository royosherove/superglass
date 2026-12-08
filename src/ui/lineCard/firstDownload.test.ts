import { describe, expect, it } from 'vitest'
import { loadedWith } from '../../testing/imports'

/**
 * What a connector's card loads: its words are read from the pure words and the runtime's own door, never
 * through the side panels that say the same of a selected connector, and never through the card itself, which
 * imports this folder. Held from the text of the imports.
 */
describe.each(['src/ui/lineCard/read.ts', 'src/ui/lineCard/LineSays.tsx'])('what %s loads', (entry) => {
  const { files } = loadedWith(entry)

  it('nothing of the Build panel, nothing of Observe', () => {
    expect(files.filter((file) => file.startsWith('src/ui/factory/build/') || file.startsWith('src/ui/factory/observe/'))).toEqual([])
  })

  it('never the card itself, nor the card that is open', () => {
    expect(files).not.toContain('src/ui/whatIs/WhatIsCard.tsx')
    expect(files).not.toContain('src/ui/whatIs/OpenCard.tsx')
  })
})

describe('what the two ends of a connector load', () => {
  it('never the card itself, nor the card that is open: the card imports them, as it imports the map', () => {
    const { files } = loadedWith('src/ui/neighbours/LineEnds.tsx')

    expect(files).not.toContain('src/ui/whatIs/WhatIsCard.tsx')
    expect(files).not.toContain('src/ui/whatIs/OpenCard.tsx')
  })
})

describe('the seam of “Taken when”', () => {
  it('one file alone reads the signs’ sentence: without it and its one line the card says everything else', () => {
    const readers = ['src/ui/lineCard/read.ts', 'src/ui/lineCard/LineSays.tsx', 'src/ui/lineCard/taken.ts', 'src/ui/neighbours/LineEnds.tsx'].filter((entry) =>
      loadedWith(entry).files.includes('src/factory/words/lineSignWords.ts'),
    )

    expect(readers).toEqual(['src/ui/lineCard/LineSays.tsx', 'src/ui/lineCard/taken.ts'])
    expect(loadedWith('src/ui/lineCard/read.ts').files).not.toContain('src/ui/lineCard/taken.ts')
  })
})
