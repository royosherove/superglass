import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CARD_SAYS } from '../../src/extend/packs/card'
import { LEFT_SAYS, MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { fileEndsRead } from '../../src/model/fileEnds'
import { markWritten } from '../../src/model/formatMarks'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `pack check`, `pack install` and `pack list` of a pack in a folder of this computer that says that it brings
 * extensions: the count is said in one line of what was left, the pack installs, and no file of its folder
 * "extensions" is written into the workspace.
 */

const [END] = fileEndsRead('extension')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>'
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
/** Letters that stand in no other file of these packs: none of them may be found in a workspace. */
const NEVER_WRITTEN = '{ "made-up": "qzj-never-written" }'
const LEFT_OUT = `  Left out: ${LEFT_SAYS.extensionsNotAdded(2)}`

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pottery-packs-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function fresh(name: string): string {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

/** A pack with one shape and one picture; with `says` its small file says that it brings extensions; `files` lie in its folder "extensions". */
function pack(folder: string, { says = true, files = 2, shape = true }: { says?: boolean; files?: number; shape?: boolean } = {}): string {
  const brings = { ...(shape && { shapes: { contract: 1 }, icons: { contract: 1 } }), ...(says && { extensions: { contract: 1 } }) }
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, PACK_FILE), JSON.stringify({ format: markWritten('pack'), version: 1, name: 'Pottery', brings }))
  if (shape) {
    fs.mkdirSync(path.join(folder, 'shapes'))
    fs.mkdirSync(path.join(folder, 'icons'))
    fs.writeFileSync(path.join(folder, 'shapes', 'kiln.json'), KILN)
    fs.writeFileSync(path.join(folder, 'icons', 'wheel.svg'), SVG)
  }
  if (files > 0) fs.mkdirSync(path.join(folder, 'extensions'))
  for (let at = 0; at < files; at += 1) fs.writeFileSync(path.join(folder, 'extensions', `view-${at}${END}`), NEVER_WRITTEN)
  return folder
}

interface Ran {
  code: number
  out: string[]
  err: string
}

/** Runs `pack` with these arguments, with nobody at a terminal. */
async function ran(args: string[]): Promise<Ran> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(`out ${text}`), err: (text) => said.push(`err ${text}`), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  const code = await run(['pack', ...args], io)
  const of = (stream: string): string => said.filter((text) => text.startsWith(stream)).map((text) => text.slice(4)).join('\n')
  return { code, out: of('out').split('\n'), err: of('err') }
}

/** Every file under a folder, by its path inside it. */
function filesUnder(folder: string, inside = ''): string[] {
  return fs.readdirSync(path.join(folder, inside), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(folder, path.join(inside, entry.name)) : [path.join(inside, entry.name)])).sort()
}

