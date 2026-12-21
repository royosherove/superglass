import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { marks } from '../block/blockTestkit'
import { declaredLicence, heldToTheList, insideOf, KEPT_LIST, keptList } from './packagesInside.ts'

const NOUGHT = marks(0)
const BACK = marks(0x5c)
const fromTheTop = (file: string): URL => new URL(`../../../${file}`, import.meta.url)

describe('what the list of modules of a built script says is inside', () => {
  const inside = insideOf(
    [
      '/srv/work/app/src/scene/Stage.tsx',
      '/srv/work/app/node_modules/putty/lib/index.js',
      '/srv/work/app/node_modules/glasswork/lib/index.js',
      '/srv/work/app/node_modules/glasswork/lib/more.js?worker&inline',
      '/srv/work/app/node_modules/@panes/frame/dist/frame.mjs',
      '/srv/work/app/node_modules/@panes/frame/node_modules/glasswork/index.js',
      `${NOUGHT}/srv/work/app/node_modules/lead-came/index.js?commonjs-proxy`,
      '/srv/work/app/src/styles/kit.css?inline',
      '/srv/work/app/src/scene/Stage.tsx?again',
      `${NOUGHT}rolldown/runtime.js`,
      `${NOUGHT}vite/preload-helper.js`,
      '/srv/work/app/node_modules/',
      '/srv/work/app/node_modules/@panes',
      '/srv/elsewhere/loose.js',
    ],
    '/srv/work/app',
  )

  it('names each package once, a scoped name whole, a package inside another by its own folder, in order', () => {
    expect(inside.packages).toEqual([
      { name: '@panes/frame', folder: '/srv/work/app/node_modules/@panes/frame' },
      { name: 'glasswork', folder: '/srv/work/app/node_modules/@panes/frame/node_modules/glasswork' },
      { name: 'glasswork', folder: '/srv/work/app/node_modules/glasswork' },
      { name: 'lead-came', folder: '/srv/work/app/node_modules/lead-came' },
      { name: 'putty', folder: '/srv/work/app/node_modules/putty' },
    ])
    expect(inside.packages).toHaveLength(5)
  })

  it('names each file of the repository once, from its top, and nothing for a helper of the bundler or a file from elsewhere', () => {
    expect(inside.files).toEqual(['src/scene/Stage.tsx', 'src/styles/kit.css'])
  })

  it('reads the separators of Windows as it reads a slash', () => {
    const top = `C:${BACK}work${BACK}app`
    expect(insideOf([`${top}${BACK}node_modules${BACK}@panes${BACK}sash${BACK}index.js`, `${top}${BACK}src${BACK}main.ts`], top)).toEqual({
      packages: [{ name: '@panes/sash', folder: 'C:/work/app/node_modules/@panes/sash' }],
      files: ['src/main.ts'],
    })
  })
})

describe('the licence that a package declares', () => {
  it('is the word of its package.json as it stands there, and "none declared" where it has none', () => {
    expect(declaredLicence({ license: 'Glass-2.0 OR Putty-1.0' })).toBe('Glass-2.0 OR Putty-1.0')
    for (const none of [{}, { license: '' }, { license: { type: 'Glass-2.0' } }, { licenses: [{ type: 'Glass-2.0' }] }, null, 'Glass-2.0']) expect(declaredLicence(none)).toBe('none declared')
  })
})

describe('the kept list of the packages inside the viewer', () => {
  const LIST = ['# made up', '', 'glasswork: Glass-2.0', '@panes/frame: Glass-2.0 OR Putty-1.0; no licence file', 'putty: none declared'].join('\n')

  it('reads a name, the licence in the words of the package and whether it brings a licence file from each line', () => {
    expect(keptList(LIST)).toEqual([
      { name: 'glasswork', declares: 'Glass-2.0', noFile: false },
      { name: '@panes/frame', declares: 'Glass-2.0 OR Putty-1.0', noFile: true },
      { name: 'putty', declares: 'none declared', noFile: false },
    ])
  })

  it.each(['glasswork', 'glasswork:', ': Glass-2.0', 'glass work: Glass-2.0', 'glasswork: Glass-2.0\nglasswork: Glass-2.0'])('stops at the list %j', (list) => {
    expect(() => keptList(list)).toThrow(KEPT_LIST)
  })

  it('says nothing where the list and the file agree, whatever their order', () => {
    const inside = [{ name: 'putty', declares: 'none declared' }, { name: 'glasswork', declares: 'Glass-2.0' }, { name: '@panes/frame', declares: 'Glass-2.0 OR Putty-1.0' }, { name: 'glasswork', declares: 'Glass-2.0' }]
    expect(heldToTheList(keptList(LIST), inside)).toEqual([])
  })

  it('says the line to add, the line to take out and the line to turn', () => {
    const inside = [{ name: 'glasswork', declares: 'Putty-1.0' }, { name: 'lead-came', declares: 'Glass-2.0' }, { name: 'putty', declares: 'none declared' }]
    expect(heldToTheList(keptList(LIST), inside)).toEqual([
      `The file holds the package lead-came: add the line "lead-came: Glass-2.0" to ${KEPT_LIST}.`,
      `The file no longer holds the package @panes/frame: take its line out of ${KEPT_LIST}.`,
      `The package glasswork declares "Putty-1.0" and its line of ${KEPT_LIST} says "Glass-2.0": read its licence, then turn the line.`,
    ])
  })

  const lines = keptList(readFileSync(fromTheTop(KEPT_LIST), 'utf8'))

  it('names 21 packages in the order of their names', () => {
    expect(lines).toHaveLength(21)
    expect(lines.map(({ name }) => name)).toEqual(lines.map(({ name }) => name).sort())
  })

  it.each(lines)('names in $name a package that is installed and declares $declares', ({ name, declares }) => {
    const told = fromTheTop(`node_modules/${name}/package.json`)
    expect(existsSync(told)).toBe(true)
    expect(declaredLicence(JSON.parse(readFileSync(told, 'utf8')))).toBe(declares)
  })
})
