import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import grammarSet from '../../src/extend/icons/examples/blueprint-grammar.superglass-ext.json'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { setFilesMost } from '../../src/extend/packs/packIconSet'
import { laidSentence } from '../../src/api/sentArtwork'
import { readPackSource } from '../../src/extend/packs/source'
import type { PackSource } from '../../src/extend/packs/source'
import { COMMIT, repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { openExtensionShelf } from '../extensions'
import { listPacks, readPack } from '../packs'
import { inWorkspace, lookAt } from './look'
import type { LookedPack, MemoryPack } from './look'
import { lookAtZip } from './lookZip'
import { lay, opened, smallFile, SVG } from './testing/laid'
import type { Laid } from './testing/laid'
import { lies } from './testing/trees'
import { planInstall, startInstall, WRITE_SAYS, writePack } from './write'
import type { CameFrom } from './write'

/**
 * An install brings the icon set of a pack: the look judges the set by the listing and by the one check as the
 * reader of a standing pack does, a set is written whole or not at all, and the pack that stands afterwards is
 * the pack that was shown.
 */

const NOW = new Date('2026-12-12T10:15:00.000Z')
const GRAMMAR = JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' })
const SLATE = fileURLToPath(new URL('../../builtin/slate/iconSet', import.meta.url))
const SET_SAYS = /^1 picture of its own, [0-9]+ from its grammar\.$/
const NO_FOLDER = 'This pack says it brings iconSet and has no folder "iconSet" of its own: an icon set is the files <concept id>.svg and grammar.json in that folder.'

/** A picture as a set keeps one: the tables of the rows are made before a row runs, so it is read here. */
const agent = fs.readFileSync(path.join(SLATE, 'agent.svg'), 'utf8')

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-set-installed-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A new empty folder under the root of these rows. */
function fresh(): string {
  made += 1
  return fs.mkdtempSync(path.join(root, `at-${made}-`))
}

/** What a pack holds: a picture to place, and the files of its icon set. */
const holding = (set: { [name: string]: Laid } | null, name = 'Mine'): { [name: string]: Laid } => ({ [PACK_FILE]: smallFile(name, 'icons', 'iconSet'), icons: { 'crate.svg': SVG }, ...(set && { iconSet: set }) })

/** A pack laid in a folder of its own, under an id. */
const laid = (set: { [name: string]: Laid } | null, id = 'mine', name?: string): string => lay(path.join(fresh(), id), holding(set, name))

function looked(folder: string): LookedPack {
  const look = lookAt(folder)
  if ('refused' in look || look.packs.length !== 1) throw new Error('the folder is not one pack')
  return look.packs[0]
}

async function lookedInZip(id: string, holds: Held): Promise<MemoryPack> {
  const look = await lookAtZip(await repositoryZip({ [id]: holds }), [id], 'top')
  const folder = 'refused' in look ? null : look.folders[0]
  if (!folder || 'refused' in folder || folder.packs.length !== 1) throw new Error('the folder is not one pack')
  return folder.packs[0]
}

/** What a row says of an icon set that was left: its sentences, as the reader of a pack says them. */
const ofTheSet = (row: PackRow): string[] => row.left.filter((sentence) => sentence.includes('icon set') || sentence.includes('iconSet') || sentence.startsWith('Icon set: '))
const written = (pack: LookedPack | MemoryPack): string[] => pack.files.map((file) => file.as).sort()
const standing = (workspace: string, id = 'mine'): string => path.join(workspace, 'packs', id)
const write = (workspace: string, pack: LookedPack | MemoryPack, came: CameFrom | null = null) => writePack(startInstall(workspace), pack, null, NOW, came)

describe('a look at a pack that brings an icon set', () => {
  it('shows the set as the reader of a standing pack says it, and its files are among those that an install writes', () => {
    const folder = laid({ 'agent.svg': agent, 'grammar.json': GRAMMAR, '.DS_Store': 'x' })
    const pack = looked(folder)
    const stands = readPack(folder, 'mine').row

    expect(pack.row.iconSet).toMatch(SET_SAYS)
    expect(pack.row).toMatchObject({ iconSet: stands.iconSet, icons: ['crate'], left: stands.left, faults: [] })
    expect(pack.card.iconSet).toBe(stands.iconSet)
    expect(written(pack)).toEqual(['iconSet/agent.svg', 'iconSet/grammar.json', 'icons/crate.svg', PACK_FILE].sort())
  })

  it.each<[string, { [name: string]: Laid } | null, RegExp]>([
    ['a link', { 'agent.svg': { link: '/opt/elsewhere/agent.svg' } }, /holds 1 link/],
    ['a folder', { 'agent.svg': agent, deeper: { 'agent.svg': agent } }, /holds 1 name that is no file of a set/],
    ['a file that is no file of a set', { 'agent.svg': agent, 'notes.txt': 'x' }, /holds 1 name that is no file of a set/],
    ['a picture past its bytes', { 'agent.svg': PACK_LIMITS.svgBytes + 1 }, /1 picture of it is more than 200,000 bytes/],
    ['a grammar past its bytes', { 'grammar.json': PACK_LIMITS.shapeBytes + 1 }, /is 8,001 bytes; 8,000 is the most/],
    ['more files than a set has', Object.fromEntries(Array.from({ length: setFilesMost() + 1 }, (_, at) => [`c${at}.svg`, 1])), /a picture for each of the/],
    ['no folder of the set', null, /has no folder "iconSet" of its own/],
  ])('leaves a set whose folder holds %s by the listing alone: no file of the set is opened, the reader\'s own sentence is said, and the rest is taken', (_what, set, says) => {
    const folder = laid(set)
    let pack: LookedPack | undefined
    const files = opened(() => {
      pack = looked(folder)
    })
    const row = pack?.row

    expect(files.filter(({ file }) => file.includes(`${path.sep}iconSet${path.sep}`))).toEqual([])
    expect(row).toMatchObject({ icons: ['crate'], faults: [] })
    expect(row).not.toHaveProperty('iconSet')
    expect(ofTheSet(row as PackRow).join(' ')).toMatch(says)
    expect(ofTheSet(row as PackRow)).toEqual(ofTheSet(readPack(folder, 'mine').row))
    expect(written(pack as LookedPack)).toEqual(['icons/crate.svg', PACK_FILE])
  })

  it.each<[string, { [name: string]: Laid }, string, string]>([
    ['a picture that the check of an icon set faults', { 'agent.svg': SVG, 'grammar.json': GRAMMAR }, 'mine', 'Mine'],
    ['a grammar that is not JSON', { 'grammar.json': '{ not a grammar' }, 'mine', 'Mine'],
    ['the name of a set that comes with the app', { 'grammar.json': GRAMMAR }, 'mine', 'Slate'],
    ['a folder whose name no id can hold', { 'grammar.json': GRAMMAR }, 'Not_An_Id', 'Mine'],
  ])('leaves a set with %s whole, in the sentences of the reader of a standing pack, and the rest is taken', (_what, set, id, name) => {
    const folder = laid(set, id, name)
    const pack = looked(folder)

    expect(pack.row).toMatchObject({ icons: ['crate'], faults: [] })
    expect(pack.row).not.toHaveProperty('iconSet')
    expect(ofTheSet(pack.row).length).toBeGreaterThan(0)
    expect(ofTheSet(pack.row)).toEqual(ofTheSet(readPack(folder, id).row))
    expect(written(pack)).toEqual(['icons/crate.svg', PACK_FILE])
  })

  it('takes the same of a repository zip: a good set with its files, and a set with a link left in the sentence of a folder', async () => {
    const good = await lookedInZip('mine', holding({ 'agent.svg': agent, 'grammar.json': GRAMMAR }) as Held)
    const linked = await lookedInZip('mine', holding({ 'agent.svg': { link: '/opt/elsewhere/agent.svg' } }) as Held)

    expect(good.row.iconSet).toMatch(SET_SAYS)
    expect(written(good)).toEqual(['iconSet/agent.svg', 'iconSet/grammar.json', 'icons/crate.svg', PACK_FILE].sort())
    expect(linked.row).not.toHaveProperty('iconSet')
    expect(ofTheSet(linked.row)).toEqual(ofTheSet(looked(laid({ 'agent.svg': { link: '/opt/elsewhere/agent.svg' } })).row))
    expect(written(linked)).toEqual(['icons/crate.svg', PACK_FILE])
  })
})

describe('an install of a pack that brings an icon set', () => {
  it('writes the set whole as the app writes it out, and the pack that stands says what the look said', async () => {
    const folder = laid({ 'agent.svg': agent, 'grammar.json': GRAMMAR })
    const pack = looked(folder)
    const workspace = fresh()

    expect(planInstall(workspace, [pack])).toEqual([{ does: 'install' }])
    expect(await write(workspace, pack)).toEqual({ ok: true, moved: null })
    // The picture is one of the app's own, which is the written-out form already; the grammar is written with every field.
    const grammar = fs.readFileSync(path.join(standing(workspace), 'iconSet', 'grammar.json'), 'utf8')
    expect(lies(path.join(standing(workspace), 'iconSet'))).toEqual([`agent.svg ${agent.length}`, `grammar.json ${grammar.length}`])
    expect(fs.readFileSync(path.join(standing(workspace), 'iconSet', 'agent.svg'), 'utf8')).toBe(agent)
    expect(grammar).toBe(JSON.stringify(JSON.parse(grammar)))
    expect(JSON.parse(grammar)).toMatchObject(JSON.parse(GRAMMAR))
    expect(Object.keys(JSON.parse(grammar)).length).toBeGreaterThan(Object.keys(JSON.parse(GRAMMAR)).length)
    expect(readPack(standing(workspace), 'mine').row).toMatchObject({ iconSet: pack.row.iconSet, icons: ['crate'], left: [], faults: [] })
    expect(planInstall(workspace, [looked(folder)])).toEqual([{ does: 'same' }])
  })

  it('writes no file of a set that was left, and the row of the pack that stands says that the folder is not there', async () => {
    const pack = looked(laid({ 'agent.svg': SVG, 'grammar.json': GRAMMAR }))
    const workspace = fresh()

    expect(await write(workspace, pack)).toEqual({ ok: true, moved: null })
    expect(fs.existsSync(path.join(standing(workspace), 'iconSet'))).toBe(false)
    expect(readPack(standing(workspace), 'mine').row).toMatchObject({ icons: ['crate'], left: [NO_FOLDER], faults: [] })
  })

  it('replaces a pack that stands without its set: a pack with a set is not the pack that an earlier install wrote', async () => {
    const workspace = fresh()
    await write(workspace, looked(laid(null)))

    expect(planInstall(workspace, [looked(laid({ 'grammar.json': GRAMMAR }))])).toEqual([{ does: 'replace', replaces: 'mine' }])
  })

  it('stops where a file of the set is another file than the look read, and nothing stands in packs/', async () => {
    const folder = laid({ 'agent.svg': agent, 'grammar.json': GRAMMAR })
    const pack = looked(folder)
    const workspace = fresh()
    fs.writeFileSync(path.join(folder, 'iconSet', 'grammar.json'), JSON.stringify({ paper: '#000000', ink: '#ffffff' }))

    expect(await write(workspace, pack)).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(path.join(workspace, 'packs'))).toEqual([])
  })

  it('keeps where a pack with a set came from: the note names the files of the set, and the list of packs says the address', async () => {
    const came: CameFrom = { from: readPackSource('octo/shapes@main') as PackSource, folder: 'mine', commit: COMMIT }
    const pack = await lookedInZip('mine', holding({ 'agent.svg': agent, 'grammar.json': GRAMMAR }) as Held)
    const workspace = fresh()

    expect(await write(workspace, pack, came)).toEqual({ ok: true, moved: null })
    const [row] = listPacks(workspace).packs
    expect(row.iconSet).toMatch(SET_SAYS)
    expect(row.from).toMatchObject({ owner: 'octo', repo: 'shapes', folder: 'mine', commit: COMMIT })
  })
})

