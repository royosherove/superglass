import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PACK_FILE, readManifest, SERVED_KINDS } from './manifest'
import type { PackKind } from './manifest'

/**
 * Each folder of packs that this repository ships: the kinds that its road reads, whether that road is the app's
 * own (src/packs/take.ts reads a pack that comes with the app so; the server reads the examples as copied packs),
 * and how many packs lie in it.
 */
const FOLDERS: [folder: string, kinds: readonly PackKind[], ofTheApp: boolean, packs: number][] = [
  ['builtin', ['shapes', 'iconSet'], true, 45],
  ['examples/packs', SERVED_KINDS, false, 2],
]

const CHANGED = 'What the small file of a shipped pack says has changed. Where that is meant, run this file with -u and read the difference of the kept text.'

function smallFilesOf(folder: string): [pack: string, text: string][] {
  return readdirSync(resolve(folder))
    .sort()
    .filter((pack) => existsSync(resolve(folder, pack, PACK_FILE)))
    .map((pack) => [pack, readFileSync(resolve(folder, pack, PACK_FILE), 'utf8')])
}

describe('the small file of every pack that this repository ships', () => {
  const read = FOLDERS.map(([folder, kinds, ofTheApp]) => smallFilesOf(folder).map(([pack, text]) => `${folder}/${pack}\t${JSON.stringify(readManifest(text, kinds, PACK_FILE, ofTheApp))}`))

  it('is found in each folder as often as packs lie there, 47 in all', () => {
    expect(read.map((rows) => rows.length)).toEqual(FOLDERS.map(([, , , packs]) => packs))
    expect(read.flat()).toHaveLength(47)
  })

  it('is read as the kept text says, to the byte', async () => {
    await expect(`${read.flat().join('\n')}\n`, CHANGED).toMatchFileSnapshot('./shippedSmallFiles.kept.txt')
  })
})
