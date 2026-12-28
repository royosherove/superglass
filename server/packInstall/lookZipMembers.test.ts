import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { EXTENSION_FORMAT } from '../../src/extend/format'
import { workOf } from '../../src/extend/kinds'
import { readArchive } from '../../src/extend/packs/archive'
import { LEFT_SAYS, MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { PACK_FILE, PACK_FILES_READ, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { countAnew, unpackCalls } from '../../src/extend/packs/testing/roomOfReading'
import { judgeEntries } from '../../src/extend/packs/tree'
import { kindsWithRow } from '../../src/extend/ways'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { entriesOf, repositoryZip, TOP, zipOfEntries } from '../../src/solid/model/testing/repositoryZip'
import type { Held, Kept } from '../../src/solid/model/testing/repositoryZip'
import type { Packed } from '../../src/solid/model/testing/zipFile'
import { sha256Of } from '../linkedCopies'
import { lookAt, LOOK_LIMITS } from './look'
import type { Looked, LookedPack, MemoryPack } from './look'
import { lookAtZip } from './lookZip'
import { lay, smallFile, SVG } from './testing/laid'

/**
 * The views and rules of a pack in the zip of a repository, as the look before an install reads them: what the
 * look of a folder of this computer answers of the same files, each file through the one door, nothing written.
 */

vi.mock('../../src/solid/model/zip', async (original) => (await import('../../src/extend/packs/testing/roomOfReading')).countedZip(await original<typeof import('../../src/solid/model/zip')>()))

const [END, EARLIER_END] = fileEndsRead('extension')
const BOUND = PACK_LIMITS.extensionBytes
const MB = 1024 * 1024

/** A view of our own making: what each loom of a mill took in a run. */
const bobbins = (id = 'x-bobbins'): Record<string, unknown> => ({
  format: EXTENSION_FORMAT,
  version: 1,
  id,
  kind: 'view',
  contract: 1,
  name: 'Bobbins',
  about: 'What each loom took in a run.',
  content: { icon: 'coins', plays: 'load', lens: 'cost', card: { say: '{measure.cost} in all.' }, dock: { title: 'Bobbins', blocks: [{ block: 'table', of: 'shapes', columns: ['name', 'cost'] }] } },
})

/** A rule of our own making: an agent does not ship cloth with no check before it. */
const dyedFirst = (id = 'x-dyed-first'): Record<string, unknown> => ({
  format: EXTENSION_FORMAT,
  version: 1,
  id,
  kind: 'rule',
  contract: 1,
  name: 'Dyed first',
  about: 'An agent should not ship cloth with no check before it.',
  content: { level: 'warning', shapes: { does: 'agent' }, reaches: { concept: ['production'] }, without: { concept: 'approval-gate' }, say: '{name} ships to {to} with no check before it.' },
})

const VIEW = JSON.stringify(bobbins())
const RULE = JSON.stringify(dyedFirst())
const VIEW_FILE = `x-bobbins${END}`
const RULE_FILE = `x-dyed-first${END}`
/** What the look of a zip answered of a pack "mill" that does not say extensions, before the folder "extensions" was read of a zip: the SHA-256 of its answer. */
const BEFORE = 'c5ee7aed0b816ff37463e6d6220f54a21cd8cf03335dd7ac5bb96c1d242b70da'
const notKnown = (key: string): string => `This pack brings ${JSON.stringify(key)}, which this ${NAME.display} does not know: it was left. Update ${NAME.display} to take it.`

/** A pack "mill" with one picture; it says that it brings pictures and `more`, and holds `extensions` under that name. */
const mill = (extensions: Held[string] | null, ...more: string[]): Held => ({ [PACK_FILE]: smallFile('Mill', 'icons', ...more), icons: { 'loom.svg': SVG }, ...(extensions !== null && { extensions }) })
const saysThem = (extensions: Held[string] | null): Held => mill(extensions, 'extensions')

let root: string
let made = 0

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'look-zip-members-'))
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** What a look says, with the members of each pack; but the mark of a row, which moves with the time of a file, and where the files lie. */
const said = (look: Looked<LookedPack | MemoryPack>): { notLookedAt: number; said: string[]; packs: { row: MemoryPack['row']; card: MemoryPack['card']; members: MemoryPack['members'] }[] } => ({
  notLookedAt: look.notLookedAt,
  said: look.said,
  packs: look.packs.map(({ row, card, files, members }) => ({ row: { ...row, mark: '' }, card, files: files.map(({ as, kind, sha256 }) => [as, kind, sha256]), members })),
})

