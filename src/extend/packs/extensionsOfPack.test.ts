import { describe, expect, it } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { markWritten } from '../../model/formatMarks'
import { NAME } from '../../name.mjs'
import { CARD_SAYS } from './card'
import { LEFT_SAYS } from './leftSays'
import { COPIED_KINDS, FOLDER_KINDS, PACK_FILE, PACK_LIMITS, readManifest, SERVED_KINDS } from './manifest'
import type { PackKind } from './manifest'
import { extensionFilesCounted, judgeEntries, leftSaid } from './tree'
import type { EntryKind, PackEntry } from './tree'

/**
 * A pack that says that it brings extensions: what the reader of its small file takes of the key, and how the
 * judge counts the files of its folder "extensions" by their names and their listing alone.
 */

const [END, EARLIER_END] = fileEndsRead('extension')
const CONTRACT = { contract: 1 }
const small = (brings: Record<string, unknown>): string => JSON.stringify({ format: markWritten('pack'), version: 1, name: 'Pottery', brings })
const notKnown = (key: string): string => `This pack brings ${JSON.stringify(key)}, which this ${NAME.display} does not know: it was left. Update ${NAME.display} to take it.`
const said = (text: string, kinds: readonly PackKind[]): { brings: PackKind[]; left: string[] } => {
  const read = readManifest(text, kinds)
  if (!read.ok) throw new Error(read.faults.join(' '))
  return { brings: read.said.brings, left: read.said.left }
}

const SMALL: PackEntry = { path: PACK_FILE, kind: 'file', bytes: 140 }
const KILN: PackEntry = { path: 'shapes/kiln.json', kind: 'file', bytes: 300 }
const inExtensions = (name: string, bytes: number | null = 900, kind: EntryKind = 'file'): PackEntry => ({ path: `extensions/${name}`, kind, bytes })
const file = (stem: string, bytes: number | null = 900): PackEntry => inExtensions(`${stem}${END}`, bytes)
const SAYS_EXTENSIONS: readonly PackKind[] = ['shapes', 'extensions']

function judged(entries: readonly PackEntry[], brings: readonly PackKind[] = SAYS_EXTENSIONS) {
  const read = judgeEntries(entries, brings)
  if (!read.ok) throw new Error(read.fault)
  return { files: read.files.map(({ as }) => as), counted: read.extensionsOfPack, left: read.left }
}

describe('the key "extensions" of a pack\'s small file', () => {
  it('is taken at contract 1 by a reader of a folder of this computer, with nothing left', () => {
    expect(FOLDER_KINDS).toEqual([...SERVED_KINDS, 'extensions'])
    expect(said(small({ shapes: CONTRACT, extensions: CONTRACT }), FOLDER_KINDS)).toEqual({ brings: ['shapes', 'extensions'], left: [] })
  })

  it.each([
    ['the reader of a copied pack in the page', COPIED_KINDS],
    ['a reader that is handed no folder of extensions', SERVED_KINDS],
  ])('is a kind that is not known to %s', (_reader, kinds) => {
    expect(said(small({ icons: CONTRACT, extensions: CONTRACT }), kinds)).toEqual({ brings: ['icons'], left: [notKnown('extensions')] })
  })

  it.each([[7], ['one'], [null], [[CONTRACT]], [{}], [{ contract: 0 }], [{ contract: 1.5 }], [{ contract: '1' }]])('keeps the sentence of a kind that is not known where %j stands under it, and that is no fault', (under) => {
    expect(said(small({ shapes: CONTRACT, extensions: under }), FOLDER_KINDS)).toEqual({ brings: ['shapes'], left: [notKnown('extensions')] })
  })

  it.each([[99, '99'], [1e308, '1e+308']])('leaves a later contract (%j) as it leaves one of every kind', (contract, written) => {
    expect(said(small({ shapes: CONTRACT, extensions: { contract } }), FOLDER_KINDS)).toEqual({
      brings: ['shapes'],
      left: [`The extensions of this pack were written for contract ${written}; this app reads contract 1 of a pack's extensions: they were left. Update ${NAME.display} to take them.`],
    })
  })

  it.each(['Extensions', 'extensions ', ' extensions', 'extension'])('is the key to the letter: %j is a kind that is not known', (key) => {
    expect(said(small({ shapes: CONTRACT, [key]: CONTRACT }), FOLDER_KINDS)).toEqual({ brings: ['shapes'], left: [notKnown(key)] })
  })

  it('is not in the example that a refused file is shown: the example names what an install writes', () => {
    const read = readManifest('no json', FOLDER_KINDS)
    expect(read).toEqual(readManifest('no json', SERVED_KINDS))
    expect(read.ok ? '' : read.faults.join(' ')).not.toContain('extensions')
  })
})

