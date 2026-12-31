import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BLOCK_CONTRACT, VIEWER_FILE } from '../block/blockAddress.mjs'
import { marks } from '../block/blockTestkit'
import { KEPT_TEXTS, type KeptText, keptName } from './keptLicenceText.ts'
import { keptList } from './packagesInside.ts'
import { bulletOf, bulletsInTheRepository, IN_THE_REPOSITORY } from './pageOfNotices.ts'
import { BRINGS_NO_FILE, firstParagraph, NOTICES_FILE, type NoticesOf, noticesText, OF_OTHERS_IN_THE_REPOSITORY, type OfOthers, othersInside } from './viewerNotices.ts'

const TOP = fileURLToPath(new URL('../../../', import.meta.url))
const fromTheTop = (file: string): string => join(TOP, file)
/** The plain files of a folder of the repository and of the folders in it, each from the top. */
const plainFilesOf = (folder: string): string[] => readdirSync(fromTheTop(folder), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? plainFilesOf(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]))
const times = (whole: string, part: string): number => whole.split(part).length - 1

describe('the name of the notices file', () => {
  it('ends as plain text and is typed in one source file', () => {
    expect(NOTICES_FILE).toMatch(/^[a-z.]+\.txt$/)
    const sources = [...plainFilesOf('src/embed/build'), ...plainFilesOf('src/embed/block'), ...plainFilesOf('cli/commands'), 'scripts/build-viewer.mjs']
    expect(sources.filter((file) => readFileSync(fromTheTop(file), 'utf8').includes(NOTICES_FILE))).toEqual(['src/embed/block/besideNames.ts'])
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
  const [AWS, FONT, LUCIDE, SCHEMAS, ...NAMED] = OF_OTHERS_IN_THE_REPOSITORY.map(({ what }) => what)
  const LOGOS = NAMED.at(-1)

  it('are eleven, each inside only where a file of its folders is', () => {
    expect(OF_OTHERS_IN_THE_REPOSITORY).toHaveLength(11)
    expect(whats(['src/openFactory/schema/spec-0.1/factory.schema.json'])).toEqual([SCHEMAS])
    expect(whats(['src/openFactory/keptPath.ts', 'src/openFactory/schema/spec-0.2/factory.schema.json', 'src/openFactory/schema/spec-0.1'])).toEqual([])
    expect(whats([])).toEqual([])
    expect(whats(['builtin/aws/officially/a.svg', 'builtin/aws/service-rows.json', 'src/glyphs/data.tsx', 'builtin/hand-drawn/iconSet/a.json', 'src/assets/fonts/other/a.ttf'])).toEqual([])
    expect(whats(['builtin/aws/official/first/a.svg'])).toEqual([AWS])
    expect(whats(['src/assets/fonts/dejavu-sans-mono/a.ttf'])).toEqual([FONT])
    for (const file of ['src/glyphs/data.ts', 'src/art/signGlyphs.ts', 'builtin/notation/iconSet/a.json', 'builtin/schematic/iconSet/a.json', 'builtin/slate/iconSet/a.json']) expect(whats([file]), file).toEqual([LUCIDE])
    expect(whats(['builtin/tiles/iconSet/a.json'])).toEqual([LUCIDE, LOGOS])
    expect(whats(['builtin/tiles/iconSet/a.json', 'src/assets/fonts/dejavu-sans-mono/a.ttf', 'builtin/aws/official/a.svg'])).toEqual([AWS, FONT, LUCIDE, LOGOS])
  })

  it('hold seven whose notice is their bullet of the page of notices, each inside only where a file of its folder is', () => {
    expect(OF_OTHERS_IN_THE_REPOSITORY.filter(({ texts }) => texts.some((from) => 'bullet' in from)).map(({ what }) => what)).toEqual(NAMED)
    expect(['builtin/cloudflare/shapes/a.json', 'builtin/azure/shapes/a.json', 'builtin/gcp/shapes/a.json', 'builtin/data-platforms/shapes/a.json', 'builtin/business-apps/shapes/a.json', 'src/samples/response/a.ts', 'builtin/tiles/iconSet/a.svg'].map((file) => whats([file]).filter((what) => what !== LUCIDE))).toEqual(NAMED.map((what) => [what]))
    expect(whats(['builtin/cloud/shapes/a.json', 'builtin/azure.json', 'builtin/gcp', 'builtin/tiles/a.svg'])).toEqual([])
  })

  it('name files and folders that stand', () => {
    for (const { inside, texts } of OF_OTHERS_IN_THE_REPOSITORY) for (const file of [...inside, ...texts.flatMap((from) => ('file' in from ? [from.file] : 'installed' in from ? [`node_modules/${from.installed}`] : []))]) expect(existsSync(fromTheTop(file)), file).toBe(true)
  })

  describe('and the bullets of the page of notices', () => {
    /** The bullets without exactly one row whose places are theirs, in their order, and the rows without exactly one such bullet. */
    const untied = (page: string): { bullets: string[]; rows: string[] } => {
      const bullets = bulletsInTheRepository(page)
      return {
        bullets: bullets.filter((bullet) => OF_OTHERS_IN_THE_REPOSITORY.filter(({ inside }) => bulletOf([bullet], inside)).length !== 1).map(({ line }) => line),
        rows: OF_OTHERS_IN_THE_REPOSITORY.filter(({ inside }) => !bulletOf(bullets, inside)).map(({ what }) => what),
      }
    }
    const bulletOfARow = ({ inside }: Pick<OfOthers, 'inside'>, at: number): string => `- **Thing ${at}.** It lies in ${inside.map((place) => `\`${place}\``).join(' and ')}: see \`NOTICE.md\` and [its makers](https://makers.example/of/it).`
    const pageOf = (bullets: string[]): string => `# Notices\n\n## ${IN_THE_REPOSITORY}\n\n${bullets.join('\n')}\n\n### A licence\n\n- A bullet of another part: \`src/elsewhere/\`.\n`
    const made = OF_OTHERS_IN_THE_REPOSITORY.map(bulletOfARow)
    const DRAWN = OF_OTHERS_IN_THE_REPOSITORY[2]

    it('are eleven on the page, each with one row whose places are the paths that it names, in its order, and each row with one bullet', () => {
      const page = readFileSync(fromTheTop('THIRD-PARTY-NOTICES.md'), 'utf8')
      expect(bulletsInTheRepository(page)).toHaveLength(11)
      expect(untied(page)).toEqual({ bullets: [], rows: [] })
      expect(untied(pageOf(made))).toEqual({ bullets: [], rows: [] })
      expect(DRAWN.inside).toHaveLength(6)
    })

    it('are not held by a page with one bullet more, by one with one bullet less, or by one that names the places of a bullet in another order', () => {
      const eleventh = '- **An eleventh thing.** It lies in `src/made/up/`.'
      expect(untied(pageOf([...made, eleventh]))).toEqual({ bullets: [eleventh.slice(2)], rows: [] })
      expect(untied(pageOf(made.filter((_, at) => at !== 4)))).toEqual({ bullets: [], rows: [OF_OTHERS_IN_THE_REPOSITORY[4].what] })
      const turned = bulletOfARow({ inside: [...DRAWN.inside].reverse() }, 2)
      expect(untied(pageOf(made.map((bullet, at) => (at === 2 ? turned : bullet))))).toEqual({ bullets: [turned.slice(2)], rows: [DRAWN.what] })
    })
  })

  it('take the first paragraph of a text as what stands before its first empty line', () => {
    expect(firstParagraph('\nA part of the letters.\nOn two lines.\n\nHow it was made.\n')).toBe('A part of the letters.\nOn two lines.')
    expect(firstParagraph('One.\r\n \r\nTwo.')).toBe('One.')
  })
})