async function ofBlob(zip: Blob, named: string): Promise<ReturnType<typeof said>> {
  const look = await lookAtZip(zip, [named], 'top')
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  const [folder] = look.folders
  if ('refused' in folder) throw new Error(`refused: ${folder.refused}`)
  return said(folder)
}

const ofZip = async (repository: Held, named: string): Promise<ReturnType<typeof said>> => ofBlob(await repositoryZip(repository), named)

/** Bytes that a row lays in the place of a file, where a text cannot say them: by the path of the file under the top. */
type Raw = Record<string, Uint8Array>

function onDisk(repository: Held, named: string, raw: Raw = {}): ReturnType<typeof said> {
  made += 1
  const top = lay(path.join(root, `case-${made}`, 'top'), repository)
  for (const [file, bytes] of Object.entries(raw)) fs.writeFileSync(path.join(top, file), bytes)
  const look = lookAt(path.join(top, named))
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  return said(look)
}

/** The zip of a repository that holds this, each of its entries as `turned` hands it on. */
const zipWith = async (repository: Held, turned: (entry: Packed, file: string) => Packed): Promise<Blob> => zipOfEntries((await entriesOf(TOP, repository)).slice(1).map((entry) => turned(entry, entry.name.slice(TOP.length + 1))))

const thirteen = Object.fromEntries(Array.from({ length: PACK_LIMITS.extensionFiles + 1 }, (_, n) => [`x-view-${String(n).padStart(2, '0')}${END}`, JSON.stringify(bobbins(`x-view-${String(n).padStart(2, '0')}`))]))

describe('one pack that says extensions, laid in a folder and made a zip, is looked at the same', () => {
  it.each<[string, Held[string] | null]>([
    ['with a view and a rule', { [VIEW_FILE]: VIEW, [RULE_FILE]: RULE }],
    ['with a file that the door refuses', { [VIEW_FILE]: VIEW, [`x-torn${END}`]: 'no json' }],
    ['with thirteen files', thirteen],
    ['with a file of 200,001 bytes', { [VIEW_FILE]: VIEW, [`x-wide${END}`]: BOUND + 1 }],
    ['with a link and a folder in "extensions"', { [VIEW_FILE]: VIEW, [`x-linked${END}`]: { link: VIEW_FILE }, [`x-folder${END}`]: { [RULE_FILE]: RULE } }],
    ['with no folder "extensions"', null],
    ['with an empty one', {}],
  ])('%s', async (_, extensions) => {
    const tree = { mill: saysThem(extensions) }
    const zip = await ofZip(tree, 'mill')
    expect(zip).toEqual(onDisk(tree, 'mill'))
    expect(zip.packs[0].row.left).not.toContain(notKnown('extensions'))
  })

  it('hands the view and the rule as members, each with the SHA-256 of its bytes, and says the count of both files', async () => {
    const [{ row, card, members }] = (await ofZip({ mill: saysThem({ [VIEW_FILE]: VIEW, [RULE_FILE]: RULE }) }, 'mill')).packs
    expect(members?.map(({ member, sha256 }) => [member.extension.id, member.extension.kind, sha256])).toEqual([
      ['x-bobbins', 'view', sha256Of(VIEW)],
      ['x-dyed-first', 'rule', sha256Of(RULE)],
    ])
    expect([row.faults, row.left, card.left]).toEqual([[], [LEFT_SAYS.extensionsNotAdded(2)], [LEFT_SAYS.extensionsNotAdded(2)]])
  })

  it('a pack that says the key and brings nothing else is told what the same pack in a folder is told', async () => {
    const tree = { mill: { [PACK_FILE]: smallFile('Mill', 'extensions'), extensions: { [VIEW_FILE]: VIEW } } }
    const zip = await ofZip(tree, 'mill')
    expect(zip).toEqual(onDisk(tree, 'mill'))
    expect(zip.packs[0].row.faults.length).toBe(1)
  })
})

