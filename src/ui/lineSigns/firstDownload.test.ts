import { describe, expect, it } from 'vitest'
import { loadedWith } from '../../testing/imports'

/**
 * The icon of an outcome on a page is drawn where the app's first download draws (the list of "When", the bar, a
 * card): it never loads the engine. Held from the text of the imports.
 */
describe('what the picture of an outcome’s icon loads', () => {
  it('nothing of the engine', () => {
    expect(loadedWith('src/ui/lineSigns/SignPicture.tsx').files.filter((file) => file.startsWith('src/factory/engine/'))).toEqual([])
  })
})