describe('the files of the folder "extensions" of a pack, as its judge counts them', () => {
  it('counts 2 of a pack that says extensions, under either ending that is read, and hands none of them among the files', () => {
    expect(judged([SMALL, KILN, file('glaze'), inExtensions(`firing${EARLIER_END}`)])).toEqual({ files: [PACK_FILE, 'shapes/kiln.json'], counted: 2, left: {} })
  })

  it('counts 12 of 13 and leaves the last by a reason of its own', () => {
    const thirteen = Array.from({ length: 13 }, (_, at) => file(`view-${at}`))
    expect(judged([SMALL, KILN, ...thirteen])).toMatchObject({ counted: PACK_LIMITS.extensionFiles, left: { 'many-extensions': 1 } })
  })

  it('counts a file of 200,000 bytes and leaves one of 200,001 as heavy', () => {
    expect(judged([SMALL, KILN, file('wide', PACK_LIMITS.extensionBytes), file('wider', PACK_LIMITS.extensionBytes + 1)])).toMatchObject({ counted: 1, left: { 'heavy-extensions': 1 } })
  })

  it('gives a heavy file one of the 12 places: of 13 with one heavy, 11 are counted', () => {
    const thirteen = Array.from({ length: 13 }, (_, at) => file(`view-${String(at).padStart(2, '0')}`, at === 0 ? PACK_LIMITS.extensionBytes + 1 : 900))
    expect(judged([SMALL, KILN, ...thirteen])).toMatchObject({ counted: 11, left: { 'heavy-extensions': 1, 'many-extensions': 1 } })
  })

  it('says nothing of a pack that says extensions and holds no such folder', () => {
    expect(judged([SMALL, KILN])).toEqual({ files: [PACK_FILE, 'shapes/kiln.json'], counted: 0, left: {} })
  })

  it('counts none where the pack does not say extensions, or has no small file: such a name is a file elsewhere', () => {
    expect(judged([SMALL, KILN, file('glaze')], ['shapes'])).toEqual({ files: [PACK_FILE, 'shapes/kiln.json'], counted: 0, left: { elsewhere: 1 } })
    expect(judged([file('glaze')], SAYS_EXTENSIONS)).toEqual({ files: [], counted: 0, left: { elsewhere: 1 } })
  })

  it('counts a name by its ending to the letter and by what stands under it, and leaves every other by its reason', () => {
    const hostile = [
      file('__proto__'),
      file('constructor'),
      file(`zq${String.fromCharCode(10)}b`),
      file(`zq${String.fromCharCode(8203)}b`),
      file(`zq${String.fromCharCode(8238)}b`),
      file(`zq${'n'.repeat(300)}`),
      inExtensions(`zq-loud${END.toUpperCase()}`),
      inExtensions(`.zq-hidden${END}`),
      inExtensions('zq-notes.txt'),
      inExtensions(`zq-deeper/zq-inside${END}`),
      inExtensions(`zq-linked${END}`, null, 'link'),
      inExtensions(`zq-folder${END}`, null, 'other'),
      file('Zq-twin'),
      file('zq-twin'),
    ]
    const { files, counted, left } = judged([SMALL, KILN, ...hostile])
    expect(files).toEqual([PACK_FILE, 'shapes/kiln.json'])
    expect(counted).toBe(3)
    expect(left).toEqual({ unseen: 3, long: 1, elsewhere: 4, links: 1, unknown: 1, twins: 1 })
    // Every made-up name holds the letters zq, in some capitals: no sentence says a name.
    for (const sentence of leftSaid(left)) expect(sentence).not.toMatch(/zq|__proto__|constructor/i)
  })

  it('asks the size of 12 names at the most, however many the folder holds', () => {
    const names = Array.from({ length: 10_000 }, (_, at) => ({ name: `view-${at}${END}`, kind: 'file' as const }))
    let asked = 0
    const { count, left } = extensionFilesCounted(names, () => ((asked += 1), 900))
    expect({ count, left, asked }).toEqual({ count: 12, left: { 'many-extensions': 9_988 }, asked: 12 })
  })
})

describe('what is said of the extension files of a pack', () => {
  const fromTheMenu = (sentence: string): string => sentence.slice(sentence.indexOf(': add '))

  it('is one line with the count and the two ways to add a file, worded as the card words them for a folder of extension files', () => {
    expect(LEFT_SAYS.extensionsNotAdded(2)).toBe(`2 extension files in its folder "extensions" were not added: add each with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>.`)
    expect(LEFT_SAYS.extensionsNotAdded(1)).toBe(`1 extension file in its folder "extensions" was not added: add it with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>.`)
    for (const count of [1, 2, 12]) expect(fromTheMenu(LEFT_SAYS.extensionsNotAdded(count))).toBe(fromTheMenu(CARD_SAYS.extensionFiles(count)))
  })

  it('has room in a row of the app with its largest count', () => {
    expect(LEFT_SAYS.extensionsNotAdded(PACK_LIMITS.extensionFiles).length).toBeLessThan(200)
  })

  it('says each bound in a sentence of its own', () => {
    expect(leftSaid({ 'many-extensions': 3, 'heavy-extensions': 1 })).toEqual(['3 extension files more were left: 12 is the most a pack brings.', '1 extension file was left: an extension file of a pack may be 200,000 bytes.'])
  })
})