describe('an install into a workspace whose shelf of extensions holds the id of the pack\'s icon set', () => {
  const SHARED = 'The icon set of this pack was left: File, Extensions keeps an icon set under the id "x-mine" (added, offered or taken out), and two icon sets cannot share an id. Give this pack\'s folder another name to use its icon set.'

  it('shows the set as left, in the sentence of the list of packs, before anything is written, and installs the rest', async () => {
    const workspace = fresh()
    expect((await openExtensionShelf(workspace)).put({ ...grammarSet, id: 'x-mine', name: 'Set of the shelf' }, 'person', { accept: true })).toMatchObject({ ok: true })
    const seen = looked(laid({ 'agent.svg': agent, 'grammar.json': GRAMMAR }))
    const pack = inWorkspace(workspace, seen)

    expect(seen.row.iconSet).toMatch(SET_SAYS)
    expect(pack.row).not.toHaveProperty('iconSet')
    expect(pack.card).not.toHaveProperty('iconSet')
    expect(pack.row.left).toEqual([SHARED])
    expect(pack.card.left).toEqual([SHARED])
    expect(written(pack)).toEqual(['icons/crate.svg', PACK_FILE])

    expect(planInstall(workspace, [pack])).toEqual([{ does: 'install' }])
    expect(await write(workspace, pack)).toEqual({ ok: true, moved: null })
    expect(fs.existsSync(path.join(standing(workspace), 'iconSet'))).toBe(false)
    expect(listPacks(workspace).packs[0]).toMatchObject({ icons: ['crate'], left: [SHARED], faults: [] })
  })

  it('shows the pack as the look made it in a workspace whose shelf holds no such id', () => {
    const seen = looked(laid({ 'grammar.json': GRAMMAR }))

    expect(inWorkspace(fresh(), seen)).toBe(seen)
  })

  it('does not write a set that the look showed where the shelf took the id after the list: the write stops, and the next look says why', async () => {
    const workspace = fresh()
    const pack = inWorkspace(workspace, looked(laid({ 'grammar.json': GRAMMAR })))
    expect((await openExtensionShelf(workspace)).put({ ...grammarSet, id: 'x-mine', name: 'Set of the shelf' }, 'person', { accept: true })).toMatchObject({ ok: true })

    expect(await write(workspace, pack)).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(path.join(workspace, 'packs'))).toEqual([])
  })
})

