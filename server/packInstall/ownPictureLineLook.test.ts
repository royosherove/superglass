import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXTENSION_LIMITS } from '../../src/extend/format'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { readPack } from '../packs'
import { lookAt } from './look'
import type { LookedPack } from './look'
import { lay, smallFile, SVG } from './testing/laid'
import { lies } from './testing/trees'
import { startInstall, writePack } from './write'

/**
 * The look before an install, of a shape with a picture of its own whose style says the font, a prompt or the
 * inks of its label: it says the line that the reader of a standing pack says, and the pack is written as its
 * twin without those words is. Held with the packs of a made-up saddler.
 */
const ID = 'harness-loft'
const NOW = new Date(Date.UTC(2031, 4, 9))
const BUCKLE = { name: 'Buckle card', hint: 'The buckles of one harness, a row each', group: 'Work and code', kind: 'note', style: { fill: '#e8dcc4', prompt: '%', inks: 'shell' } }
const BUCKLE_LINE = '"shapes/buckle-card.json": "style.prompt" and "style.inks" are for the shape as its outline: a shape placed with its own picture comes without them.'
const MOST = EXTENSION_LIMITS.problems
const EXAMPLES = fileURLToPath(new URL('../../examples/packs', import.meta.url))
/** The lines of this piece among what was left: each says where the words are lost. */
const mine = (left: readonly string[]): string[] => left.filter((line) => line.includes('placed with its own picture'))
const stem = (at: number): string => `rein-${String(at).padStart(2, '0')}`
const many = (count: number): Record<string, string> => Object.fromEntries(Array.from({ length: count }, (_, at) => [[`${stem(at)}.json`, JSON.stringify({ ...BUCKLE, name: `Rein ${at}` })], [`${stem(at)}.svg`, SVG]]).flat())

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'own-picture-line-look-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const packOf = (under: string, shapes: Record<string, string>): string => lay(path.join(root, under, ID), { [PACK_FILE]: smallFile('Harness loft', 'shapes'), shapes })

/** The one pack that a folder is, as a look shows it. */
function looked(folder: string): LookedPack {
  const look = lookAt(folder)
  if ('refused' in look || look.packs.length !== 1) throw new Error('the folder is not one pack')
  return look.packs[0]
}

describe('the look before an install, of a shape with its own picture that says words of its label', () => {
  it('takes the pack and the shape as before and says the line once under the name of the file', () => {
    const pack = looked(packOf('one', { 'buckle-card.json': JSON.stringify(BUCKLE), 'buckle-card.svg': SVG, 'buckle-twin.json': JSON.stringify(BUCKLE), 'loose-rein.svg': SVG }))
    expect(pack.row.faults).toEqual([])
    expect(pack.row.shapes).toEqual(['buckle-card', 'buckle-twin'])
    expect(mine(pack.row.left)).toEqual([BUCKLE_LINE])
  })

  it('says the same lines of this piece as the reader of a standing pack, of a folder with three such shapes', () => {
    const folder = packOf('three', many(3))
    const said = mine(looked(folder).row.left)
    expect(said).toHaveLength(3)
    expect(mine(readPack(folder, ID).row.left)).toEqual(said)
  })

  it('writes the same names and as many files as for the twin pack without the words, and the pack that then stands says the line once', async () => {
    const shapes = (style: object): Record<string, string> => ({ 'buckle-card.json': JSON.stringify({ ...BUCKLE, style }), 'buckle-card.svg': SVG })
    const names = async (under: string, style: object): Promise<{ written: string[]; left: string[] }> => {
      const workspace = fs.mkdirSync(path.join(root, `${under}-ws`), { recursive: true }) ?? path.join(root, `${under}-ws`)
      expect(await writePack(startInstall(workspace), looked(packOf(under, shapes(style))), null, NOW)).toEqual({ ok: true, moved: null })
      return { written: lies(workspace).map((line) => line.split(' ')[0]), left: readPack(path.join(workspace, 'packs', ID), ID).row.left }
    }
    const withWords = await names('with-words', BUCKLE.style)
    const without = await names('without', { fill: BUCKLE.style.fill })
    expect(withWords.written).toEqual(without.written)
    expect(withWords.written).toContain(`packs/${ID}/shapes/buckle-card.svg`)
    expect(mine(withWords.left)).toEqual([BUCKLE_LINE])
    expect(mine(without.left)).toEqual([])
  })

  it('of sixty such shapes says twelve lines and one that counts the rest: the line of a file that was left stands before them, the line of a picture that goes with no shape is counted in the rest', () => {
    const pack = looked(packOf('sixty', { ...many(60), 'aaa-torn.json': '{', 'loose-rein.svg': SVG }))
    expect(pack.row.shapes).toHaveLength(60)
    expect(pack.row.left).toHaveLength(MOST + 1)
    expect(pack.row.left[0]).toMatch(/^"shapes\/aaa-torn\.json" was left: /)
    expect(mine(pack.row.left)).toHaveLength(MOST - 1)
    expect(pack.row.left.at(-1)).toBe(`and ${60 + 2 - MOST} more.`)
    expect(Math.max(...pack.row.left.map((line) => line.length))).toBeLessThan(300)
  })

  it('says no line of this piece of any example pack of the repository, by either reader', () => {
    const packs = fs.readdirSync(EXAMPLES).map((id) => ({ id, folder: path.join(EXAMPLES, id) })).filter(({ folder }) => fs.existsSync(path.join(folder, PACK_FILE)))
    expect(packs.length).toBeGreaterThan(0)
    const said = packs.flatMap(({ id, folder }) => [...mine(readPack(folder, id).row.left), ...mine(looked(folder).row.left)])
    expect(said).toHaveLength(0)
  })
})