describe('the text of the notices file', () => {
  const BEYOND = `Glass ${marks(0xa9)} 2031 ${marks(0x4e2d, 0x6587)}, by ${marks(0x1f9ca)}`
  const FRAME_TAKEN = '`@panes/frame` (the Glass licence, or the Putty licence): under the Glass licence.'
  const FRAME_HEAD = `@panes/frame 1.0.0\nLicence, as the package declares it: Glass-2.0 OR Putty-1.0\nThe licence that Glasswork takes it under, in the words of THIRD-PARTY-NOTICES.md:\n${FRAME_TAKEN}\n`
  const made: NoticesOf = {
    name: 'Glasswork',
    version: '7.1.3',
    licence: 'The Glasswork licence\n\nCopyright (c) 2031 The Glasswork makers\n',
    packages: [
      { name: 'putty', version: '0.3.0', declares: 'none declared', texts: [{ said: 'LICENSE, as installed', text: 'Putty is free to knead.\n' }, { said: 'NOTICE, as installed', text: BEYOND }] },
      { name: '@panes/frame', version: '1.0.0', declares: 'Glass-2.0 OR Putty-1.0', texts: [], taken: FRAME_TAKEN },
      { name: 'glasswork-core', version: '2.0.1', declares: 'Glass-2.0', texts: [{ said: 'LICENSE.txt, as installed', text: 'Cut it as you like.\r\n' }] },
      { name: 'glasswork-core', version: '1.9.0', declares: 'Glass-2.0', texts: [{ said: 'LICENSE.txt, as installed', text: 'Cut it as you liked.\n' }] },
    ],
    list: keptList('putty: none declared\n@panes/frame: Glass-2.0 OR Putty-1.0; no licence file\nglasswork-core: Glass-2.0'),
    kept: [],
    named: [],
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
    expect(notices).toContain(`${FRAME_HEAD}${BRINGS_NO_FILE}\n`)
    expect(times(notices, BRINGS_NO_FILE)).toBe(1)
    expect(times(notices, 'Also under this text: Drawings copied from the core.\n')).toBe(2)
    expect(notices).toContain('Drawings copied from the core\nUnder the licence of the package glasswork-core, whose text stands above.\n')
  })

  it('says the names and the pictures of others last, under a heading that says they are no licence, and no heading without them', () => {
    const named = [`**Cloud${marks(0xae)} names.** Words of a made-up cloud.`, '**Pictures.** Drawings of plain forms.']
    expect(noticesText({ ...made, named })).toBe(`${notices}\n${'='.repeat(80)}\nNames and pictures of others, in the sources of Glasswork: not a licence\n${'='.repeat(80)}\n\n${named[0]}\n\n${named[1]}\n`)
    expect(notices).not.toContain('not a licence')
  })

  it('says under the declared words of a package with a choice of licences the line of the page, once, and no such line of a package with one licence', () => {
    expect([times(notices, FRAME_HEAD), times(notices, FRAME_TAKEN), times(notices, 'takes it under')]).toEqual([1, 1, 1])
    expect(noticesText({ ...made, packages: made.packages.map((one) => ({ ...one, taken: FRAME_TAKEN })) })).toBe(notices)
  })

  it('stops with the name of a package that offers a choice where the page says no line of it', () => {
    expect(() => noticesText({ ...made, packages: made.packages.map((one) => ({ ...one, taken: undefined })) })).toThrow('The package @panes/frame offers a choice of licences (Glass-2.0 OR Putty-1.0): say first in THIRD-PARTY-NOTICES.md, under "The other packages", under which of them Glasswork takes it, in a line that begins with a hyphen, a space and the name of the package between backquotes.')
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

  describe('with a kept licence text', () => {
    const keptFor = (name: string, version: string, text: string): KeptText => ({ file: keptName(name, version), name, version, text })
    const OF_THE_FRAME = `Free to set in a frame.\n${BEYOND}\n`
    const sashes = { ...made, packages: [...made.packages, ...['1.0.0', '2.0.0'].map((version) => ({ name: 'sash', version, declares: 'Glass-2.0', texts: [] }))], list: [...made.list, { name: 'sash', declares: 'Glass-2.0', noFile: true }] }
    const kept = [keptFor('@panes/frame', '1.0.0', OF_THE_FRAME), keptFor('sash', '1.0.0', 'The sash as it first slid.\n'), keptFor('sash', '2.0.0', 'The sash as it slides now.\n')]

    it('lays the text in once, to the letter, after the sentence that says whose it is and where the sources keep it', () => {
      const withIt = noticesText({ ...made, kept: [kept[0]] })
      expect(times(withIt, OF_THE_FRAME)).toBe(1)
      expect(withIt).toContain(`${FRAME_HEAD}${BRINGS_NO_FILE}\nThe text that follows is the licence of that version, as the sources of Glasswork keep it.\n${KEPT_TEXTS}/@panes+frame=1.0.0.txt:\n${'-'.repeat(80)}\n${OF_THE_FRAME}${'-'.repeat(80)}\n`)
      expect(Buffer.from(withIt, 'utf8').includes(Buffer.from(OF_THE_FRAME, 'utf8'))).toBe(true)
      expect(withIt.replace(/The text that follows[^]*?Free to set in a frame\.\n[^\n]*\n-+\n/, '')).toBe(notices)
    })

    it('gives each version of a package that is inside twice its own text, and says one sentence of a version without one', () => {
      const both = noticesText({ ...sashes, kept })
      expect(both).toMatch(/sash 1\.0\.0\n[^\n]+\n[^\n]+\n[^\n]+\n[^\n]+sash=1\.0\.0\.txt:\n-+\nThe sash as it first slid\.\n-+\n\nsash 2\.0\.0\n[^\n]+\n[^\n]+\n[^\n]+\n[^\n]+sash=2\.0\.0\.txt:\n-+\nThe sash as it slides now\.\n/)
      const one = noticesText({ ...sashes, kept: [kept[2]] })
      expect(one).toContain(`sash 1.0.0\nLicence, as the package declares it: Glass-2.0\n${BRINGS_NO_FILE}\n\nsash 2.0.0\n`)
      expect([times(one, 'The sash as it slides now.\n'), times(one, 'The sash as it first slid.\n'), times(one, BRINGS_NO_FILE)]).toEqual([1, 0, 3])
    })

    it('is the same from the kept texts in any order', () => {
      expect(noticesText({ ...sashes, kept: [...kept].reverse() })).toBe(noticesText({ ...sashes, kept }))
    })

    it('stops at a kept text that is not of a package inside without a licence file at its version', () => {
      expect(() => noticesText({ ...made, kept: [keptFor('@panes/frame', '0.9.0', OF_THE_FRAME)] })).toThrow('and the package inside the file is @panes/frame 1.0.0: read the licence of @panes/frame 1.0.0')
      expect(() => noticesText({ ...made, kept: [keptFor('putty', '0.3.0', OF_THE_FRAME)] })).toThrow('which brings a licence file of its own as installed')
      expect(() => noticesText({ ...made, kept: [keptFor('glazier', '1.0.0', OF_THE_FRAME)] })).toThrow('which is not inside the file')
    })
  })

  it('stops at a package without a licence file whose line does not say so, and at a line that says so of a package with one', () => {
    expect(() => noticesText({ ...made, list: keptList('putty: none declared\n@panes/frame: Glass-2.0 OR Putty-1.0\nglasswork-core: Glass-2.0') })).toThrow(`The package @panes/frame brings no licence file: lay the licence text of its version 1.0.0 in as ${KEPT_TEXTS}/@panes+frame=1.0.0.txt first, and only then end its line with the words of "@panes/frame: Glass-2.0 OR Putty-1.0; no licence file".`)
    expect(() => noticesText({ ...made, list: keptList('putty: none declared; no licence file\n@panes/frame: Glass-2.0 OR Putty-1.0; no licence file\nglasswork-core: Glass-2.0') })).toThrow('The package putty brings a licence file (LICENSE, as installed, NOTICE, as installed): its line is "putty: none declared".')
    expect(() => noticesText({ ...made, list: keptList('putty: none declared') })).toThrow('The kept list has no line for the package @panes/frame.')
  })
})
