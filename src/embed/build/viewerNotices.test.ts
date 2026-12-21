import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BLOCK_CONTRACT, VIEWER_FILE } from '../block/blockAddress.mjs'
import { marks } from '../block/blockTestkit'
import { keptList } from './packagesInside.ts'
import { BRINGS_NO_FILE, firstParagraph, NOTICES_FILE, type NoticesOf, noticesText, OF_OTHERS_IN_THE_REPOSITORY, othersInside } from './viewerNotices.ts'

const fromTheTop = (file: string): URL => new URL(`../../../${file}`, import.meta.url)
const times = (whole: string, part: string): number => whole.split(part).length - 1

describe('the name of the notices file', () => {
  it('ends as plain text and is typed in one source file', () => {
    expect(NOTICES_FILE).toMatch(/^[a-z.]+\.txt$/)
    const sources = [...readdirSync(fromTheTop('src/embed/build')).map((file) => `src/embed/build/${file}`), 'scripts/build-viewer.mjs']
    expect(sources.filter((file) => readFileSync(fromTheTop(file), 'utf8').includes(NOTICES_FILE))).toEqual(['src/embed/build/viewerNotices.ts'])
  })
})

describe('the page of notices', () => {
  it('says in its part of a built copy where the file of the viewer and the notices file stand, by the names that the build gives them', () => {
    const [, inABuiltCopy] = readFileSync(fromTheTop('THIRD-PARTY-NOTICES.md'), 'utf8').split('\n## In a built copy\n')
    expect(inABuiltCopy.split('\n')).toContain(`A built copy also holds the viewer of embedded diagrams as one file, \`dist/${BLOCK_CONTRACT}/${VIEWER_FILE}\`, and beside it \`${NOTICES_FILE}\`, a file with the licences of everything of others inside that file.`)
  })
})