describe('a pack of a zip that does not say extensions, or says them in a form that is not read', () => {
  it.each<[string, Held[string], string]>([
    ['two files', { [VIEW_FILE]: VIEW, [RULE_FILE]: RULE }, BEFORE],
    ['1,000 names', Object.fromEntries(Array.from({ length: 1_000 }, (_, n) => [`x-${n}${END}`, VIEW])), BEFORE],
    ['files of 200,000 bytes', Object.fromEntries(Array.from({ length: 12 }, (_, n) => [`x-${n}${END}`, BOUND])), BEFORE],
  ])('holds a folder "extensions" with %s: the answer is the answer of before, to the byte', { timeout: 120_000 }, async (_, extensions, before) => {
    expect(sha256Of(JSON.stringify(await ofZip({ mill: mill(extensions) }, 'mill')))).toBe(before)
  })

  it.each([[7], ['one'], [null], [[{ contract: 1 }]], [{}], [{ contract: 0 }], [{ contract: 1.5 }]])('says %j under the key: the sentence of a kind that is not known, no count and no member', async (under) => {
    const small = JSON.stringify({ ...(JSON.parse(smallFile('Mill', 'icons')) as { brings: object }), brings: { icons: { contract: 1 }, extensions: under } })
    const [{ row, card, members }] = (await ofZip({ mill: { ...mill({ [VIEW_FILE]: VIEW }), [PACK_FILE]: small } }, 'mill')).packs
    expect([row.icons, row.faults, row.left, card.left, members]).toEqual([['loom'], [], [notKnown('extensions')], [notKnown('extensions')], undefined])
  })

  it('a folder of packs in which one pack lies in a folder named "extensions" is found as a pack', async () => {
    const { packs } = await ofZip({ shelf: { extensions: mill(null), reeds: mill(null) } }, 'shelf')
    expect(packs.map(({ row }) => [row.id, row.icons, row.faults, row.left])).toEqual([['extensions', ['loom'], [], []], ['reeds', ['loom'], [], []]])
  })
})

describe('a pack of a zip whose small file does not say extensions: the reader of the zip unpacks no file of its folder "extensions"', () => {
  it.each([[2], [40]])('with %d files there, the unpacker is called for the two files of the pack, and the answer is the answer of before, to the byte', async (files) => {
    const extensions = Object.fromEntries(Array.from({ length: files }, (_, n) => [`x-${n}${END}`, VIEW]))
    countAnew()
    const answer = await ofZip({ mill: mill(extensions) }, 'mill')
    expect([unpackCalls.length, sha256Of(JSON.stringify(answer))]).toEqual([2, BEFORE])
  })

  it.each<[string, Partial<Packed>]>([
    ['says one byte more than it holds', { says: VIEW.length + 1 }],
    ['says one byte fewer than it holds', { says: VIEW.length - 1 }],
    ['bears another name in its own head', { headName: `${TOP}/mill/extensions/${RULE_FILE}` }],
  ])('where a file of that folder %s, the zip is read, and the answer is the answer of before, to the byte', async (_, other) => {
    const zip = await zipWith({ mill: mill({ [VIEW_FILE]: VIEW }) }, (entry, file) => (file === `mill/extensions/${VIEW_FILE}` ? { ...entry, ...other } : entry))
    expect(sha256Of(JSON.stringify(await ofBlob(zip, 'mill')))).toBe(BEFORE)
  })
})

