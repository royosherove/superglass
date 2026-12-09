import { describe, expect, it } from 'vitest'
import { importsOf } from '../../testing/imports'

/**
 * Settings is drawn with what the app loads first, and its tab "Icon packs" lists the icon sets that a person
 * added. The tab reads them from the app's own list of extensions, which the first download holds; what follows
 * that list for File, Extensions comes with a person's first extension, and would come with every page's start
 * if the tab named it. Held from the text of the imports.
 */
describe('what the tab “Icon packs” of Settings names to list the added icon sets', () => {
  it('the app’s list of extensions, and nothing of what follows it for File, Extensions', () => {
    const named = importsOf('src/ui/settings/PacksTab.tsx').filter((line) => line.takes !== '').map((line) => line.from)
    expect(named).toContain('../../extend/known')
    expect(named).not.toContain('../extend/follow')
  })
})
