import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { marks } from '../block/blockTestkit'
import { licenceFilesOf, MOST_BYTES, noticesOfTheViewer, type PackageFound } from './licenceFiles.ts'
import { KEPT_LIST, keptList } from './packagesInside.ts'
import { BRINGS_NO_FILE } from './viewerNotices.ts'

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
  folderOf('repo', { LICENSE: 'The Glasswork licence\n\nCopyright (c) 2031 The Glasswork makers\n', 'src/art/official/aws/NOTICE.md': AWS, 'src/assets/fonts/dejavu-sans-mono/SUBSET.txt': `${PART}\n\n${MADE}\n`, 'src/assets/fonts/dejavu-sans-mono/LICENSE.txt': FONT })
  const found = (name: string, version: string, folder: string, files: Record<string, string>): PackageFound => ({ name, version, declares: 'Glass-2.0', folder: folderOf(`repo/${folder}`, { 'package.json': '{}', ...files }) })
  const core = found('glasswork-core', '2.0.1', 'node_modules/glasswork-core', { LICENSE: 'Cut it as you like.\n' })
  const coreInside = found('glasswork-core', '1.9.0', 'node_modules/@panes/frame/node_modules/glasswork-core', { LICENSE: 'Cut it as you liked.\n' })
  const frame = found('@panes/frame', '1.0.0', 'node_modules/@panes/frame', { 'README.md': 'No licence file here.' })
  const drawings = found('lucide-react', '4.4.0', 'node_modules/lucide-react', { LICENSE: DRAWINGS })
  const from = { top: join(top, 'repo'), name: 'Glasswork', version: '7.1.3' }
  const list = keptList('glasswork-core: Glass-2.0\n@panes/frame: Glass-2.0; no licence file\nlucide-react: Glass-2.0')
  const THREE = ['src/art/official/aws/first/a.ts', 'src/assets/fonts/dejavu-sans-mono/a.ttf', 'src/glyphs/data.ts']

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
})