describe('the reader of a zip and the look read the small file of a pack as one', () => {
  const [, EARLIER] = PACK_FILES_READ
  const SAYS = smallFile('Mill', 'icons', 'extensions')
  const SILENT = smallFile('Mill', 'icons')
  const ICONS = '"icons":{"contract":1}'
  const KEY = '"extensions":{"contract":1}'
  /** A small file that says this under "brings", as the text that it is: a key may stand twice in it. */
  const brings = (...words: string[]): string => SILENT.replace(`"brings":{${ICONS}}`, words.map((word) => `"brings":{${word}}`).join(','))
  const keyAs = (under: unknown): string => brings(`${ICONS},"extensions":${JSON.stringify(under)}`)
  /** The bytes of a small file with two bytes that are no UTF-8 laid in it at `at`. */
  const notUtf8 = (text: string, at: number): Uint8Array => Buffer.concat([Buffer.from(text.slice(0, at)), Buffer.from([0xff, 0xfe]), Buffer.from(text.slice(at))])

  /** A pack "mill" with these small files and one view in its folder "extensions", as a zip and laid in a folder: whether the reader of the zip handed the view with bytes, whether the look of the zip names it, and both looks. */
  async function readByBoth(smalls: Record<string, Kept | Uint8Array>): Promise<{ handed: boolean; named: boolean; ofZip: ReturnType<typeof said>; ofFolder: ReturnType<typeof said> }> {
    const raw: Raw = Object.fromEntries(Object.entries(smalls).flatMap(([name, kept]) => (kept instanceof Uint8Array ? [[`mill/${name}`, kept]] : [])))
    const texts = Object.fromEntries(Object.entries(smalls).map(([name, kept]): [string, Kept] => [name, kept instanceof Uint8Array ? '' : kept]))
    const tree = { mill: { ...texts, icons: { 'loom.svg': SVG }, extensions: { [VIEW_FILE]: VIEW } } }
    const zip = await zipWith(tree, (entry, file) => (file in raw ? { name: entry.name, bytes: raw[file], says: raw[file].length } : entry))
    const read = await readArchive(zip, ['mill'])
    const look = await ofBlob(zip, 'mill')
    const named = look.packs.some(({ members, card }) => (members?.length ?? 0) > 0 || card.left.includes(LEFT_SAYS.extensionsNotAdded(1)))
    return { handed: read.ok && read.folders[0].extensions.some(({ data }) => data !== null), named, ofZip: look, ofFolder: onDisk(tree, 'mill', raw) }
  }

  it.each<[string, Record<string, Kept | Uint8Array>, boolean]>([
    ['says the key plainly', { [PACK_FILE]: SAYS }, true],
    ['begins with a mark of byte order', { [PACK_FILE]: `${String.fromCharCode(65279)}${SAYS}` }, true],
    ['begins with two marks of byte order', { [PACK_FILE]: `${String.fromCharCode(65279, 65279)}${SAYS}` }, true],
    ['begins with three marks of byte order', { [PACK_FILE]: `${String.fromCharCode(65279, 65279, 65279)}${SAYS}` }, false],
    ['bears the earlier name', { [EARLIER]: SAYS }, true],
    ['says the key and stands beside one of the earlier name that does not', { [PACK_FILE]: SAYS, [EARLIER]: SILENT }, true],
    ['does not say the key and stands beside one of the earlier name that does', { [PACK_FILE]: SILENT, [EARLIER]: SAYS }, false],
    ['holds bytes that are no UTF-8 in its name', { [PACK_FILE]: notUtf8(SAYS, SAYS.indexOf('Mill') + 1) }, true],
    ['holds bytes that are no UTF-8 before its first letter', { [PACK_FILE]: notUtf8(SAYS, 0) }, false],
    ['says the key twice, the contract last', { [PACK_FILE]: brings(`${ICONS},"extensions":7,${KEY}`) }, true],
    ['says the key twice, the contract first', { [PACK_FILE]: brings(`${ICONS},${KEY},"extensions":7`) }, false],
    ['says "brings" twice, the key in the last', { [PACK_FILE]: brings(ICONS, `${ICONS},${KEY}`) }, true],
    ['says "brings" twice, the key in the first', { [PACK_FILE]: brings(`${ICONS},${KEY}`, ICONS) }, false],
    ['is a folder', { [PACK_FILE]: { 'inside.txt': 'no small file' } }, false],
    ['is a link', { [PACK_FILE]: { link: 'elsewhere' } }, false],
    ['is no JSON', { [PACK_FILE]: `${SAYS} and more` }, false],
    ['is of a later version', { [PACK_FILE]: SAYS.replace('"version":1', '"version":2') }, false],
    ['says 7 under the key', { [PACK_FILE]: keyAs(7) }, false],
    ['says a text under the key', { [PACK_FILE]: keyAs('one') }, false],
    ['says null under the key', { [PACK_FILE]: keyAs(null) }, false],
    ['says a list under the key', { [PACK_FILE]: keyAs([{ contract: 1 }]) }, false],
    ['says an empty object under the key', { [PACK_FILE]: keyAs({}) }, false],
    ['says the contract 0', { [PACK_FILE]: keyAs({ contract: 0 }) }, false],
    ['says the contract 1.5', { [PACK_FILE]: keyAs({ contract: 1.5 }) }, false],
    ['says the contract 2', { [PACK_FILE]: keyAs({ contract: 2 }) }, false],
  ])('a small file that %s: the reader hands a file of "extensions" with bytes exactly where the look names its view, and the zip is looked at as the folder is', async (_, smalls, hands) => {
    const { handed, named, ofZip: zip, ofFolder } = await readByBoth(smalls)
    expect(zip).toEqual(ofFolder)
    expect([handed, named]).toEqual([hands, hands])
  })

  it('a small file that says the key and holds 20,001 bytes: the reader hands no file of "extensions" with bytes, and the look names none', async () => {
    const { handed, named } = await readByBoth({ [PACK_FILE]: SAYS.padEnd(PACK_LIMITS.manifestBytes + 1) })
    expect([handed, named]).toEqual([false, false])
  })
})