describe('the things of others in the repository', () => {
  const whats = (files: string[]): string[] => othersInside(files).map(({ what }) => what)
  const [AWS, FONT, LUCIDE] = OF_OTHERS_IN_THE_REPOSITORY.map(({ what }) => what)

  it('are three, each inside only where a file of its folders is', () => {
    expect(OF_OTHERS_IN_THE_REPOSITORY).toHaveLength(3)
    expect(whats([])).toEqual([])
    expect(whats(['src/art/official/awsome.ts', 'src/glyphs/data.tsx', 'builtin/hand-drawn/iconSet/a.json', 'src/assets/fonts/other/a.ttf'])).toEqual([])
    expect(whats(['src/art/official/aws/first/a.ts'])).toEqual([AWS])
    expect(whats(['src/assets/fonts/dejavu-sans-mono/a.ttf'])).toEqual([FONT])
    for (const file of ['src/glyphs/data.ts', 'src/art/signGlyphs.ts', 'builtin/notation/iconSet/a.json', 'builtin/schematic/iconSet/a.json', 'builtin/slate/iconSet/a.json', 'builtin/tiles/iconSet/a.json']) expect(whats([file]), file).toEqual([LUCIDE])
    expect(whats(['builtin/tiles/iconSet/a.json', 'src/assets/fonts/dejavu-sans-mono/a.ttf', 'src/art/official/aws/a.ts'])).toEqual([AWS, FONT, LUCIDE])
  })

  it('name files and folders that stand, and for the copied drawings the six places that the page of notices names', () => {
    for (const { inside, texts } of OF_OTHERS_IN_THE_REPOSITORY) for (const file of [...inside, ...texts.flatMap((from) => ('file' in from ? [from.file] : [`node_modules/${from.installed}`]))]) expect(existsSync(fromTheTop(file)), file).toBe(true)
    const bullet = readFileSync(fromTheTop('THIRD-PARTY-NOTICES.md'), 'utf8').split('\n').find((line) => line.startsWith('- **Lucide icons.**'))
    expect([...bullet!.matchAll(/`([^`]+)`/g)].map(([, place]) => place)).toEqual(OF_OTHERS_IN_THE_REPOSITORY[2].inside)
  })

  it('take the first paragraph of a text as what stands before its first empty line', () => {
    expect(firstParagraph('\nA part of the letters.\nOn two lines.\n\nHow it was made.\n')).toBe('A part of the letters.\nOn two lines.')
    expect(firstParagraph('One.\r\n \r\nTwo.')).toBe('One.')
  })
})

describe('the text of the notices file', () => {
  const BEYOND = `Glass ${marks(0xa9)} 2031 ${marks(0x4e2d, 0x6587)}, by ${marks(0x1f9ca)}`
  const made: NoticesOf = {
    name: 'Glasswork',
    version: '7.1.3',
    licence: 'The Glasswork licence\n\nCopyright (c) 2031 The Glasswork makers\n',
    packages: [
      { name: 'putty', version: '0.3.0', declares: 'none declared', texts: [{ said: 'LICENSE, as installed', text: 'Putty is free to knead.\n' }, { said: 'NOTICE, as installed', text: BEYOND }] },
      { name: '@panes/frame', version: '1.0.0', declares: 'Glass-2.0 OR Putty-1.0', texts: [] },
      { name: 'glasswork-core', version: '2.0.1', declares: 'Glass-2.0', texts: [{ said: 'LICENSE.txt, as installed', text: 'Cut it as you like.\r\n' }] },
      { name: 'glasswork-core', version: '1.9.0', declares: 'Glass-2.0', texts: [{ said: 'LICENSE.txt, as installed', text: 'Cut it as you liked.\n' }] },
    ],
    list: keptList('putty: none declared\n@panes/frame: Glass-2.0 OR Putty-1.0; no licence file\nglasswork-core: Glass-2.0'),
    others: [
      { what: 'Icons of a made-up cloud', texts: [{ said: 'src/art/cloud/NOTICE.md', text: 'The cloud keeps its icons.\n' }] },
      { what: 'Drawings copied from the core', texts: [], withPackage: 'glasswork-core' },
    ],
  }
  const notices = noticesText(made)

  it('says the name and the version, the licence of the app, each package and then the things of the repository, in that order', () => {
    expect(notices.startsWith('Glasswork 7.1.3\n')).toBe(true)
    const places = [made.licence, '@panes/frame 1.0.0\nLicence, as the package declares it: Glass-2.0 OR Putty-1.0\n', 'glasswork-core 1.9.0\n', 'glasswork-core 2.0.1\n', 'putty 0.3.0\nLicence, as the package declares it: none declared\n', 'Icons of a made-up cloud\n', 'Drawings copied from the core\n'].map((part) => notices.indexOf(part))
    expect(places.every((place) => place > 0)).toBe(true)
    expect(places).toEqual([...places].sort((a, b) => a - b))
  })

  it('holds each text once, to the letter', () => {
    const texts = [made.licence, ...made.packages.flatMap(({ texts }) => texts.map(({ text }) => text)), ...made.others.flatMap(({ texts }) => texts.map(({ text }) => text))]
    expect(texts).toHaveLength(6)
    expect(texts.map((text) => times(notices, text))).toEqual([1, 1, 1, 1, 1, 1])
    expect(notices).toContain(`NOTICE, as installed:\n${'-'.repeat(80)}\n${BEYOND}\n${'-'.repeat(80)}\n`)
  })

  it('says of a package without a licence file one sentence and no text, and of a thing under the text of a package where that text stands', () => {
    expect(notices).toContain(`@panes/frame 1.0.0\nLicence, as the package declares it: Glass-2.0 OR Putty-1.0\n${BRINGS_NO_FILE}\n`)
    expect(times(notices, BRINGS_NO_FILE)).toBe(1)
    expect(times(notices, 'Also under this text: Drawings copied from the core.\n')).toBe(2)
    expect(notices).toContain('Drawings copied from the core\nUnder the licence of the package glasswork-core, whose text stands above.\n')
  })

  it('is the same from the packages turned round and from a package told twice', () => {
    expect(noticesText({ ...made, packages: [...made.packages].reverse() })).toBe(notices)
    expect(noticesText({ ...made, packages: [...made.packages, made.packages[0]] })).toBe(notices)
  })

  it('holds both texts of a package that is told twice in one version with two texts, the same from either order', () => {
    const otherwise = { ...made.packages[2], texts: [{ said: 'LICENSE.txt, as installed', text: 'Cut it another way.\n' }] }
    const both = noticesText({ ...made, packages: [...made.packages, otherwise] })
    expect(noticesText({ ...made, packages: [otherwise, ...made.packages] })).toBe(both)
    expect([times(both, 'Cut it another way.\n'), times(both, 'Cut it as you like.\r\n')]).toEqual([1, 1])
  })

  it('stops at a package without a licence file whose line does not say so, and at a line that says so of a package with one', () => {
    expect(() => noticesText({ ...made, list: keptList('putty: none declared\n@panes/frame: Glass-2.0 OR Putty-1.0\nglasswork-core: Glass-2.0') })).toThrow('The package @panes/frame brings no licence file: where that is known and accepted, its line is "@panes/frame: Glass-2.0 OR Putty-1.0; no licence file".')
    expect(() => noticesText({ ...made, list: keptList('putty: none declared; no licence file\n@panes/frame: Glass-2.0 OR Putty-1.0; no licence file\nglasswork-core: Glass-2.0') })).toThrow('The package putty brings a licence file (LICENSE, as installed, NOTICE, as installed): its line is "putty: none declared".')
    expect(() => noticesText({ ...made, list: keptList('putty: none declared') })).toThrow('The kept list has no line for the package @panes/frame.')
  })
})
