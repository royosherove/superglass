import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cardLines, CARD_SAYS } from '../../src/extend/packs/card'
import type { PackCard } from '../../src/extend/packs/card'
import { PACK_FILE, readManifest } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { readPack } from '../packs'
import { cardOf, lookAt } from './look'
import { lay, smallFile, SVG } from './testing/laid'
import type { Laid } from './testing/laid'

/**
 * A pack whose small file names views and rules among what it brings, as the two readers of a folder say it: the
 * reader of a pack that stands (a check, the list, the row of the tab) and the look before an install.
 */

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-of-view-and-rule-keys-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** The one sentence of the two keys, as the reader of the small file says it. */
function saidOfTheKeys(): string {
  const read = readManifest(smallFile('Tide tables', 'views', 'rules'))
  if (!read.ok) throw new Error(`refused: ${read.faults.join(' ')}`)
  expect(read.said.left).toHaveLength(1)
  return read.said.left[0]
}

type Said = Pick<PackRow, 'icons' | 'faults' | 'left'> & { card: string[] }
const said = ({ icons, faults, left }: PackRow, card: PackCard): Said => ({ icons, faults, left, card: cardLines(card).slice(1) })

/** The folder as the reader of a pack that stands says it, with the lines of its card under the first. */
function standing(folder: string): Said {
  const read = readPack(folder, path.basename(folder))
  return said(read.row, cardOf(read))
}

/** The folder as the look before an install says it: one pack, with the lines of its card under the first. */
function atInstall(folder: string): Said {
  const look = lookAt(folder)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  expect({ several: look.several, packs: look.packs.length }).toEqual({ several: false, packs: 1 })
  return said(look.packs[0].row, look.packs[0].card)
}

const folderOf = (name: string, holds: { [name: string]: Laid }): string => lay(path.join(root, name), holds)

describe('a pack whose small file names views and rules among what it brings', () => {
  it('beside one good picture: both readers take the picture, with no fault, and say the one sentence once under Left out', () => {
    const sentence = saidOfTheKeys()
    const folder = folderOf('tide-tables', { [PACK_FILE]: smallFile('Tide tables', 'views', 'icons', 'rules'), icons: { 'buoy.svg': SVG } })
    for (const read of [standing(folder), atInstall(folder)]) {
      expect({ icons: read.icons, faults: read.faults, left: read.left }).toEqual({ icons: ['buoy'], faults: [], left: [sentence] })
      expect(read.card.filter((line) => line.includes('Left out'))).toEqual([`  Left out: ${sentence}`])
      expect(read.card.filter((line) => line.includes('Fault'))).toEqual([])
    }
  })

  it('and nothing else: both readers say that the pack brings nothing, and the one sentence under Left out', () => {
    const sentence = saidOfTheKeys()
    const folder = folderOf('tide-rules', { [PACK_FILE]: smallFile('Tide rules', 'rules', 'views') })
    for (const read of [standing(folder), atInstall(folder)]) {
      expect({ icons: read.icons, faults: read.faults, left: read.left }).toEqual({ icons: [], faults: [CARD_SAYS.nothing], left: [sentence] })
      expect(read.card).toEqual([`  Fault: ${CARD_SAYS.nothing}`, `  Left out: ${sentence}`])
    }
  })
})
