import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { marks } from '../block/blockTestkit'
import { KEPT_TEXTS, keptName } from './keptLicenceText.ts'
import { keptTextsIn, licenceFilesOf, MOST_BYTES, noticesOfTheViewer, type PackageFound } from './licenceFiles.ts'
import { KEPT_LIST, keptList } from './packagesInside.ts'
import { BRINGS_NO_FILE } from './viewerNotices.ts'

// The rows count the files that a reading reads: the reading goes through, and each call is kept.
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>()
  return { ...real, readFileSync: vi.fn(real.readFileSync) }
})

const top = mkdtempSync(join(tmpdir(), 'viewer-notices-'))
afterAll(() => rmSync(top, { recursive: true, force: true }))

/** Writes the files of a made-up folder under the top and answers the folder. */
function folderOf(folder: string, files: Record<string, string | Buffer>): string {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(top, folder, file)), { recursive: true })
    writeFileSync(join(top, folder, file), text)
  }
  return join(top, folder)
}
const times = (whole: string, part: string): number => whole.split(part).length - 1
const OUTSIDE = 'A text from outside the package.'
folderOf('strangers', { 'outside.txt': OUTSIDE })

describe('the licence files of a package', () => {
  it.each(['LICENSE', 'LICENCE', 'license', 'License.md', 'LICENSE.txt', 'licence.markdown', 'NOTICE', 'Notice.txt', 'COPYING', 'copying.md'])('finds %s', (file) => {
    expect(licenceFilesOf(folderOf(`strangers/has-${file}`, { 'package.json': '{}', 'index.js': '', [file]: 'Free to all.\n' }), 'glasswork')).toEqual([{ said: `${file}, as installed`, text: 'Free to all.\n' }])
  })

  it('reads no file of another name and no folder of such a name', () => {
    const folder = folderOf('strangers/others', { 'LICENSE-GLASS.txt': 'a', LICENSES: 'b', 'license.html': 'c', 'README.md': 'd', 'NOTICE.bak': 'e', 'COPYING/inner.txt': 'f', 'lib/LICENSE': 'g' })
    expect(licenceFilesOf(folder, 'glasswork')).toEqual([])
  })

  it('takes two files of one package in the order of their names', () => {
    const folder = folderOf('strangers/two', { NOTICE: 'The second.', LICENSE: 'The first.' })
    expect(licenceFilesOf(folder, 'glasswork').map(({ text }) => text)).toEqual(['The first.', 'The second.'])
  })

  it('follows no path that the package.json names', () => {
    const folder = folderOf('strangers/points-out', { 'package.json': JSON.stringify({ license: 'SEE LICENSE IN ../outside.txt', licenseFile: '../outside.txt', files: ['../outside.txt'] }) })
    expect(licenceFilesOf(folder, 'glasswork')).toEqual([])
  })

  it.each([['that leaves the folder', '../outside.txt'], ['that stays in the folder', 'real.txt']])('refuses a link %s', (_, to) => {
    const folder = folderOf(`strangers/linked-${to.length}`, { 'real.txt': 'Free to all.' })
    symlinkSync(to, join(folder, 'LICENSE'))
    expect(() => licenceFilesOf(folder, 'glasswork')).toThrow('LICENSE of the package glasswork is a link and not a plain file: it is not read.')
  })

  it('stops at a text past its bound, and takes one that is at it', () => {
    expect(licenceFilesOf(folderOf('strangers/long', { LICENSE: 'a'.repeat(MOST_BYTES) }), 'glasswork')[0].text).toHaveLength(MOST_BYTES)
    expect(() => licenceFilesOf(folderOf('strangers/too-long', { LICENSE: 'a'.repeat(MOST_BYTES + 1) }), 'glasswork')).toThrow(`LICENSE of the package glasswork is ${MOST_BYTES + 1} bytes long, over the ${MOST_BYTES} of a licence text.`)
  })

  it('hands on a text with letters beyond ASCII as the same bytes, and stops at one that is not UTF-8', () => {
    const bytes = Buffer.from(`${marks(0xfeff)}Glass ${marks(0xa9)} 2031 ${marks(0x4e2d, 0x6587)}\r\n`, 'utf8')
    expect(Buffer.from(licenceFilesOf(folderOf('strangers/beyond', { LICENSE: bytes }), 'glasswork')[0].text, 'utf8').equals(bytes)).toBe(true)
    expect(() => licenceFilesOf(folderOf('strangers/latin', { LICENSE: Buffer.from([0x47, 0xe9]) }), 'glasswork')).toThrow('LICENSE of the package glasswork is not written in UTF-8.')
  })

  const lines = keptList(readFileSync(new URL(`../../../${KEPT_LIST}`, import.meta.url), 'utf8'))
  it.each(lines)('finds a text for $name, or its line says that it brings none: $noFile', ({ name, noFile }) => {
    expect(licenceFilesOf(fileURLToPath(new URL(`../../../node_modules/${name}`, import.meta.url)), name).length === 0).toBe(noFile)
  })
})