describe('a file of a stranger in the folder "extensions" of a pack of a zip', () => {
  const withId = (id: string): string => JSON.stringify(bobbins(id))
  const HOSTILE: Held = {
    [`__proto__${END}`]: withId('__proto__'),
    [`constructor${END}`]: withId('constructor'),
    [`X-Loud${END}`]: withId('X-Loud'),
    [`x-${'n'.repeat(31)}${END}`]: withId(`x-${'n'.repeat(31)}`),
    [`x-other${END}`]: VIEW,
    [`x-twice${END}`]: withId('x-twice'),
    [`x-twice${EARLIER_END}`]: withId('x-twice'),
    [`x-torn${END}`]: 'no json',
    [`x-brackets${END}`]: '['.repeat(BOUND),
    [`x-set${END}`]: JSON.stringify({ ...bobbins('x-set'), kind: 'iconSet' }),
    [`x-unheard${END}`]: JSON.stringify({ ...bobbins('x-unheard'), kind: 'made-up-kind' }),
  }

  it('is one sentence of 1,000 letters at the most on one line, or a member that the door made; nothing is thrown and nothing is laid on the prototype of every object', async () => {
    const before = Object.getOwnPropertyNames(Object.prototype)
    const [{ card, members }] = (await ofZip({ mill: saysThem(HOSTILE) }, 'mill')).packs
    const ofFiles = card.left.filter((sentence) => sentence.includes('"extensions/'))
    expect([members?.map(({ member }) => member.extension.id), ofFiles.length]).toEqual([['x-twice'], 10])
    for (const sentence of ofFiles) expect([sentence.length <= PACK_LIMITS.sentence, /[\n\r]/.test(sentence)]).toEqual([true, false])
    expect(ofFiles.some((sentence) => sentence.includes(MEMBER_LEFT.secondOfId('x-twice')))).toBe(true)
    expect(Object.getOwnPropertyNames(Object.prototype)).toEqual(before)
    expect(Object.getPrototypeOf(members![0].member.extension)).toBe(Object.prototype)
    expect(JSON.stringify(members![0].member.extension)).not.toBe(withId('x-twice'))
  })
})

