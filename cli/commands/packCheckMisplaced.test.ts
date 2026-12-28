import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { lay, smallFile, SVG } from '../../server/packInstall/testing/laid'
import type { Laid } from '../../server/packInstall/testing/laid'
import { MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import { run } from '../run'

/** Where the file of a view or a rule lies outside the folder "extensions" of its pack, a check counts it in one line and says where it goes. */

const [END] = fileEndsRead('extension')
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const view = (id: string): { [file: string]: Laid } => ({ [`${id}${END}`]: JSON.stringify(firings(id)) })

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-misplaced-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** What a check of a pack that holds this says as left out, with its exit code and all that it printed. */
async function leftOf(holds: { [name: string]: Laid }): Promise<{ code: number; left: string[]; out: string }> {
  made += 1
  const said: string[] = []
  const code = await run(['pack', 'check', lay(path.join(root, `case-${made}`, 'pottery'), holds)], { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root })
  const out = said.join('\n')
  return { code, out, left: out.split('\n').flatMap((line) => (line.startsWith('  Left out: ') ? [line.slice('  Left out: '.length)] : [])) }
}

it('counts those beside the small file, among the pictures and among the shapes in one line, with no name, and ends with exit 1', async () => {
  const { code, left, out } = await leftOf({
    'superglass-pack.json': smallFile('Pottery', 'icons', 'shapes'),
    ...view('x-top'),
    icons: { 'wheel.svg': SVG, ...view('x-among-pictures') },
    shapes: { 'kiln.json': KILN, ...view('x-among-shapes') },
  })
  expect([code, left]).toEqual([EXIT.failed, ['3 extension files outside its folder "extensions" were passed over: put them in that folder, and "extensions": { "contract": 1 } under "brings" in superglass-pack.json.']])
  expect(out).not.toContain('x-')
  expect(out).toContain(`${NAME.display} takes this pack, but not everything in it: see the 1 line that begins with Left out.`)
})

it('of a pack that says that it brings extensions says the folder alone, and reads those that lie in it', async () => {
  const { code, left, out } = await leftOf({ 'superglass-pack.json': smallFile('Pottery', 'icons', 'extensions'), ...view('x-top'), icons: { 'wheel.svg': SVG }, extensions: view('x-firings') })
  expect([code, left]).toEqual([EXIT.failed, ['1 extension file outside its folder "extensions" was passed over: put it in that folder.']])
  expect(out).toContain('View "Firings" (x-firings): ')
})

it('counts them in a folder of pictures or shapes that the small file does not say, and keeps the line of any other file there', async () => {
  const { left } = await leftOf({ 'superglass-pack.json': smallFile('Pottery', 'icons'), icons: { 'wheel.svg': SVG, 'notes.txt': 'Fired at dusk.' }, shapes: view('x-among-shapes') })
  expect(left).toEqual([MEMBER_LEFT.misplaced(1, false), "1 file that is not .svg was passed over: a pack's pictures are SVG."])
})

it('says nothing of a plain text, a name that begins with a dot, a link or a folder of such a name beside the small file, and ends with exit 0', async () => {
  const { code, left } = await leftOf({
    'superglass-pack.json': smallFile('Pottery', 'icons'),
    'README.md': 'A pottery.',
    LICENSE: 'Free.',
    '.wheel.svg': SVG,
    [`.x-hidden${END}`]: '{}',
    [`x-away${END}`]: { link: 'README.md' },
    [`x-folder${END}`]: {},
    icons: { 'wheel.svg': SVG },
  })
  expect([code, left]).toEqual([EXIT.ok, []])
})
