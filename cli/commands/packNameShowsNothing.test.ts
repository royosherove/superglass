import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { ExtensionShelf } from '../../server/extensions'
import { lay, smallFile, SVG } from '../../server/packInstall/testing/laid'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { NAME_SHOWS_NOTHING } from '../../src/extend/packs/whatDraws'
import { fileEndsRead } from '../../src/model/fileEnds'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/** A view whose name shows nothing is taken at every door, and each door says the same of it: it goes by its id. */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => 'y') }))

const [END] = fileEndsRead('extension')
/** The Braille pattern with no dot, the filler of Hangul, and a joiner by itself. */
const NAMES = [0x2800, 0x3164, 0x200d].map((code, at) => ({ id: `x-blank-${at}`, name: String.fromCodePoint(code) }))
const IDS = NAMES.map(({ id }) => id)

let root: string
let pack: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-shows-nothing-'))
  const files = Object.fromEntries([...NAMES, { id: 'x-firings', name: 'Firings' }].map(({ id, name }) => [`${id}${END}`, JSON.stringify(firings(id, name))]))
  pack = lay(path.join(root, 'pottery'), { 'superglass-pack.json': smallFile('Pottery', 'icons', 'extensions'), icons: { 'jug.svg': SVG }, extensions: files })
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

async function said(...args: string[]): Promise<{ code: number; lines: string[] }> {
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root, inIsTerminal: true, errIsTerminal: true }
  const code = await run(args, io)
  return { code, lines: out.join('\n').split('\n') }
}
function workspace(name: string): string {
  const folder = path.join(root, name)
  fs.mkdirSync(folder)
  return folder
}
const noted = (lines: readonly string[]): string[] => lines.filter((line) => line.includes(NAME_SHOWS_NOTHING))
const added = (folder: string): string[] => new ExtensionShelf(folder).list().flatMap(({ id, extension }) => (extension?.accepted ? [id] : [])).sort()

it('the check of a pack takes each and says it once, by its file', async () => {
  const { code, lines } = await said('pack', 'check', pack)
  expect(code).toBe(EXIT.ok)
  expect(noted(lines).map((line) => line.trim())).toEqual(IDS.map((id) => `"extensions/${id}${END}": ${NAME_SHOWS_NOTHING}`))
})

it('the plan of an install says it at the end of the line of each', async () => {
  const { code, lines } = await said('pack', 'install', pack, '--dir', workspace('planned'), '--dry-run')
  expect(code).toBe(EXIT.ok)
  const ends = noted(lines).filter((line) => line.endsWith(` ${NAME_SHOWS_NOTHING}`))
  expect(ends.map((line) => IDS.find((id) => line.includes(`(${id})`)))).toEqual(IDS)
})

it('an install adds each under its id and says it after the yes', async () => {
  const folder = workspace('installed')
  const { code, lines } = await said('pack', 'install', pack, '--dir', folder)
  expect(code).toBe(EXIT.ok)
  expect(vi.mocked(typedLine)).toHaveBeenCalledTimes(2)
  expect(added(folder)).toEqual([...IDS, 'x-firings'])
  const afterYes = lines.slice(lines.findLastIndex((line) => line.includes('One yes adds')) + 1)
  expect(noted(afterYes)).toHaveLength(IDS.length)
  for (const id of IDS) expect(noted(afterYes).filter((line) => line.includes(` (${id}).`))).toHaveLength(1)
})

it('a file added by hand is added, and the answer says it', async () => {
  const folder = workspace('by-hand')
  for (const id of IDS) {
    const { code, lines } = await said('extension', 'add', path.join(pack, 'extensions', `${id}${END}`), '--accept', '--dir', folder)
    expect(code).toBe(EXIT.ok)
    expect(noted(lines)).toEqual([NAME_SHOWS_NOTHING])
    expect(lines.filter((line) => line.includes(` (${id}).`))).toHaveLength(1)
  }
  expect(added(folder)).toEqual(IDS)
})
