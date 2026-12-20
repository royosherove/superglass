import { mkdir, mkdtemp, readFile, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SET_RULES } from '../src/art/check'
import { EXTENSION_LIMITS } from '../src/extend/format'
import { PACK_LIMITS } from '../src/extend/packs/manifest'
import type { PackIconSet, PackListing } from '../src/extend/packs/manifest'
import { packIconSet, setFilesMost } from '../src/extend/packs/packIconSet'
import { NAME } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { bytesOf, readPack } from './packs'

/**
 * The icon set of a pack that stands in a workspace: read within its bounds, checked by the one check of an icon
 * set, whole or left, and handed as text inside JSON.
 */

const SLATE = fileURLToPath(new URL('../builtin/slate/iconSet', import.meta.url))
const GRAMMAR = JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' })
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#2f6fde"/></svg>'
const LEFT = 'The icon set of this pack was left: '

let root: string
let agent: string
let tool: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'packs-icon-set-'))
  agent = await readFile(path.join(SLATE, 'agent.svg'), 'utf8')
  tool = await readFile(path.join(SLATE, 'queue.svg'), 'utf8')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** Lays a pack under the root of these cases: its small file with what it says it brings, then each file by its path inside the pack. */
async function pack(id: string, brings: readonly string[], files: Record<string, string | Uint8Array>, name = 'Mine'): Promise<string> {
  const folder = path.join(root, id)
  const all = { 'superglass-pack.json': JSON.stringify({ format: 'superglass-pack', version: 1, name, brings: Object.fromEntries(brings.map((kind) => [kind, { contract: 1 }])) }), ...files }
  for (const [file, text] of Object.entries(all)) {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true })
    await writeFile(path.join(folder, file), text)
  }
  return folder
}

/** Reads a pack, and keeps the name of every file that was opened for it. */
function read(folder: string): { row: ReturnType<typeof readPack>['row']; opened: string[]; set: ReturnType<typeof readPack>['iconSet'] } {
  const opened: string[] = []
  const found = readPack(folder, path.basename(folder), (file, most) => {
    opened.push(path.relative(folder, file))
    return bytesOf(file, most)
  })
  return { row: found.row, opened, set: found.iconSet }
}

