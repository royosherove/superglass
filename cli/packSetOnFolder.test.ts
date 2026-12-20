import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Workspace } from '../server'
import { packSetId } from '../src/extend/packs/packIconSet'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * The icon set of a pack for the command line on a workspace folder with no server: the command's own process
 * holds the set while the pack stands in the folder, as a server does, so an operation puts a drawing in it.
 */

const PACK = 'jetty'
const SET = packSetId(PACK) as string

let root: string
let dir: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-pack-set-'))
  dir = path.join(root, 'diagrams')
  await mkdir(path.join(dir, 'packs', PACK, 'iconSet'), { recursive: true })
  await writeFile(path.join(dir, 'packs', PACK, 'superglass-pack.json'), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Jetty', brings: { iconSet: { contract: 1 } } }))
  await writeFile(path.join(dir, 'packs', PACK, 'iconSet', 'grammar.json'), JSON.stringify({ paper: '#fdf6e3', ink: '#1b2a4a' }))
  await new Workspace(dir).create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'inbox', id: 'in' }] })
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** One command line on the folder, with `stdin` as what is piped in. Nothing listens on port 1, so no server is found. */
async function onFolder(args: string[], stdin = ''): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => stdin,
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run([...args, '--dir', dir], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const wear = (): Promise<{ code: number; out: string; err: string }> => onFolder(['apply', 'flow', '-'], JSON.stringify([{ op: 'setSettings', shapeTheme: SET }]))

describe('the icon set of a pack, for the command line on a folder with no server', () => {
  it('is taken by an operation while the pack stands in the folder', async () => {
    expect(await wear()).toMatchObject({ code: EXIT.ok, err: '' })
    expect((await new Workspace(dir).get('flow')).document.settings.shapeTheme).toBe(SET)
  })

  it('is refused in one sentence once the pack went from the folder', async () => {
    await rename(path.join(dir, 'packs', PACK), path.join(root, 'taken-away'))
    const refused = await wear()
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(`The icon set of a pack "${PACK}" would go by this id, and none stands here: the pack is not installed in this workspace, or its icon set was left out ("superglass pack list" says which).`)
  })
})