describe('the notices file of a made-up repository', () => {
  const AWS = `The cloud keeps its icons. ${marks(0xa9)} 2031\n`
  const [PART, MADE] = ['The two files hold a part of the letters.', 'How they were cut.']
  const FONT = 'The font is free to embed.\n\nIts second part.\n'
  const DRAWINGS = 'Made-up drawing licence.\n'
  const SCHEMAS = 'The made-up schemas are free to read.\n\nTheir second part.\n'
  const NAMES = `**Cloud${marks(0xae)} names.** The pack in \`builtin/cloudflare/\` names things in words; they are marks of the makers of the cloud.`
  const LOGOS = '**Pictures that recall a sign.** The pictures in `builtin/tiles/iconSet/` are drawings of plain forms.'
  const PUTTY_TAKEN = '`putty` (the Glass licence, or the Putty licence): under the Glass licence.'
  const PAGE = `# Notices\n\n## In this repository\n\n- ${NAMES}\n- ${LOGOS}\n\n### A licence\n\n- A bullet of another part: \`builtin/azure/\`.\n\n### The other packages\n\n- ${PUTTY_TAKEN}\n`
  folderOf('repo', { 'THIRD-PARTY-NOTICES.md': PAGE, 'src/openFactory/schema/spec-0.1/LICENSE': SCHEMAS })
  folderOf('repo', { LICENSE: 'The Glasswork licence\n\nCopyright (c) 2031 The Glasswork makers\n', 'builtin/aws/official/NOTICE.md': AWS, 'src/assets/fonts/dejavu-sans-mono/SUBSET.txt': `${PART}\n\n${MADE}\n`, 'src/assets/fonts/dejavu-sans-mono/LICENSE.txt': FONT })
  const found = (name: string, version: string, folder: string, files: Record<string, string>): PackageFound => ({ name, version, declares: 'Glass-2.0', folder: folderOf(`repo/${folder}`, { 'package.json': '{}', ...files }) })
  const core = found('glasswork-core', '2.0.1', 'node_modules/glasswork-core', { LICENSE: 'Cut it as you like.\n' })
  const coreInside = found('glasswork-core', '1.9.0', 'node_modules/@panes/frame/node_modules/glasswork-core', { LICENSE: 'Cut it as you liked.\n' })
  const frame = found('@panes/frame', '1.0.0', 'node_modules/@panes/frame', { 'README.md': 'No licence file here.' })
  const drawings = found('lucide-react', '4.4.0', 'node_modules/lucide-react', { LICENSE: DRAWINGS })
  const from = { top: join(top, 'repo'), name: 'Glasswork', version: '7.1.3', kept: join(top, 'repo/no-such-folder') }
  const list = keptList('glasswork-core: Glass-2.0\n@panes/frame: Glass-2.0; no licence file\nlucide-react: Glass-2.0')
  const THREE = ['builtin/aws/official/first/a.svg', 'src/assets/fonts/dejavu-sans-mono/a.ttf', 'src/glyphs/data.ts']

  it('reads each package from its own folder and says of the one without a licence file that it brings none', () => {
    const notices = noticesOfTheViewer(from, [core, coreInside, frame], [], list)
    expect(['Cut it as you like.\n', 'Cut it as you liked.\n', `@panes/frame 1.0.0\nLicence, as the package declares it: Glass-2.0\n${BRINGS_NO_FILE}\n`, 'The Glasswork licence\n\nCopyright (c) 2031 The Glasswork makers\n'].map((part) => times(notices, part))).toEqual([1, 1, 1, 1])
    expect([AWS, PART, FONT, DRAWINGS].map((text) => times(notices, text))).toEqual([0, 0, 0, 0])
  })

  it.each([
    [THREE[0], [1, 0, 0, 0]],
    [THREE[1], [0, 1, 1, 0]],
    [THREE[2], [0, 0, 0, 1]],
  ])('lays the text of a thing of the repository only where %s is inside', (file, counts) => {
    const notices = noticesOfTheViewer(from, [core], [file], list)
    expect([AWS, PART, FONT, DRAWINGS].map((text) => times(notices, text))).toEqual(counts)
    expect(notices).not.toContain(MADE)
  })

  it('lays the licence of the schemas in whole where a schema file is inside, and not for another file of the sources beside them', () => {
    const notices = noticesOfTheViewer(from, [core], ['src/openFactory/schema/spec-0.1/worker.schema.json'], list)
    expect(notices).toContain(`The schemas of the Open Factory Spec\nsrc/openFactory/schema/spec-0.1/LICENSE:\n${'-'.repeat(80)}\n${SCHEMAS}${'-'.repeat(80)}\n`)
    expect(times(notices, SCHEMAS)).toBe(1)
    expect(times(noticesOfTheViewer(from, [core], ['src/openFactory/limits.ts', 'src/openFactory/schema/spec-0.2/worker.schema.json'], list), SCHEMAS)).toBe(0)
  })

  it('lays the text of the copied drawings once where their package is inside too, and says so at both', () => {
    const notices = noticesOfTheViewer(from, [core, drawings], THREE, list)
    expect([AWS, PART, FONT, DRAWINGS].map((text) => times(notices, text))).toEqual([1, 1, 1, 1])
    expect(notices).toMatch(/lucide-react 4\.4\.0\nLicence, as the package declares it: Glass-2\.0\nAlso under this text: [^\n]+\.\nLICENSE, as installed:\n/)
    expect(notices).toContain('Under the licence of the package lucide-react, whose text stands above.\n')
  })

  it('is the same bytes from the packages and the files turned round, to the letter of a text beyond ASCII, and names no folder of the machine', () => {
    const notices = noticesOfTheViewer(from, [core, coreInside, frame, drawings], THREE, list)
    expect(noticesOfTheViewer(from, [drawings, frame, coreInside, core], [...THREE].reverse(), list)).toBe(notices)
    expect(Buffer.from(notices, 'utf8').includes(Buffer.from(AWS, 'utf8'))).toBe(true)
    expect(notices).not.toContain(top)
    expect(notices).not.toContain(tmpdir())
  })

  it('stops with the name of a package that brings no licence file where its line does not say so', () => {
    expect(() => noticesOfTheViewer(from, [core, frame], [], keptList('glasswork-core: Glass-2.0\n@panes/frame: Glass-2.0'))).toThrow('The package @panes/frame brings no licence file')
  })

  describe('with a package that offers a choice of licences', () => {
    const choice = (name: string): PackageFound => ({ ...found(name, '0.3.0', `node_modules/${name}`, { LICENSE: `The ${name} is free to knead.\n` }), declares: 'Glass-2.0 OR Putty-1.0' })
    const lines = keptList('glasswork-core: Glass-2.0\nputty: Glass-2.0 OR Putty-1.0\nsash: Glass-2.0 OR Putty-1.0')

    it('says the line of the page once, under the words that the package declares, and no such line of a package with one licence', () => {
      const notices = noticesOfTheViewer(from, [core, choice('putty')], [], lines)
      expect(notices).toContain(`putty 0.3.0\nLicence, as the package declares it: Glass-2.0 OR Putty-1.0\nThe licence that Glasswork takes it under, in the words of THIRD-PARTY-NOTICES.md:\n${PUTTY_TAKEN}\nLICENSE, as installed:\n`)
      expect([times(notices, PUTTY_TAKEN), times(notices, 'takes it under')]).toEqual([1, 1])
      expect(noticesOfTheViewer(from, [core], [], lines)).not.toContain('takes it under')
    })

    it('stops with the name of the package where the page has no line of it', () => {
      expect(() => noticesOfTheViewer(from, [core, choice('putty'), choice('sash')], [], lines)).toThrow('The package sash offers a choice of licences (Glass-2.0 OR Putty-1.0): say first in THIRD-PARTY-NOTICES.md, under "The other packages", under which of them Glasswork takes it')
    })
  })

  describe('with the names and the pictures of the page of notices', () => {
    const HEADING = `${'='.repeat(80)}\nNames and pictures of others, in the sources of Glasswork: not a licence\n${'='.repeat(80)}\n`

    it.each([
      ['builtin/cloudflare/shapes/a.json', [1, 0]],
      ['builtin/tiles/iconSet/a.svg', [0, 1]],
    ])('lays the paragraph of a bullet in once, to the letter, after the licences, only where %s is inside', (file, counts) => {
      const notices = noticesOfTheViewer(from, [core, drawings], [file], list)
      expect([NAMES, LOGOS].map((line) => times(notices, `\n${line}\n`))).toEqual(counts)
      expect(times(notices, HEADING)).toBe(1)
      expect(notices.indexOf(HEADING)).toBeGreaterThan(notices.indexOf('Cut it as you like.\n'))
    })

    it('says nothing of them, and no heading, where no file under their places is inside', () => {
      const notices = noticesOfTheViewer(from, [core], ['builtin/cloud/shapes/a.json', 'builtin/tiles/iconSets/a.svg', ...THREE], list)
      expect([NAMES, LOGOS, 'not a licence'].map((part) => times(notices, part))).toEqual([0, 0, 0])
    })

    it('is the same bytes from the files in any order, and ends with the paragraphs to the letter of a sign beyond ASCII', () => {
      const files = ['builtin/tiles/iconSet/a.svg', 'builtin/cloudflare/shapes/a.json', ...THREE]
      const notices = noticesOfTheViewer(from, [core, drawings], files, list)
      expect(noticesOfTheViewer(from, [drawings, core], [...files].reverse(), list)).toBe(notices)
      expect(notices.endsWith(`\n${HEADING}\n${NAMES}\n\n${LOGOS}\n`)).toBe(true)
      expect(Buffer.from(notices, 'utf8').includes(Buffer.from(NAMES, 'utf8'))).toBe(true)
    })

    it('stops where the page has no bullet that names the places of a thing inside', () => {
      expect(() => noticesOfTheViewer(from, [core], ['builtin/azure/shapes/a.json'], list)).toThrow('Under "In this repository", THIRD-PARTY-NOTICES.md has not one bullet that names builtin/azure/ and no other place: the notices file takes its paragraph on the names in the Azure pack from that bullet.')
    })
  })

  describe('with a folder of kept licence texts', () => {
    const OF_THE_FRAME = `Free to set in a frame. ${marks(0xa9)} 2031 ${marks(0x4e2d, 0x6587)}\r\n`
    const frameKept = keptName('@panes/frame', '1.0.0')
    const entryOfToday = `@panes/frame 1.0.0\nLicence, as the package declares it: Glass-2.0\n${BRINGS_NO_FILE}\n\n`
    const withKept = (folder: string, files: Record<string, string | Buffer>, packages: PackageFound[] = [core, frame], lines = list): string => noticesOfTheViewer({ ...from, kept: folderOf(folder, files) }, packages, [], lines)

    it('lays the kept text of the installed version in once, after the sentence, as the same bytes', () => {
      const notices = withKept('kept/one', { [frameKept]: OF_THE_FRAME })
      expect(notices).toContain(`${BRINGS_NO_FILE}\nThe text that follows is the licence of that version, as the sources of Glasswork keep it.\n${KEPT_TEXTS}/${frameKept}:\n${'-'.repeat(80)}\n${OF_THE_FRAME}${'-'.repeat(80)}\n`)
      expect(times(notices, OF_THE_FRAME)).toBe(1)
      expect(Buffer.from(notices, 'utf8').includes(Buffer.from(OF_THE_FRAME, 'utf8'))).toBe(true)
      expect(notices).not.toContain(top)
    })

    it('says the entry of today where no folder stands and where the folder is empty', () => {
      mkdirSync(join(top, 'kept/empty'), { recursive: true })
      expect(keptTextsIn(join(top, 'kept/empty'))).toEqual([])
      expect(keptTextsIn(join(top, 'kept/never-made'))).toEqual([])
      const today = noticesOfTheViewer(from, [core, frame], [], list)
      expect(today).toContain(entryOfToday)
      expect(noticesOfTheViewer({ ...from, kept: join(top, 'kept/empty') }, [core, frame], [], list)).toBe(today)
    })

    it('stops at a text of another version with both versions, at one beside a licence file of the package, and at one of a package that is not inside', () => {
      expect(() => withKept('kept/older', { [keptName('@panes/frame', '0.9.0')]: OF_THE_FRAME })).toThrow(`keeps the licence text of @panes/frame 0.9.0, and the package inside the file is @panes/frame 1.0.0: read the licence of @panes/frame 1.0.0 and lay it in as ${KEPT_TEXTS}/${frameKept}, then take the text of 0.9.0 out.`)
      expect(() => withKept('kept/beside', { [keptName('glasswork-core', '2.0.1')]: OF_THE_FRAME })).toThrow(`${KEPT_TEXTS}/glasswork-core=2.0.1.txt keeps a licence text of the package glasswork-core, which brings a licence file of its own as installed: take the kept text out.`)
      expect(() => withKept('kept/gone', { [frameKept]: OF_THE_FRAME }, [core])).toThrow(`${KEPT_TEXTS}/${frameKept} keeps a licence text of the package @panes/frame, which is not inside the file: take the kept text out.`)
    })

    it('stops at a file of another name, at a link, at a folder, at a text past the bound and at one that is not UTF-8', () => {
      expect(() => withKept('kept/named', { LICENSE: OF_THE_FRAME })).toThrow(`${KEPT_TEXTS}/LICENSE does not bear the name of a kept licence text: the text of a package at a version is kept as ${keptName('@scope/name', '1.2.3')}.`)
      const linked = folderOf('kept/linked', {})
      mkdirSync(linked, { recursive: true })
      symlinkSync(join(top, 'strangers/outside.txt'), join(linked, frameKept))
      expect(() => noticesOfTheViewer({ ...from, kept: linked }, [core, frame], [], list)).toThrow(`${KEPT_TEXTS}/${frameKept} is not a plain file: it is not read.`)
      expect(() => withKept('kept/folder', { [`${frameKept}/inner.txt`]: OF_THE_FRAME })).toThrow(`${KEPT_TEXTS}/${frameKept} is not a plain file: it is not read.`)
      expect(() => withKept('kept/long', { [frameKept]: 'a'.repeat(MOST_BYTES + 1) })).toThrow(`${KEPT_TEXTS}/${frameKept} is ${MOST_BYTES + 1} bytes long, over the ${MOST_BYTES} of a licence text.`)
      expect(() => withKept('kept/latin', { [frameKept]: Buffer.from([0x47, 0xe9]) })).toThrow(`${KEPT_TEXTS}/${frameKept} is not written in UTF-8.`)
    })

    it('makes no path of the name or the version of a package: it reads the licence of the app and the files of the kept folder, and no other', () => {
      const dots = found('..', '../outside', 'node_modules/dots', {})
      const outside = found('../../strangers/outside', '..', 'node_modules/leaves', {})
      const lines = keptList('glasswork-core: Glass-2.0\n@panes/frame: Glass-2.0; no licence file\n..: Glass-2.0; no licence file\n../../strangers/outside: Glass-2.0; no licence file')
      const kept = folderOf('kept/hostile', { [frameKept]: OF_THE_FRAME })
      // Where a path made of the two words would lead: beside the folder and out of it.
      folderOf('kept', { 'outside.txt': OUTSIDE })
      folderOf('strangers', { 'outside@...txt': OUTSIDE })
      vi.mocked(readFileSync).mockClear()
      const notices = noticesOfTheViewer({ ...from, kept }, [frame, dots, outside], [], lines)
      expect(vi.mocked(readFileSync).mock.calls.map(([file]) => String(file)).sort()).toEqual([join(kept, frameKept), join(top, 'repo/LICENSE'), join(top, 'repo/THIRD-PARTY-NOTICES.md')].sort())
      expect([times(notices, OUTSIDE), times(notices, OF_THE_FRAME), times(notices, BRINGS_NO_FILE)]).toEqual([0, 1, 3])
    })

    it('gives each of two versions of a package that both bring no licence file its own kept text', () => {
      const [first, second] = ['1.0.0', '2.0.0'].map((version) => found('sash', version, `node_modules/sash-${version}`, {}))
      const lines = keptList('sash: Glass-2.0; no licence file')
      const notices = withKept('kept/two', { [keptName('sash', '1.0.0')]: 'The sash as it first slid.\n', [keptName('sash', '2.0.0')]: 'The sash as it slides now.\n' }, [second, first], lines)
      expect(notices.indexOf('sash 1.0.0\n')).toBeLessThan(notices.indexOf('The sash as it first slid.\n'))
      expect(notices.indexOf('The sash as it first slid.\n')).toBeLessThan(notices.indexOf('sash 2.0.0\n'))
      expect(notices.indexOf('sash 2.0.0\n')).toBeLessThan(notices.indexOf('The sash as it slides now.\n'))
      expect(withKept('kept/two', {}, [first, second], lines)).toBe(notices)
    })
  })
})