describe('the icon set of a pack in a workspace', () => {
  it('is read beside the pack\'s shapes and pictures, and the row says in a sentence what it holds', async () => {
    const noted = agent.replace('</svg>', '<!-- a note of its maker --></svg>')
    const folder = await pack('good', ['icons', 'iconSet'], { 'icons/crate.svg': PICTURE, 'iconSet/agent.svg': noted, 'iconSet/grammar.json': GRAMMAR, 'iconSet/.DS_Store': 'x' })
    const { row, set } = read(folder)
    expect(row).toMatchObject({ icons: ['crate'], left: [], faults: [] })
    expect(row.iconSet).toMatch(/^1 picture of its own, [0-9]+ from its grammar\.$/)
    expect(set?.files.pictures.map(({ name }) => name)).toEqual(['agent'])
  })

  it('keeps the set as the app writes it out, which reads as the same content: no word of a file that the format has no place for', async () => {
    const noted = agent.replace('</svg>', '<!-- a note of its maker --></svg>')
    const { set } = read(await pack('written-out', ['iconSet'], { 'iconSet/agent.svg': noted, 'iconSet/grammar.json': `${GRAMMAR}\n` }))
    const content = packIconSet({ grammar: GRAMMAR, pictures: [{ name: 'agent', svg: noted }] }).content
    expect(content).not.toBeNull()
    expect(set && packIconSet(set.files)).toEqual({ content, problems: [] })
    expect(set?.files).toEqual({ grammar: JSON.stringify(content?.grammar), pictures: [{ name: 'agent', svg: content?.pictures.agent }] })
    expect(JSON.stringify(set?.files)).not.toContain('a note')
  })

  it('takes a pack that brings an icon set and nothing else', async () => {
    const { row } = read(await pack('set-alone', ['iconSet'], { 'iconSet/grammar.json': GRAMMAR }))
    expect(row).toMatchObject({ icons: [], shapes: [], left: [], faults: [] })
    expect(row.iconSet).toMatch(/^0 pictures of its own, [0-9]+ from its grammar\.$/)
  })

  it('gives a pack that brings no icon set the row that it had: no word of a set', async () => {
    const { row } = read(await pack('no-set', ['icons'], { 'icons/crate.svg': PICTURE, 'iconSet/agent.svg': agent }))
    expect(Object.keys(row)).toEqual(['id', 'name', 'about', 'release', 'from', 'mark', 'icons', 'shapes', 'left', 'faults'])
    expect(row).toMatchObject({ icons: ['crate'], left: [], faults: [] })
  })

  it('leaves the set of a folder whose name is not as a pack of shapes is named, and takes the rest', async () => {
    const { row, opened } = read(await pack('My_Set', ['icons', 'iconSet'], { 'icons/crate.svg': PICTURE, 'iconSet/grammar.json': GRAMMAR }))
    expect(row).toMatchObject({ icons: ['crate'], faults: [] })
    expect(row.iconSet).toBeUndefined()
    expect(row.left).toEqual([`${LEFT}an icon set goes by its pack's folder's name, and this folder's name is not one of lower-case letters, digits and hyphens, 30 at the most.`])
    expect(opened).toEqual(['superglass-pack.json'])
  })

  it('leaves a set whose folder holds a link, and opens no file of it', async () => {
    const folder = await pack('linked', ['icons', 'iconSet'], { 'icons/crate.svg': PICTURE, 'iconSet/agent.svg': agent })
    await symlink(path.join(SLATE, 'queue.svg'), path.join(folder, 'iconSet/queue.svg'))
    const { row, opened } = read(folder)
    expect(row).toMatchObject({ icons: ['crate'], faults: [] })
    expect(row.iconSet).toBeUndefined()
    expect(row.left).toEqual([`${LEFT}"iconSet" holds 1 link: a pack brings its own files, and a link points at another place.`])
    expect(opened).toEqual(['superglass-pack.json'])
  })

  it('leaves a set whose folder is a link or a file', async () => {
    const folder = await pack('link-folder', ['icons', 'iconSet'], { 'icons/crate.svg': PICTURE })
    await symlink(SLATE, path.join(folder, 'iconSet'))
    expect(read(folder).row).toMatchObject({ icons: ['crate'], left: ['"iconSet" of this pack is a link, not a folder of its own: it was passed over.'], faults: [] })
    const none = read(await pack('no-folder', ['icons', 'iconSet'], { 'icons/crate.svg': PICTURE }))
    expect(none.row.left).toEqual(['This pack says it brings iconSet and has no folder "iconSet" of its own: an icon set is the files <concept id>.svg and grammar.json in that folder.'])
  })

  it('leaves a set with a picture or a grammar past its bound before the file is opened', async () => {
    const heavy = read(await pack('heavy', ['iconSet'], { 'iconSet/agent.svg': 'x'.repeat(PACK_LIMITS.svgBytes + 1), 'iconSet/grammar.json': GRAMMAR }))
    expect(heavy.row.left).toEqual([`${LEFT}1 picture of it is more than 200,000 bytes: that is the most a picture may be.`])
    const grammar = read(await pack('heavy-grammar', ['icons', 'iconSet'], { 'icons/crate.svg': PICTURE, 'iconSet/agent.svg': agent, 'iconSet/grammar.json': `${GRAMMAR}${' '.repeat(PACK_LIMITS.shapeBytes)}` }))
    expect(grammar.row).toMatchObject({ icons: ['crate'], faults: [] })
    expect(grammar.row.left).toEqual([`${LEFT}"iconSet/grammar.json" is ${(GRAMMAR.length + PACK_LIMITS.shapeBytes).toLocaleString('en-US')} bytes; 8,000 is the most it may be.`])
    expect([...heavy.opened, ...grammar.opened]).toEqual(['superglass-pack.json', 'superglass-pack.json'])
    // A pack of which the set was left and nothing else is taken is no pack.
    expect(heavy.row.faults).toEqual(['This pack brings no shape and no picture.'])
  })

  it('leaves a set of more files than there are concepts that a set can draw, and a set that is heavier than any set that passes', async () => {
    const most = setFilesMost()
    const many = read(await pack('many', ['iconSet'], Object.fromEntries(Array.from({ length: most + 1 }, (_, at) => [`iconSet/c${at}.svg`, PICTURE]))))
    expect(many.row.left).toEqual([`${LEFT}"iconSet" holds ${most + 1} files: a set has a picture for each of the ${most - 1} concepts that it can draw, and a grammar, at the most.`])
    const padded = `${agent}<!--${'x'.repeat(PACK_LIMITS.svgBytes - agent.length - 10)}-->`
    const full = read(await pack('full', ['iconSet'], Object.fromEntries(Array.from({ length: 10 }, (_, at) => [`iconSet/c${at}.svg`, padded]))))
    expect(full.row.left).toEqual([`${LEFT}its files are ${(10 * padded.length).toLocaleString('en-US')} bytes in all: no set of ${SET_RULES.set.toLocaleString('en-US')} characters, the most a set may be, is that large.`])
    expect([...many.opened, ...full.opened]).toEqual(['superglass-pack.json', 'superglass-pack.json'])
  })

  it('leaves a set that holds anything but pictures and the grammar', async () => {
    const folder = await pack('other', ['iconSet'], { 'iconSet/agent.svg': agent, 'iconSet/notes.txt': 'x', 'iconSet/deeper/tool.svg': tool })
    expect(read(folder).row.left).toEqual([`${LEFT}"iconSet" holds 2 names that are no file of a set: a set is the plain files <concept id>.svg and grammar.json, and nothing else.`])
  })

  it('leaves the whole set for one picture that is not in the artwork format, says that such a picture is not redrawn, and takes the rest of the pack', async () => {
    const grouped = agent.replace('<path', '<g><path').replace('</svg>', '</g></svg>')
    const { row } = read(await pack('grouped', ['icons', 'iconSet'], { 'icons/crate.svg': PICTURE, 'iconSet/agent.svg': grouped, 'iconSet/queue.svg': tool }))
    expect(row).toMatchObject({ icons: ['crate'], faults: [] })
    expect(row.iconSet).toBeUndefined()
    expect(row.left[0]).toBe(`${LEFT}a set is taken whole or not at all, and no picture of it is redrawn: each must be written in the artwork format. The check of an icon set found ${row.left.length - 1} faults.`)
    expect(row.left.length).toBeGreaterThan(1)
    expect(row.left.slice(1).every((line) => line.startsWith('Icon set: The picture for "agent" '))).toBe(true)
  })

  it('says the first twelve sentences of the check and how many more there were', async () => {
    expect(EXTENSION_LIMITS.problems).toBe(12)
    const files = Object.fromEntries(Array.from({ length: 14 }, (_, at) => [`iconSet/c${at}.svg`, agent]))
    // Thirteen sentences of the pack's own stand before the set's: the first twelve are said, and the set's lines whole behind them.
    const shapes = Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`shapes/s${at}.json`, 'no shape']))
    const { row } = read(await pack('faults', ['shapes', 'iconSet'], { ...files, ...shapes }))
    const ofSet = row.left.slice(row.left.findIndex((line) => line.startsWith(LEFT)))
    expect(ofSet[0].endsWith('The check of an icon set found 14 faults; the first 12 follow.')).toBe(true)
    expect(ofSet.slice(1).map((line) => line.slice(0, 29))).toEqual(Array.from({ length: 12 }, () => 'Icon set: There is no concept'))
    expect(row.left.slice(0, row.left.length - ofSet.length).at(-1)).toBe('and 1 more.')
  })

  it('leaves the set of a pack that goes by the name of a set that ships or of Classic shapes', async () => {
    for (const name of ['Slate', 'classic shapes']) {
      const { row, opened } = read(await pack(`named-${name.length}`, ['icons', 'iconSet'], { 'icons/crate.svg': PICTURE, 'iconSet/grammar.json': GRAMMAR }, name))
      expect(row).toMatchObject({ name, icons: ['crate'], faults: [] })
      expect(row.left).toEqual([`${LEFT}this pack is named as an icon set that comes with ${NAME.display} is. Give the pack another name.`])
      expect(opened).toEqual(['superglass-pack.json'])
    }
  })

  it('opens the files of a set once while the listing says that none of them moved, and again when one was written', async () => {
    const folder = await pack('kept', ['iconSet'], { 'iconSet/agent.svg': agent, 'iconSet/grammar.json': GRAMMAR })
    const first = read(folder)
    expect(first.opened.sort()).toEqual(['iconSet/agent.svg', 'iconSet/grammar.json', 'superglass-pack.json'])
    const second = read(folder)
    expect(second.opened).toEqual(['superglass-pack.json'])
    expect(second.row).toEqual(first.row)
    // The same bytes at another moment: the listing says that the file moved.
    await utimes(path.join(folder, 'iconSet/agent.svg'), new Date(2_000_000), new Date(2_000_000))
    expect(read(folder).opened.sort()).toEqual(['iconSet/agent.svg', 'iconSet/grammar.json', 'superglass-pack.json'])
    await writeFile(path.join(folder, 'iconSet/agent.svg'), agent.replace('<path', '<g><path').replace('</svg>', '</g></svg>'))
    expect(read(folder).row.iconSet).toBeUndefined()
  })

  it('moves the mark of the pack when a file of its set is written again', async () => {
    const folder = await pack('marked', ['iconSet'], { 'iconSet/agent.svg': agent, 'iconSet/grammar.json': GRAMMAR })
    const before = read(folder).row.mark
    expect(read(folder).row.mark).toBe(before)
    await utimes(path.join(folder, 'iconSet/agent.svg'), new Date(1_000_000), new Date(1_000_000))
    expect(read(folder).row.mark).not.toBe(before)
  })
})

