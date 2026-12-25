import { renameSync, symlinkSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lookAtPackSets } from '../src/extend/icons/packSetsHere'
import { PACK_FILE, PACK_LIMITS } from '../src/extend/packs/manifest'
import { pictureOfShapeHere } from '../src/packs/shapesHere'
import { bytesOf, holdPackSetsOf, PACKS_FOLDER } from './packs'

/**
 * The way to read the picture of one listed shape, which a look at the packs of a workspace hands on: which file
 * it opens for which two names, and that it answers nothing for any file but the one that the look listed.
 */

const pictureOf = (fill: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${fill}"/></svg>`
const PICTURE = pictureOf('#2f6fde')
const OTHER_PICTURE = pictureOf('#c2410c')
const small = (name: string): string => JSON.stringify({ format: 'superglass-pack', version: 1, name, about: 'Made up for a row.', brings: { icons: { contract: 1 }, shapes: { contract: 1 } } })
const shape = (name: string): string => JSON.stringify({ name, hint: `Made up: ${name.toLowerCase()}`, group: 'Work and code', kind: 'box' })

/** One pack: a shape with a picture beside it, a shape with none, and a loose picture that is no shape's. */
const chandleryWith = (picture: string): Record<string, string> => ({
  [`chandlery/${PACK_FILE}`]: small('The chandlery'),
  'chandlery/icons/lantern.svg': PICTURE,
  'chandlery/shapes/dipping.json': shape('Dipping'),
  'chandlery/shapes/snuffer.json': shape('Snuffer'),
  'chandlery/shapes/snuffer.svg': picture,
})
const SNUFFER = 'chandlery/shapes/snuffer.svg'

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-picture-read-'))
})

afterAll(async () => {
  // The look of the last row is of a folder that goes now: the next look of this process hands nothing of it.
  holdPackSetsOf(path.join(root, 'nowhere'))
  lookAtPackSets()
  await rm(root, { recursive: true, force: true })
})

/** A new workspace of a row, with these files in its folder of packs. */
async function workspaceWith(name: string, files: Record<string, string>): Promise<string> {
  const dir = path.join(root, name)
  for (const [file, text] of Object.entries(files)) {
    const at = path.join(dir, PACKS_FOLDER, file)
    await mkdir(path.dirname(at), { recursive: true })
    await writeFile(at, text)
  }
  return dir
}

/** Names the workspace to the look, lets it look once, and answers the pictures that are opened from then on, by their paths under the folder of packs. */
function picturesOpenedIn(dir: string): string[] {
  const opened: string[] = []
  holdPackSetsOf(dir, (file, most, seen) => {
    if (file.endsWith('.svg')) opened.push(path.relative(path.join(dir, PACKS_FOLDER), file))
    return bytesOf(file, most, seen)
  })
  lookAtPackSets()
  return opened
}

/** The next turn of the process: the look reads the folder anew after it. */
const nextTurn = (): Promise<void> => new Promise((done) => setImmediate(done))

const snufferOf = (dir: string): string | null => pictureOfShapeHere('chandlery', 'snuffer', dir)

