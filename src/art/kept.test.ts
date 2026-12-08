import { describe, expect, it } from 'vitest'
import { packArtIds, shapeThemes } from './registry'

/**
 * Two lists the registry answers, kept as files: the id of every picture a set draws, and the icon sets as the
 * choosers list them. Saved drawings name a picture by its id and a set by its id, so neither list may change
 * because the pictures lie in another folder or a set is read another way.
 *
 * A change that adds a shape or a set changes them on purpose. `npx vitest run src/art/kept.test.ts -u` writes
 * both files anew: read the difference before you commit it.
 */
describe('the lists that are kept', () => {
  it('holds the id of every picture a set draws', async () => {
    await expect(`${packArtIds().join('\n')}\n`).toMatchFileSnapshot('./kept/art-ids.txt')
  })

  it('holds the icon sets with their names and sentences, in the order the choosers show them', async () => {
    await expect(`${JSON.stringify(shapeThemes(), null, 2)}\n`).toMatchFileSnapshot('./kept/icon-sets.json')
  })
})