describe(`${NAME.command} pack of a pack that says that it brings extensions`, () => {
  it('check says a line for each file that is no extension, no count of what an install adds, and ends with exit 1', async () => {
    const checked = await ran(['check', pack(path.join(fresh('from'), 'pottery')), '--dir', fresh('ws')])
    expect(checked.out.filter((line) => line.includes('not added') || line.includes('Views and rules'))).toEqual([])
    expect(checked.out.at(-1)).toBe(`${NAME.display} takes this pack, but not everything in it: see the 2 lines that begin with Left out.`)
    expect(checked.code).toBe(EXIT.failed)
  })

  it('check of a pack that brings nothing else says the fault of a folder of extension files, with its count', async () => {
    const checked = await ran(['check', pack(path.join(fresh('from'), 'pottery'), { shape: false }), '--dir', fresh('ws')])
    expect(checked.out.filter((line) => line.includes('extension'))).toEqual([expect.stringContaining(CARD_SAYS.extensionFiles(2))])
    expect(checked.out.at(-1)).toBe(`${NAME.display} does not take this pack: 1 fault.`)
    expect(checked.code).toBe(EXIT.failed)
  })

  it('the list before an install says the count in one line of what was left, and a dry run writes nothing', async () => {
    const workspace = fresh('ws')
    const listed = await ran(['install', pack(path.join(fresh('from'), 'pottery')), '--dir', workspace, '--dry-run'])
    expect(listed.out.filter((line) => line.includes('not added'))).toEqual([LEFT_OUT])
    expect(fs.existsSync(path.join(workspace, 'packs', 'pottery'))).toBe(false)
  })

  it('installs: the shape and the picture are written, no file of "extensions" is, and a second install says that it is installed already', async () => {
    const workspace = fresh('ws')
    const folder = pack(path.join(fresh('from'), 'pottery'))
    const installed = await ran(['install', folder, '--dir', workspace, '--yes'])
    expect(installed.code).toBe(EXIT.ok)
    expect(filesUnder(path.join(workspace, 'packs', 'pottery'))).toEqual(['icons/wheel.svg', 'shapes/kiln.json', PACK_FILE].sort())
    for (const file of filesUnder(workspace)) expect(fs.readFileSync(path.join(workspace, file), 'utf8')).not.toContain('qzj-never-written')

    const again = await ran(['install', folder, '--dir', workspace, '--yes'])
    expect(again.code).toBe(EXIT.ok)
    expect(again.out.join('\n')).toContain('Installed already')

    const list = await ran(['list', '--dir', workspace])
    expect(list.code).toBe(EXIT.ok)
    expect(list.out.join('\n')).toContain('Pottery')
    expect(list.out.filter((line) => line.includes('extension'))).toEqual([])
  })

  it('a folder of three packs with such a pack in the middle: all three install', async () => {
    const workspace = fresh('ws')
    const shelf = fresh('shelf')
    pack(path.join(shelf, 'bowls'), { says: false, files: 0 })
    pack(path.join(shelf, 'jugs'))
    pack(path.join(shelf, 'vases'), { says: false, files: 0 })
    const installed = await ran(['install', shelf, '--dir', workspace, '--yes'])
    expect(installed.code).toBe(EXIT.ok)
    expect(fs.readdirSync(path.join(workspace, 'packs')).filter((name) => !name.startsWith('.')).sort()).toEqual(['bowls', 'jugs', 'vases'])
    expect(filesUnder(path.join(workspace, 'packs', 'jugs'))).toEqual(['icons/wheel.svg', 'shapes/kiln.json', PACK_FILE].sort())
  })

  it('a pack that does not say extensions and holds such a folder: a check says one line more, and install says and writes what it does without the folder', async () => {
    const [withFolder, without] = [pack(path.join(fresh('from'), 'pottery'), { says: false }), pack(path.join(fresh('from'), 'pottery'), { says: false, files: 0 })]
    const lines = async (folder: string, ...args: string[]): Promise<[number, string]> => {
      const workspace = fresh('ws')
      const { code, out } = await ran([...args, folder, '--dir', workspace, '--json'])
      return [code, out.join('\n').replaceAll(path.dirname(folder), '<from>').replaceAll(workspace, '<workspace>').replaceAll(/"mark": ?"[0-9a-f]+"/g, '"mark"')]
    }
    const [withIt, withoutIt] = [await lines(withFolder, 'check'), await lines(without, 'check')]
    expect([withIt[0], withoutIt[0]]).toEqual([EXIT.failed, EXIT.ok])
    expect(JSON.parse(withIt[1]).packs[0]).toEqual({ ...JSON.parse(withoutIt[1]).packs[0], left: [MEMBER_LEFT.notSaid(2)] })
    expect(await lines(withFolder, 'install', '--dry-run')).toEqual(await lines(without, 'install', '--dry-run'))
    const workspace = fresh('ws')
    expect((await ran(['install', withFolder, '--dir', workspace, '--yes'])).code).toBe(EXIT.ok)
    expect(filesUnder(path.join(workspace, 'packs', 'pottery'))).toEqual(['icons/wheel.svg', 'shapes/kiln.json', PACK_FILE].sort())
  })
})
