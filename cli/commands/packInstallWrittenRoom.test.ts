import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { WRITE_SAYS } from '../../server/packInstall/write'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import { run } from '../run'

/** The room of one install is counted as the packs are written: a pack that does not fit is left out before the question, and the ones after it are installed. */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => 'y') }))

const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
const SMALL_PICTURE = `${OPEN}<rect width="8" height="8" fill="#336699"/></svg>`
/** A picture as heavy as one may be, and written as it came. */
const FULL = `${`${OPEN}<g>`.padEnd(PACK_LIMITS.svgBytes - 60)}${'<rect width="8" height="8"/></g></svg>'.padStart(60)}`
/** A light picture of many letters: it is written with a path for each letter. */
const LETTERS = `${OPEN.replace('64 64', '256 256')}${Array.from({ length: 5 }, (_, at) => `<text x="2" y="${20 * at + 20}" font-size="8">${'B8'.repeat(20)}</text>`).join('')}</svg>`

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-written-room-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(() => vi.mocked(typedLine).mockClear())

/** Lays a pack of these pictures in a folder of packs. */
function lay(under: string, id: string, pictures: readonly string[]): string {
  const folder = path.join(under, id)
  fs.mkdirSync(path.join(folder, 'icons'), { recursive: true })
  fs.writeFileSync(path.join(folder, 'superglass-pack.json'), JSON.stringify({ format: 'superglass-pack', version: 1, name: `Pack ${id}`, brings: { icons: { contract: 1 } } }))
  for (const [at, picture] of pictures.entries()) fs.writeFileSync(path.join(folder, 'icons', `i${at}.svg`), picture)
  return folder
}

const many = (count: number, picture: string): string[] => Array.from({ length: count }, () => picture)

async function install(workspace: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const [out, err]: [string[], string[]] = [[], []]
  fs.mkdirSync(workspace, { recursive: true })
  const code = await run(['pack', 'install', ...args, '--dir', workspace], { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root, inIsTerminal: true, errIsTerminal: true })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

it('leaves out the pack that does not fit as it is written, says so before the question, and installs the ones before and after it', { timeout: 120_000 }, async () => {
  const from = path.join(root, 'from')
  lay(from, 'a', many(40, FULL))
  lay(from, 'b', [...many(40, FULL), ...many(20, LETTERS)])
  lay(from, 'c', [SMALL_PICTURE])
  const workspace = path.join(root, 'ws')

  const ran = await install(workspace, from)
  expect(ran.out.split('\n').filter((line) => line.includes('Not installed.') || line.includes('Writes '))).toEqual(['  Writes 41 files into "packs/a".', `  Not installed. ${WRITE_SAYS.noRoom}`, '  Writes 2 files into "packs/c".'])
  expect(ran.err).toContain('Install these 2 packs into ')
  expect(ran.out.split('\n').slice(-3)).toEqual(['Installed "a".', 'Installed "c".', '2 packs installed. If the app is open, go back to its window: it shows the packs.'])
  expect(ran.code).toBe(EXIT.refused)
  expect(fs.readdirSync(path.join(workspace, 'packs')).sort()).toEqual(['a', 'c'])

  // By itself it fits: the packs that are installed already take no room.
  const alone = await install(workspace, from, '--only', 'b')
  expect([alone.code, fs.readdirSync(path.join(workspace, 'packs')).sort()]).toEqual([EXIT.ok, ['a', 'b', 'c']])
})

it('says of a pack that no install has room for that it is too large as it is written, and asks nothing', { timeout: 120_000 }, async () => {
  const workspace = path.join(root, 'ws-large')
  const ran = await install(workspace, lay(root, 'large', [...many(83, FULL), ...many(20, LETTERS)]))
  expect([ran.code, vi.mocked(typedLine).mock.calls.length, fs.readdirSync(workspace)]).toEqual([EXIT.refused, 0, []])
  expect(ran.out.split('\n').slice(-2)).toEqual([`  Not installed. ${WRITE_SAYS.tooLarge}`, 'Nothing was installed.'])
})
