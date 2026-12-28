import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { lay, smallFile, SVG } from '../../server/packInstall/testing/laid'
import type { Laid } from '../../server/packInstall/testing/laid'
import { CARD_SAYS } from '../../src/extend/packs/card'
import { MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { run } from '../run'

/** A check of a folder of which an install writes nothing says what the list before that install says. */

const [END] = fileEndsRead('extension')
const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">'
const SCRIPT = `${OPEN}<script>0</script><rect width="8" height="8"/></svg>`
/** A picture with a word in a letter that has no path here. */
const WORD = `${OPEN}<rect width="8" height="8"/><text x="1" y="6" font-size="4">${String.fromCodePoint(0x5d0)}</text></svg>`
const VIEW = JSON.stringify(firings('x-firings', 'Firings'))

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-check-nothing-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

async function pack(...args: string[]): Promise<{ code: number; out: string[] }> {
  const out: string[] = []
  const code = await run(['pack', ...args], { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root })
  return { code, out: out.join('\n').split('\n') }
}

/** The lines of the card in the list before an install of this folder. */
async function cardOfInstall(folder: string): Promise<string[]> {
  const workspace = fs.mkdtempSync(path.join(root, 'ws-'))
  return (await pack('install', folder, '--dir', workspace, '--dry-run')).out.slice(1, -1)
}

const FOLDERS: readonly (readonly [string, { [name: string]: Laid }])[] = [
  ['every picture holds a script', { 'superglass-pack.json': smallFile('Pots', 'icons'), icons: { 'a.svg': SCRIPT, 'b.svg': SCRIPT } }],
  ['the one picture holds a word that is not kept', { 'superglass-pack.json': smallFile('Pots', 'icons'), icons: { 'a.svg': WORD } }],
  ['beside a view, every picture is left', { 'superglass-pack.json': smallFile('Pots', 'icons', 'extensions'), icons: { 'a.svg': SCRIPT }, extensions: { [`x-firings${END}`]: VIEW } }],
  ['the pictures lie in icons and there is no small file', { icons: { 'a.svg': SVG } }],
  ['the pictures lie in icons beside a view, with no small file', { icons: { 'a.svg': SVG }, [`x-firings${END}`]: VIEW }],
]

it.each(FOLDERS)('says the card of the install and does not take the pack: %s', async (title, holds) => {
  const folder = lay(path.join(root, title.replaceAll(/\W+/g, '-').slice(0, 40)), holds)
  const { code, out } = await pack('check', folder)
  const card = await cardOfInstall(folder)
  expect(card.filter((line) => line.startsWith('  Fault: '))).toHaveLength(1)
  expect([code, out.slice(0, -1), out.at(-1)]).toEqual([EXIT.failed, card, `${NAME.display} does not take this pack: 1 fault.`])
})

it('says beside that card where a file of a view that lies outside its folder goes', async () => {
  const folder = lay(path.join(root, 'misplaced'), { 'superglass-pack.json': smallFile('Pots', 'icons'), icons: { 'a.svg': SCRIPT }, [`x-firings${END}`]: VIEW })
  const { code, out } = await pack('check', folder)
  expect([code, out[1], out[2]]).toEqual([EXIT.failed, `  Fault: ${CARD_SAYS.nothing}`, `  Left out: ${MEMBER_LEFT.misplaced(1, false)}`])
})

it('takes the pack where one of its pictures is written, and where a shape is', async () => {
  const kiln = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
  const one = lay(path.join(root, 'one'), { 'superglass-pack.json': smallFile('Pots', 'icons'), icons: { 'a.svg': SCRIPT, 'b.svg': SVG } })
  const shape = lay(path.join(root, 'shape'), { 'superglass-pack.json': smallFile('Pots', 'icons', 'shapes'), icons: { 'a.svg': SCRIPT }, shapes: { 'kiln.json': kiln } })
  for (const folder of [one, shape]) expect((await pack('check', folder)).out.at(-1)).toBe(`${NAME.display} takes this pack.`)
})

it('names the packs of a folder and not the folder icons beside them, and still a pack that is itself named icons', async () => {
  const pots = { 'superglass-pack.json': smallFile('Pots', 'icons'), icons: { 'a.svg': SVG } }
  const heads = async (folder: string): Promise<string[]> => (await pack('check', folder)).out.filter((line) => /^"/.test(line)).map((line) => line.split(':')[0])
  expect(await heads(lay(path.join(root, 'beside'), { icons: { 'a.svg': SVG }, pots }))).toEqual(['"pots"'])
  expect(await heads(lay(path.join(root, 'named'), { icons: pots, pots }))).toEqual(['"icons"', '"pots"'])
})
