import { describe, expect, it } from 'vitest'
import { loadedWith } from '../../../testing/imports'

/**
 * "Arrange the shapes" comes with the page's first download, and it asks the layout what an arrangement leaves
 * to fix by hand (api/arrangedLeaves.ts). The operations of the API (api/ops.ts) ask the same and are large:
 * the page never loads them. Held from the text of the imports.
 */
describe('what the arrangement of the shapes loads', () => {
  it('never loads the operations of the API', () => {
    const { files } = loadedWith('src/ui/connectors/arrange/arrangeShapes.ts')

    expect(files).not.toContain('src/api/ops.ts')
  })
})
