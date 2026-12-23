import { describe, expect, it } from 'vitest'
import { importsOf } from '../../testing/imports'

/**
 * Settings is drawn with what the app loads first, and its tab "Packs" lists the icon sets that a person
 * added. The tab reads them from the app's own list of extensions, which the first download holds; what follows
 * that list for File, Extensions comes with a person's first extension, and would come with every page's start
 * if the tab named it. Held from the text of the imports.
 */
describe('what the tab “Packs” of Settings names to list the added icon sets', () => {
  it('the app’s list of extensions, and nothing of what follows it for File, Extensions', () => {
    const named = importsOf('src/ui/settings/PacksTab.tsx').filter((line) => line.takes !== '').map((line) => line.from)
    expect(named).toContain('../../extend/known')
    expect(named).not.toContain('../extend/follow')
  })
})

/**
 * The dialog that installs packs from an address asks the server and draws a list: none of it comes with the
 * tab. The tab names the few lines that say whether the dialog stands, and loads the dialog when it is opened.
 */
describe('what the tab “Packs” of Settings names of the dialog that installs packs from an address', () => {
  it('whether it stands, and the dialog itself only as something to load later', () => {
    const named = importsOf('src/ui/settings/PacksTab.tsx').filter(({ from }) => /install/i.test(from))
    expect(named.map(({ from, takes }) => [from, takes])).toEqual([['../packs/installOpen', '{ openInstall, openInstallWith, useInstallOpen }'], ['../packs/InstallDialog', '']])
    expect(importsOf('src/ui/packs/installOpen.ts').map(({ from }) => from)).toEqual(['zustand', '../../store/uiStore'])
  })
})
