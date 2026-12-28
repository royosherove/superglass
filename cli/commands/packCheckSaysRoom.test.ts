import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { lay, openedUntil, smallFile, SVG } from '../../server/packInstall/testing/laid'
import type { Laid } from '../../server/packInstall/testing/laid'
import { WRITE_SAYS } from '../../server/packInstall/write'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { run } from '../run'

/** A check of a pack and the list before its install say the same of its room: both count it as an install writes it. */

const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">'
/** A picture as heavy as one may be, and written as it came. */
const FULL = `${`${OPEN}<g>`.padEnd(PACK_LIMITS.svgBytes - 60)}${'<rect width="8" height="8"/></g></svg>'.padStart(60)}`
/** A light picture of many letters: it is written with a path for each letter. */
const LETTERS = `${OPEN}${Array.from({ length: 5 }, (_, at) => `<text x="2" y="${20 * at + 20}" font-size="8">${'B8'.repeat(20)}</text>`).join('')}</svg>`
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })

const pictures = (count: number, picture: string, name = 'i'): { [file: string]: Laid } => Object.fromEntries(Array.from({ length: count }, (_, at) => [`${name}${at}.svg`, picture]))
const packOf = (name: string, icons: { [file: string]: Laid }): { [file: string]: Laid } => ({ 'superglass-pack.json': smallFile(name, 'icons'), icons })

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-check-room-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

async function pack(...args: string[]): Promise<{ code: number; out: string[] }> {
  const out: string[] = []
  const code = await run(['pack', ...args], { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root })
  return { code, out: out.join('\n').split('\n') }
}

/** What the list before an install of this folder says, line by line without what stands in front of each. */
async function installSays(folder: string): Promise<string[]> {
  const workspace = fs.mkdtempSync(path.join(root, 'ws-'))
  return (await pack('install', folder, '--dir', workspace, '--dry-run')).out.map((line) => line.trim().replace(/^Not installed\. /, ''))
}

const faultsOf = ({ out }: { out: string[] }): string[] => out.flatMap((line) => (line.startsWith('  Fault: ') ? [line.slice('  Fault: '.length)] : []))

it('does not take a pack that is too large as the app writes it, in the sentence of an install, and prints no page of it', { timeout: 120_000 }, async () => {
  const folder = lay(path.join(root, 'large'), packOf('Large', { ...pictures(83, FULL), ...pictures(20, LETTERS, 'w') }))
  const checked = await pack('check', folder)
  expect([checked.code, faultsOf(checked), checked.out.at(-1)]).toEqual([EXIT.failed, [WRITE_SAYS.tooLarge], `${NAME.display} does not take this pack: 1 fault.`])
  expect(await installSays(folder)).toContain(WRITE_SAYS.tooLarge)
  const page = await pack('check', folder, '--page')
  expect([page.code, page.out]).toEqual([checked.code, checked.out])
  const json = JSON.parse((await pack('check', folder, '--json')).out.join('\n')) as { taken: boolean; packs: { taken: boolean; faults: string[] }[] }
  expect([json.taken, json.packs[0].taken, json.packs[0].faults]).toEqual([false, false, [WRITE_SAYS.tooLarge]])
})

it('does not take a pack whose files are more than one install reads, in the sentence of an install', { timeout: 120_000 }, async () => {
  const shapes = Object.fromEntries(Array.from({ length: 45 }, (_, at) => [[`s${at}.json`, KILN], [`s${at}.svg`, FULL]] as const).flat())
  const folder = lay(path.join(root, 'both-kinds'), { 'superglass-pack.json': smallFile('Both kinds', 'icons', 'shapes'), icons: pictures(45, FULL), shapes })
  const checked = await pack('check', folder)
  expect([checked.code, faultsOf(checked)]).toEqual([EXIT.failed, ['One install reads 16 MB: 1 folder was not read.']])
  expect(await installSays(folder)).toContain(faultsOf(checked)[0])
})

it('takes a pack that is just within the room, and in a folder of packs says the fault under the one that is not', { timeout: 120_000 }, async () => {
  const folder = path.join(root, 'several')
  lay(path.join(folder, 'heavy'), packOf('Heavy', pictures(83, FULL)))
  lay(path.join(folder, 'heavier'), packOf('Heavier', { ...pictures(83, FULL), ...pictures(20, LETTERS, 'w') }))
  lay(path.join(folder, 'light'), packOf('Light', { 'box.svg': SVG }))
  const alone = await pack('check', path.join(folder, 'heavy'))
  expect([alone.code, faultsOf(alone)]).toEqual([EXIT.ok, []])
  // Each is counted by itself: what the packs of one folder weigh together is no fault of one of them.
  const checked = await pack('check', folder)
  expect([checked.code, faultsOf(checked), checked.out.at(-1)]).toEqual([EXIT.failed, [WRITE_SAYS.tooLarge], `${NAME.display} does not take 1 of these 3 packs.`])
  expect(checked.out.indexOf(`  Fault: ${WRITE_SAYS.tooLarge}`)).toBe(checked.out.indexOf('"heavier": "Heavier"') + 1)
})

it('opens each picture once where an install writes too much, and none where it reads too much, and says nothing of one', { timeout: 120_000 }, async () => {
  const scripted = `${OPEN}<script>0</script><rect width="8" height="8"/></svg>`
  const opensOf = async (folder: string, fault: string): Promise<number[]> => {
    const { files, answer } = await openedUntil(() => pack('check', folder))
    expect([faultsOf(answer), answer.out.slice(2)]).toEqual([[fault], [`${NAME.display} does not take this pack: 1 fault.`]])
    const drawn = ['icons', 'shapes'].flatMap((kind) => (fs.existsSync(path.join(folder, kind)) ? fs.readdirSync(path.join(folder, kind)) : [])).filter((file) => file.endsWith('.svg'))
    return [...new Set(drawn.map((file) => files.filter((one) => path.basename(one.file) === file).length))]
  }
  const written = lay(path.join(root, 'written'), packOf('Heavy', { ...pictures(83, FULL), ...pictures(20, LETTERS, 'w'), 'a.svg': scripted }))
  expect(await opensOf(written, WRITE_SAYS.tooLarge)).toEqual([1])
  const shapes = Object.fromEntries(Array.from({ length: 45 }, (_, at) => [[`s${at}.json`, KILN], [`s${at}.svg`, FULL]] as const).flat())
  const read = lay(path.join(root, 'read'), { 'superglass-pack.json': smallFile('Heavy', 'icons', 'shapes'), icons: { ...pictures(45, FULL), 'a.svg': scripted }, shapes })
  expect(await opensOf(read, 'One install reads 16 MB: 1 folder was not read.')).toEqual([0])
})
