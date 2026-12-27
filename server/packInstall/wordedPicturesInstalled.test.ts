import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { pictureWorded } from '../../src/extend/packs/wordedPictures'
import { picturesNotDrawn, readPack } from '../packs'
import { cardOf, lookAt } from './look'
import type { LookedPack } from './look'
import { lay, smallFile, SVG } from './testing/laid'
import { startInstall, WRITE_SAYS, writePack } from './write'

/**
 * An install of a pack whose pictures hold a word: the picture of a shape and a picture to place are written as
 * svg and path alone, the card of the look says what was laid, and the folder that was written reads again as
 * the pack that was shown. Held with the packs of a made-up cooper.
 */

/** How often the reader of the words was asked, by the text that it was handed. */
const reader = vi.hoisted(() => ({ asked: new Map<string, number>() }))
vi.mock('../../src/extend/packs/wordedPictures', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/extend/packs/wordedPictures')>()
  return {
    ...real,
    pictureWorded: (text: string) => {
      reader.asked.set(text, (reader.asked.get(text) ?? 0) + 1)
      return real.pictureWorded(text)
    },
  }
})

const ID = 'cooperage'
const NOW = new Date(Date.UTC(2032, 2, 14))
const XMLNS = 'xmlns="http://www.w3.org/2000/svg"'
const worded = (letters: string): string => `<svg ${XMLNS} viewBox="0 0 120 80"><rect x="4" y="4" width="112" height="72" fill="#e9dcc3" data-role="body"/><text x="12" y="48" font-size="14" fill="#3b2a1a" data-raise="1">${letters}</text></svg>`
const STAVE = JSON.stringify({ name: 'Stave rack', hint: 'The staves of one cask, drying', group: 'Work and code', kind: 'box' })
const CASK = worded('Cask')
const HOOP = worded('Hoop 9')
const LONG = worded('h'.repeat(41))

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'worded-pictures-installed-'))
})

beforeEach(() => reader.asked.clear())

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const packOf = (under: string, shapePicture: string, icon: string): string =>
  lay(path.join(root, under, ID), { [PACK_FILE]: smallFile('Cooperage', 'shapes', 'icons'), shapes: { 'stave-rack.json': STAVE, 'stave-rack.svg': shapePicture }, icons: { 'hoop.svg': icon } })

function looked(folder: string): LookedPack {
  const look = lookAt(folder)
  if ('refused' in look || look.packs.length !== 1) throw new Error('the folder is not one pack')
  return look.packs[0]
}

const workspaceOf = (under: string): string => {
  const workspace = path.join(root, `${under}-ws`)
  fs.mkdirSync(workspace, { recursive: true })
  return workspace
}
const writtenAt = (workspace: string, file: string): string => fs.readFileSync(path.join(workspace, 'packs', ID, file), 'utf8')
/** Whether a text is svg, rect and path elements and nothing else. */
const drawingAlone = (text: string): boolean => text.replace(/<(svg|rect|path)\b[^<>]*>|\s/g, '') === '</svg>'

describe('the look before an install, of a pack whose pictures hold a word', () => {
  it('says on the card what became of the words of both pictures, and marks each file whose words were laid', () => {
    const pack = looked(packOf('shown', CASK, HOOP))
    expect(pack.row.faults).toEqual([])
    expect(pack.card.picturesWords).toMatch(/^2 <text> elements were laid as \d+ paths of the outlines of 10 letters /)
    expect(pack.files.filter((file) => file.worded).map((file) => file.as).sort()).toEqual(['icons/hoop.svg', 'shapes/stave-rack.svg'])
    expect(pack.row.left.join(' ')).not.toContain('left:')
  })

  it('asks the reader of the words once for each picture', () => {
    looked(packOf('once', CASK, HOOP))
    expect([...reader.asked].map(([text, times]) => [text === CASK ? 'cask' : text === HOOP ? 'hoop' : 'other', times]).sort()).toEqual([['cask', 1], ['hoop', 1]])
  })

  it('carries no word of what was laid for a pack without a text element, and marks no file', () => {
    const pack = looked(packOf('plain', SVG, SVG))
    expect('picturesWords' in pack.card).toBe(false)
    expect(pack.files.some((file) => 'worded' in file)).toBe(false)
  })

  it('leaves a picture with a word of 41 letters by the reason of the words, and takes the rest of the pack', () => {
    const pack = looked(packOf('long', LONG, HOOP))
    expect(pack.row.faults).toEqual([])
    expect(pack.row.left.join(' ')).toContain('1 picture was left: "shapes/stave-rack.svg" holds a word that cannot be kept: one line of plain letters, in no group, 40 at most, 200 a picture.')
    expect(pack.files.map((file) => file.as)).not.toContain('shapes/stave-rack.svg')
    expect(pack.card.picturesWords).toMatch(/^1 <text> element was laid /)
  })
})

describe('an install of a pack whose pictures hold a word', () => {
  it('writes both pictures as svg and path alone, and the folder that it wrote reads again as the pack that was shown', async () => {
    const pack = looked(packOf('written', CASK, HOOP))
    const workspace = workspaceOf('written')
    expect(await writePack(startInstall(workspace), pack, null, NOW)).toEqual({ ok: true, moved: null })
    const pictures = ['shapes/stave-rack.svg', 'icons/hoop.svg'].map((file) => writtenAt(workspace, file))
    for (const text of pictures) {
      expect(drawingAlone(text)).toBe(true)
      expect(text).toContain('<path d="')
      expect(pictureWorded(text)).toEqual({ words: 'none', text })
    }
    const stands = readPack(path.join(workspace, 'packs', ID), ID)
    const { picturesWords, ...shown } = pack.card
    expect(picturesWords).toBeDefined()
    expect({ ...cardOf(stands), left: [] }).toEqual({ ...shown, left: [] })
    expect(picturesNotDrawn(stands)).toEqual({ icons: [], shapes: [], left: [], redrawn: [] })
  })

  it('still refuses a folder that changed after it was shown, in the sentence of the writer', async () => {
    const folder = packOf('changed', CASK, HOOP)
    const pack = looked(folder)
    fs.writeFileSync(path.join(folder, 'icons', 'hoop.svg'), worded('Hoop 8'))
    expect(await writePack(startInstall(workspaceOf('changed')), pack, null, NOW)).toEqual({ ok: false, said: WRITE_SAYS.changed })
  })
})