describe('the way to read the picture of one listed shape', () => {
  it('opens the picture through the reader of bytes that the look was handed, once for each asking; the look itself opens none', async () => {
    const dir = await workspaceWith('opens', chandleryWith(PICTURE))
    const opened = picturesOpenedIn(dir)
    expect(opened).toEqual([])
    expect([snufferOf(dir), snufferOf(dir)]).toEqual([PICTURE, PICTURE])
    expect(opened).toEqual([SNUFFER, SNUFFER])
  })

  it('answers the text without a byte order mark', async () => {
    const dir = await workspaceWith('marked', chandleryWith(String.fromCodePoint(0xfeff) + PICTURE))
    picturesOpenedIn(dir)
    expect(snufferOf(dir)).toBe(PICTURE)
  })

  it('answers nothing for a picture whose bytes are no UTF-8 text', async () => {
    const dir = await workspaceWith('bytes', chandleryWith(PICTURE))
    await writeFile(at(dir, SNUFFER), Buffer.concat([Buffer.from(PICTURE.replace('</svg>', '<!-- ')), Buffer.from([0xc3, 0x28]), Buffer.from(' --></svg>')]))
    picturesOpenedIn(dir)
    expect(snufferOf(dir)).toBeNull()
  })

  it('opens no file for two names that the look did not list as a shape with a picture', async () => {
    const dir = await workspaceWith('names', chandleryWith(PICTURE))
    const opened = picturesOpenedIn(dir)
    const notListed = [
      ['chandlery', 'dipping'],
      ['chandlery', 'lantern'],
      ['chandlery', '../icons/lantern'],
      ['chandlery', 'snuffer.svg'],
      ['chandlery', path.join(dir, PACKS_FOLDER, 'chandlery', 'shapes', 'snuffer')],
      ['chandlery', '__proto__'],
      ['glassworks', 'snuffer'],
      ['..', 'snuffer'],
      ['chandlery/shapes', 'snuffer'],
      ['__proto__', 'constructor'],
    ]
    for (const [folder, file] of notListed) expect(pictureOfShapeHere(folder, file, dir), `${folder} ${file}`).toBeNull()
    expect(opened).toEqual([])
  })

  const at = (dir: string, file: string): string => path.join(dir, PACKS_FOLDER, file)
  const changes: [string, (dir: string) => Promise<void> | void][] = [
    ['written again with the same count of bytes', (dir) => writeFile(at(dir, SNUFFER), OTHER_PICTURE)],
    ['grown', (dir) => appendFile(at(dir, SNUFFER), '\n')],
    ['grown past the most that a picture may be', (dir) => writeFile(at(dir, SNUFFER), PICTURE.padEnd(PACK_LIMITS.svgBytes + 1, ' '))],
    ['another file that was moved into its place', (dir) => renameSync(at(dir, 'chandlery/icons/lantern.svg'), at(dir, SNUFFER))],
    [
      'a link in its place',
      (dir) => {
        renameSync(at(dir, SNUFFER), at(dir, 'chandlery/shapes/aside.txt'))
        symlinkSync(at(dir, 'chandlery/icons/lantern.svg'), at(dir, SNUFFER))
      },
    ],
    ['gone', (dir) => renameSync(at(dir, SNUFFER), at(dir, 'chandlery/shapes/aside.txt'))],
  ]

  it.each(changes)('answers nothing for a picture that is, since the look listed it, %s', async (_what, change) => {
    const dir = await workspaceWith(`changed-${changes.findIndex(([, one]) => one === change)}`, chandleryWith(PICTURE))
    picturesOpenedIn(dir)
    expect(snufferOf(dir)).toBe(PICTURE)
    await change(dir)
    expect(snufferOf(dir)).toBeNull()
  })

  it('reads a picture that was written again once the look of a later turn has listed it as it stands', async () => {
    const dir = await workspaceWith('later', chandleryWith(PICTURE))
    picturesOpenedIn(dir)
    await writeFile(at(dir, SNUFFER), OTHER_PICTURE)
    expect(snufferOf(dir)).toBeNull()
    await nextTurn()
    lookAtPackSets()
    expect(snufferOf(dir)).toBe(OTHER_PICTURE)
  })

  it('reads for the workspace that was named last alone: the one before is answered nothing and none of its pictures is opened', async () => {
    const first = await workspaceWith('first', chandleryWith(PICTURE))
    const second = await workspaceWith('second', chandleryWith(OTHER_PICTURE))
    const openedOfFirst = picturesOpenedIn(first)
    holdPackSetsOf(second)
    expect([snufferOf(first), snufferOf(second)], 'named and not looked at yet').toEqual([null, null])
    lookAtPackSets()
    expect([snufferOf(first), snufferOf(second)]).toEqual([null, OTHER_PICTURE])
    expect(openedOfFirst).toEqual([])
  })
})
