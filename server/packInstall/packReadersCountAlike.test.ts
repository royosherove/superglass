import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { fileEndsRead } from '../../src/model/fileEnds'
import { readPack } from '../packs'
import { lookAt } from './look'
import { lay, readsEverything, smallFile } from './testing/laid'

/**
 * One folder "extensions" on a disk, as its two readers count it: the reader of a pack that stands and the look
 * before an install. Where a listed name cannot be asked what it is, both say the same count.
 */

const [END] = fileEndsRead('extension')
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const NEVER_READ = '{ "format": "made-up" }'

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-readers-count-alike-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A pack "pottery" with one shape that says that it brings extensions, with an empty folder of them. */
function pottery(under: string): { folder: string; extensions: string } {
  const folder = lay(path.join(root, under, 'pottery'), { [PACK_FILE]: smallFile('Pottery', 'shapes', 'extensions'), shapes: { 'kiln.json': KILN }, extensions: {} })
  return { folder, extensions: path.join(folder, 'extensions') }
}

/** The line with the count as each reader says it, the reader of a standing pack first; nothing where a reader says none. */
function counts(folder: string): (string | undefined)[] {
  const look = lookAt(folder)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  const lineOf = (left: readonly string[]): string | undefined => left.find((sentence) => sentence.includes('not added'))
  return [lineOf(readPack(folder, 'pottery').row.left), lineOf(look.packs[0].row.left)]
}

/** The bytes of a name that is no UTF-8 text: a letter, a byte that begins nothing, then the rest. */
const noText = (stem: string): Buffer => Buffer.concat([Buffer.from(stem), Buffer.from([0xff]), Buffer.from(END)])

describe('the two readers of one folder "extensions" on a disk', () => {
  it('three names that are no UTF-8 beside two files: both count 2', () => {
    const { folder, extensions } = pottery('no-text')
    for (const stem of ['a', 'b', 'c']) fs.writeFileSync(Buffer.concat([Buffer.from(extensions + path.sep), noText(stem)]), NEVER_READ)
    lay(extensions, { [`glaze${END}`]: NEVER_READ, [`wheel${END}`]: NEVER_READ })
    expect(fs.readdirSync(extensions)).toHaveLength(5)
    expect(counts(folder)).toEqual([LEFT_SAYS.extensionsNotAdded(2), LEFT_SAYS.extensionsNotAdded(2)])
  })

  it('thirteen names that are no UTF-8 before two files: both count none and say that three names were not looked at', () => {
    const { folder, extensions } = pottery('no-text-thirteen')
    for (let at = 0; at < 13; at += 1) fs.writeFileSync(Buffer.concat([Buffer.from(extensions + path.sep), noText(`a${String(at).padStart(2, '0')}`)]), NEVER_READ)
    lay(extensions, { [`glaze${END}`]: NEVER_READ, [`wheel${END}`]: NEVER_READ })
    expect(fs.readdirSync(extensions)).toHaveLength(15)
    expect(counts(folder)).toEqual([undefined, undefined])
    const look = lookAt(folder)
    if ('refused' in look) throw new Error(`refused: ${look.refused}`)
    const unasked = LEFT_SAYS.unaskedExtensions(3)
    expect([readPack(folder, 'pottery').row.left.includes(unasked), look.packs[0].row.left.includes(unasked)]).toEqual([true, true])
  })

  it.skipIf(readsEverything)('a folder that may be listed and not entered: both count none', () => {
    const { folder, extensions } = pottery('not-entered')
    lay(extensions, { [`glaze${END}`]: NEVER_READ, [`wheel${END}`]: NEVER_READ })
    fs.chmodSync(extensions, 0o444)
    try {
      expect(fs.readdirSync(extensions)).toHaveLength(2)
      expect(counts(folder)).toEqual([undefined, undefined])
    } finally {
      fs.chmodSync(extensions, 0o755)
    }
  })
})