describe('an install of a pack whose icon set holds a word', () => {
  /** The picture with a short word in it, made up here. */
  const worded = (word: string): string => agent.replace('</svg>', `<text x="52" y="60" font-size="12" fill="#ffffff" text-anchor="middle">${word}</text></svg>`)

  it('writes the picture as paths alone, and the pack that stands is the pack that was shown but for what became of the words', async () => {
    const folder = laid({ 'agent.svg': worded('Made up') })
    const pack = looked(folder)
    const workspace = fresh()

    expect([pack.row.iconSetWords, pack.card.iconSetWords]).toEqual([laidSentence(1, 1, 7), laidSentence(1, 1, 7)])
    expect(await write(workspace, pack)).toEqual({ ok: true, moved: null })
    const picture = fs.readFileSync(path.join(standing(workspace), 'iconSet', 'agent.svg'), 'utf8')
    expect([...new Set(picture.match(/<[a-zA-Z][^ >/]*/g))].sort()).toEqual(['<path', '<svg'])
    const stands = readPack(standing(workspace), 'mine').row
    expect(stands).toMatchObject({ iconSet: pack.row.iconSet, icons: ['crate'], left: [], faults: [] })
    expect(Object.hasOwn(stands, 'iconSetWords')).toBe(false)
    expect(planInstall(workspace, [looked(folder)])).toEqual([{ does: 'same' }])
  })

  it('stops where the picture with the word is another file than the look read, and nothing stands in packs/', async () => {
    const folder = laid({ 'agent.svg': worded('Made up') })
    const pack = looked(folder)
    const workspace = fresh()
    fs.writeFileSync(path.join(folder, 'iconSet', 'agent.svg'), worded('Other'))

    expect(await write(workspace, pack)).toEqual({ ok: false, said: WRITE_SAYS.changed })
    expect(lies(path.join(workspace, 'packs'))).toEqual([])
  })

  it('says no word of words in the row and on the card of a pack whose set holds none', () => {
    const pack = looked(laid({ 'agent.svg': agent }))
    expect([Object.hasOwn(pack.row, 'iconSetWords'), Object.hasOwn(pack.card, 'iconSetWords')]).toEqual([false, false])
  })
})