describe('the bounds of one look, with the files of "extensions" of a zip', () => {
  /** Two packs in one folder: each brings 39 pictures of 200,000 bytes and twelve files of 200,000 bytes in "extensions". */
  const heavy = (...more: string[]): Held => ({
    [PACK_FILE]: smallFile('Heavy', 'icons', ...more),
    icons: Object.fromEntries(Array.from({ length: 39 }, (_, n) => [`p${n}.svg`, SVG.padEnd(PACK_LIMITS.svgBytes)])),
    extensions: Object.fromEntries(Array.from({ length: 12 }, (_, n) => [`x-${String(n).padStart(2, '0')}${END}`, JSON.stringify(bobbins(`x-${String(n).padStart(2, '0')}`)).padEnd(BOUND)])),
  })

  it('two packs of 7.8 MB of pictures are both read where they do not say the key; where they say it, their files of "extensions" count and the second is said as a folder that was not read', { timeout: 240_000 }, async () => {
    const silent = await ofZip({ shelf: { a: heavy(), b: heavy() } }, 'shelf')
    expect([silent.notLookedAt, silent.said, silent.packs.length]).toEqual([0, [], 2])
    const saying = await ofZip({ shelf: { a: heavy('extensions'), b: heavy('extensions') } }, 'shelf')
    expect([saying.notLookedAt, saying.packs.length]).toEqual([1, 1])
    expect(saying.said).toEqual([`One install reads ${LOOK_LIMITS.bytes / MB} MB: 1 folder was not read: "b".`])
    // Of the twelve counted files of the first pack the reading of the zip had room for five: the rest are said as files that cannot be read.
    const [{ card, members }] = saying.packs
    expect([members?.length, card.left.filter((sentence) => sentence.endsWith(' cannot be read.')).length]).toEqual([5, 7])
  })

  it('the files that the judge of a look counts are, to the name, the files that the reader of the zip handed with bytes, over forty zips of seeded names and sizes', { timeout: 240_000 }, async () => {
    let seed = 20261227
    const next = (below: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed % below
    }
    const SIZES = [0, 1, 900, BOUND - 1, BOUND, BOUND + 1, 2 * BOUND]
    const nameOf = (n: number): [string, Held[string]] => {
      const stem = `x-${String.fromCharCode(97 + next(6))}${n % 5 === 0 ? String.fromCharCode(65 + next(3)) : next(4)}`
      const what = next(10)
      if (what === 0) return [`${stem}${END}`, { link: 'elsewhere' }]
      if (what === 1) return [`${stem}${END}`, { [`inside${END}`]: VIEW }]
      if (what === 2) return [`${stem}.txt`, 900]
      if (what === 3) return [`.${stem}${END}`, 900]
      return [`${stem}${what === 4 ? EARLIER_END : END}`, SIZES[next(SIZES.length)]]
    }
    for (let zipAt = 0; zipAt < 40; zipAt += 1) {
      const extensions = Object.fromEntries(Array.from({ length: 4 + next(16) }, (_, n) => nameOf(n)))
      const read = await readArchive(await repositoryZip({ mill: saysThem(extensions) }), ['mill'])
      if (!read.ok) throw new Error(read.why)
      const [{ entries, extensions: handed }] = read.folders
      const judged = judgeEntries([...entries, ...handed], ['icons', 'extensions'])
      if (!judged.ok) throw new Error(judged.fault)
      expect([zipAt, judged.extensionEntries.map(({ name }) => name)]).toEqual([zipAt, handed.filter(({ data }) => data !== null).map(({ name }) => name)])
    }
  })
})
