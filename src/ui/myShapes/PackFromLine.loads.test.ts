import { describe, expect, it } from 'vitest'
import { importsOf, sourcesOf } from '../../testing/imports'

/**
 * The line that says where an installed pack is from, and the app's first download: Settings and "My shapes" are
 * there from the start, the line and the rules of an address that it reads by come once a pack carries what the
 * server said of where it is from. Held from the text of the imports.
 */

const LINE = 'src/ui/myShapes/PackFromLine.tsx'
/** The reader of where a pack is from and the rule of an address that it brings. */
const RULES = ['extend/packs/origin', 'extend/packs/source']
/** The lines of a file that load something when the file is loaded: `import()` and lines of types apart. */
const plain = (file: string) => importsOf(file).filter((line) => line.runs && line.takes !== '')
const WINDOWS = [...sourcesOf('src/ui/settings'), ...sourcesOf('src/ui/myShapes')].filter((file) => file !== LINE)

describe('what of the line loads with the app', () => {
  it('no file of Settings or of My shapes but the line, and not the list of packs, takes a rule of an address by a plain import', () => {
    expect(WINDOWS.length).toBeGreaterThan(20)
    for (const file of [...WINDOWS, 'src/extend/packs/client.ts']) {
      expect(plain(file).filter((line) => RULES.some((rule) => line.from.endsWith(rule) || line.from === `./${rule.split('/').at(-1)}`)).map((line) => `${file}: ${line.from}`)).toEqual([])
    }
    expect(plain(LINE).map((line) => line.from)).toContain('../../extend/packs/origin')
  })

  it('the line is reached by `import()` alone, from the two windows', () => {
    const takers = WINDOWS.filter((file) => importsOf(file).some((line) => /(^|\/)PackFromLine$/.test(line.from)))
    expect(takers).toEqual(['src/ui/settings/PacksTab.tsx', 'src/ui/myShapes/MyShapesDialog.tsx'])
    for (const file of takers) expect(plain(file).filter((line) => /(^|\/)PackFromLine$/.test(line.from))).toEqual([])
  })
})