describe('GET /api/packs/<id>/iconSet', () => {
  let running: RunningServer
  let dir: string

  beforeAll(async () => {
    dir = path.join(root, 'workspace')
    const appDir = path.join(root, 'app')
    await mkdir(appDir, { recursive: true })
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
    await mkdir(path.join(dir, 'packs'), { recursive: true })
    running = await startServer({ dir, port: 0, appDir })
  })

  afterAll(async () => {
    await running.close()
  })

  it('hands the files of a set that was taken as text inside JSON, and null of a pack that brings none or whose set was left', async () => {
    const grouped = agent.replace('<path', '<g><path').replace('</svg>', '</g></svg>')
    await rm(path.join(root, 'workspace/packs'), { recursive: true, force: true })
    await pack('workspace/packs/taken', ['icons', 'iconSet'], { 'iconSet/agent.svg': agent, 'iconSet/grammar.json': GRAMMAR, 'icons/crate.svg': PICTURE })
    await pack('workspace/packs/left', ['icons', 'iconSet'], { 'iconSet/agent.svg': grouped, 'icons/crate.svg': PICTURE })
    await pack('workspace/packs/none', ['icons'], { 'icons/crate.svg': PICTURE })
    const answer = await fetch(`${running.url}/api/packs/taken/iconSet`)
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toMatch(/^application\/json/)
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff')
    const handed = (await answer.json()) as PackIconSet
    expect(handed.iconSet && packIconSet(handed.iconSet)).toEqual(packIconSet({ grammar: GRAMMAR, pictures: [{ name: 'agent', svg: agent }] }))
    for (const id of ['left', 'none']) expect(await (await fetch(`${running.url}/api/packs/${id}/iconSet`)).json()).toEqual({ iconSet: null })
    const listing = (await (await fetch(`${running.url}/api/packs`)).json()) as PackListing
    expect(listing.packs.map((row) => [row.id, row.iconSet ?? null])).toEqual([['left', null], ['none', null], ['taken', expect.stringMatching(/^1 picture of its own/)]])
    const refused = await fetch(`${running.url}/api/packs/taken/iconSet`, { headers: { origin: 'http://127.0.0.1:9' } })
    expect(refused.status).toBe(403)
    await refused.arrayBuffer()
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const answered = await fetch(`${running.url}/api/packs/taken/iconSet`, { method })
      expect(answered.status, method).toBe(405)
      await answered.arrayBuffer()
    }
  })
})
