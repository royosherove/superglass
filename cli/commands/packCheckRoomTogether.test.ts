import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { lay, smallFile, SVG } from '../../server/packInstall/testing/laid'
import type { Laid } from '../../server/packInstall/testing/laid'
import { WRITE_SAYS } from '../../server/packInstall/write'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { run } from '../run'

/** A check of a folder of packs says in one line how many of them go into one install, by what an install reads and writes. */

const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">'
/** A picture as heavy as one may be, and written as it came. */
const FULL = `${`${OPEN}<g>`.padEnd(PACK_LIMITS.svgBytes - 60)}${'<rect width="8" height="8"/></g></svg>'.padStart(60)}`
/** A light picture of many letters: it is written with a path for each letter. */
const LETTERS = `${OPEN}${Array.from({ length: 5 }, (_, at) => `<text x="2" y="${20 * at + 20}" font-size="8">${'B8'.repeat(20)}</text>`).join('')}</svg>`

const packOf = (name: string, full: number, letters = 0): { [file: string]: Laid } => ({
  'superglass-pack.json': smallFile(name, 'icons'),
  icons: { 'box.svg': SVG, ...Object.fromEntries([...Array.from({ length: full }, (_, at) => [`i${at}.svg`, FULL]), ...Array.from({ length: letters }, (_, at) => [`w${at}.svg`, LETTERS])]) },
})

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-check-together-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

async function pack(...args: string[]): Promise<{ code: number; out: string[] }> {
  const out: string[] = []
  const code = await run(['pack', ...args], { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root })
  return { code, out: out.join('\n').split('\n') }
}

/** How many packs of the folder an install writes. */
async function written(folder: string): Promise<number> {
  const workspace = fs.mkdtempSync(path.join(root, 'ws-'))
  return (await pack('install', folder, '--dir', workspace, '--dry-run')).out.filter((line) => line.startsWith('  Writes ')).length
}

const SAID = /^One install has room for (\d+) of /
/** The end of a check of the folder, from the line that says the room, with how many packs it says. */
async function roomSaid(folder: string): Promise<{ code: number; end: string[]; fits: number | null }> {
  const { code, out } = await pack('check', folder)
  const at = out.findIndex((line) => SAID.test(line))
  return { code, end: out.slice(at < 0 ? -1 : at), fits: at < 0 ? null : Number(SAID.exec(out[at])?.[1]) }
}

/** A folder of packs, each by how many pictures of each kind it brings. */
function folderOf(name: string, packs: Readonly<Record<string, readonly [name: string, full: number, letters?: number]>>): string {
  return lay(path.join(root, name), Object.fromEntries(Object.entries(packs).map(([id, [title, full, letters]]) => [id, packOf(title, full, letters)])))
}

it('says the packs that an install does not read beside the others, and how many it takes', { timeout: 120_000 }, async () => {
  const folder = folderOf('read', { ash: ['Ash', 50], birch: ['Birch', 50], cedar: ['Cedar', 20] })
  const { code, end, fits } = await roomSaid(folder)
  expect([code, end]).toEqual([EXIT.ok, ['One install has room for 2 of these 3 packs. One install reads 16 MB: 1 folder was not read: "birch".', `${NAME.display} takes these 3 packs.`]])
  expect(fits).toBe(await written(folder))
})

it('says the packs that grow past the room as they are written', { timeout: 120_000 }, async () => {
  const folder = folderOf('write', { ash: ['Ash', 40, 1], birch: ['Birch', 42, 20], cedar: ['Cedar', 0] })
  const { code, end, fits } = await roomSaid(folder)
  expect([code, end[0]]).toEqual([EXIT.ok, `One install has room for 2 of these 3 packs. Of "birch": ${WRITE_SAYS.noRoom}`])
  expect(fits).toBe(await written(folder))
})

it('says the packs past the most of one install', async () => {
  const folder = folderOf('many', Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`p${at + 10}`, [`Pack ${at}`, 0] as const])))
  const { code, end, fits } = await roomSaid(folder)
  expect([code, end[0]]).toEqual([EXIT.ok, 'One install has room for 12 of these 13 packs. 1 more folder was not read: one install takes 12 packs. Install it from its own folder.'])
  expect(fits).toBe(await written(folder))
})

it('counts what a pack with a fault takes of the room, and names none that has one', { timeout: 120_000 }, async () => {
  const folder = folderOf('fault', { ash: [NAME.display, 50], birch: ['Birch', 50], cedar: ['Cedar', 1] })
  const { code, end, fits } = await roomSaid(folder)
  expect([code, end[0]]).toEqual([EXIT.failed, 'One install has room for 1 of the 2 packs without a fault. One install reads 16 MB: 1 folder was not read: "birch".'])
  expect(fits).toBe(await written(folder))
})

it('says no such line where all go into one install, and hands it with what else is said as JSON', { timeout: 120_000 }, async () => {
  expect((await roomSaid(folderOf('fits', { ash: ['Ash', 40], birch: ['Birch', 40] }))).fits).toBeNull()
  const { said } = JSON.parse((await pack('check', folderOf('json', { ash: ['Ash', 50], birch: ['Birch', 50] }), '--json')).out.join('\n')) as { said: string[] }
  expect(said).toEqual([expect.stringMatching(SAID)])
})
