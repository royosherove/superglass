import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startStandIn } from '../../server/outsideStandIn'
import type { StandIn } from '../../server/outsideStandIn'
import { lay, smallFile, SVG } from '../../server/packInstall/testing/laid'
import { EXTENSION_FORMAT } from '../../src/extend/format'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { IN_WORKSPACE_FIRST, NOT_ADDED_FIRST, NOTHING_KEPT } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `superglass pack install <address>` of a pack that brings a view and a rule: the list names each as the list
 * of the same pack in a folder of this computer does, and the install writes the pack alone. A stand-in for the
 * internet answers in GitHub's place (server/outsideStandIn.ts): no row here reaches a network.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../../server/outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

const [END] = fileEndsRead('extension')
const MILL_AT = 'octo/cloth/mill@main'
const KNOWS_NOT = 'does not know'

const member = (id: string, kind: string, name: string, content: Record<string, unknown>): string => JSON.stringify({ format: EXTENSION_FORMAT, version: 1, id, kind, contract: 1, name, about: `About ${name}.`, content })
const VIEW = member('x-bobbins', 'view', 'Bobbins', { icon: 'coins', plays: 'load', lens: 'cost', card: { say: '{measure.cost} in all.' }, dock: { title: 'Bobbins', blocks: [{ block: 'table', of: 'shapes', columns: ['name', 'cost'] }] } })
const RULE = member('x-dyed-first', 'rule', 'Dyed first', { level: 'warning', shapes: { does: 'agent' }, reaches: { concept: ['production'] }, without: { concept: 'approval-gate' }, say: '{name} ships to {to} with no check before it.' })
/** A pack "mill" with one picture, a view and a rule. */
const MILL: Held = { [PACK_FILE]: smallFile('Mill', 'icons', 'extensions'), icons: { 'loom.svg': SVG }, extensions: { [`x-bobbins${END}`]: VIEW, [`x-dyed-first${END}`]: RULE } }

let standIn: StandIn
let root: string
let made = 0

const fresh = (name: string): string => {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-install-address-members-'))
  vi.stubEnv('TMPDIR', fresh('temporary'))
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await standIn.close()
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(async () => {
  standIn.reset()
  const zip = Buffer.from(await (await repositoryZip({ mill: MILL })).arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(zip)
  })
})

interface Ran {
  code: number
  text: string
  /** The lines of the views and rules. */
  members: string[]
}

async function install(from: string, workspace: string, ...more: string[]): Promise<Ran> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  const code = await run(['pack', 'install', from, '--dir', workspace, ...more], io)
  const text = said.join('\n')
  return { code, text, members: text.split('\n').filter((line) => line.includes('(x-')) }
}

const everyName = (folder: string): string[] => (fs.readdirSync(folder, { recursive: true }) as string[]).sort()

describe('pack install of a GitHub address of a pack with a view and a rule', () => {
  it('lists each as the same pack in a folder of this computer is listed, with the line that counts their files, and asks GitHub once', async () => {
    const ofFolder = await install(lay(path.join(fresh('from'), 'mill'), MILL), fresh('ws'), '--yes')
    const ofAddress = await install(MILL_AT, fresh('ws'), '--yes')
    expect([ofFolder.code, ofAddress.code]).toEqual([EXIT.ok, EXIT.ok])
    expect(ofAddress.members).toEqual(ofFolder.members)
    expect(ofAddress.members.map((line) => [line.slice(0, line.indexOf(':')), line.includes(NOT_ADDED_FIRST), line.endsWith(`${IN_WORKSPACE_FIRST} ${NOTHING_KEPT}`)])).toEqual([
      ['  View "Bobbins" (x-bobbins)', true, true],
      ['  Rule "Dyed first" (x-dyed-first)', true, true],
    ])
    expect([ofAddress.text.includes(LEFT_SAYS.extensionsNotAdded(2)), ofAddress.text.includes(KNOWS_NOT)]).toEqual([true, false])
    expect([standIn.dialled.length, standIn.got.length]).toEqual([1, 1])
  })

  it('carries them in --json under extensions, with the four keys', async () => {
    const { code, text } = await install(MILL_AT, fresh('ws'), '--dry-run', '--json')
    const [pack] = (JSON.parse(text) as { packs: { extensions: Record<string, string>[] }[] }).packs
    expect(code).toBe(EXIT.ok)
    expect(pack.extensions.map((one) => [Object.keys(one), one.id, one.kind, one.name])).toEqual([
      [['id', 'kind', 'name', 'says'], 'x-bobbins', 'view', 'Bobbins'],
      [['id', 'kind', 'name', 'says'], 'x-dyed-first', 'rule', 'Dyed first'],
    ])
  })

  it('writes the pack alone: no file of "extensions" stands in the workspace, and the same line a second time says that the pack is installed already', async () => {
    const workspace = fresh('ws')
    expect((await install(MILL_AT, workspace, '--yes')).code).toBe(EXIT.ok)
    const written = everyName(workspace)
    expect(written.filter((name) => name.includes('extensions'))).toEqual([])
    expect(written.filter((name) => !name.startsWith('packs'))).toEqual([])
    expect(written).toContain(path.join('packs', 'mill', 'icons', 'loom.svg'))
    const again = await install(MILL_AT, workspace, '--yes')
    expect([again.code, again.text.includes('Installed already: its files stay as they are.'), again.text.includes(KNOWS_NOT)]).toEqual([EXIT.ok, true, false])
    expect(again.members.length).toBe(2)
    expect(everyName(workspace)).toEqual(written)
  })
})
