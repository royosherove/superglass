import { describe, expect, it } from 'vitest'
import { loadedWith } from '../testing/imports'

/**
 * The plan of "Tidy the connectors" stands where the operations of the API may ask it, and the page loads it with
 * the command. Held from the text of the imports: it brings no file of the interface along, and not the
 * operations.
 */
describe('what the plan of a tidy loads', () => {
  const { files } = loadedWith('src/api/connectorTidy.ts')

  it('never loads the operations of the API', () => {
    expect(files).not.toContain('src/api/ops.ts')
  })

  it('loads no file of the interface and no store', () => {
    expect(files.filter((file) => file.startsWith('src/ui/') || file.startsWith('src/store/'))).toEqual([])
  })
})
