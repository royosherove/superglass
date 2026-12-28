import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ExtensionShelf, openExtensionShelf } from '../server/extensions'
import { heldForPlan } from '../server/packInstall/heldForPlan'
import { ADD_SAYS, addPackMembers } from '../src/api/addPackMembers'
import type { MemberAsRead, PackMembersAdded, PackMembersAsk } from '../src/api/addPackMembers'
import { EXTENSION_WORDS } from '../src/api/extensions'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { EXTENSION_LIMITS } from '../src/extend/format'
import { kinds, workOf } from '../src/extend/kinds'
import { packExtensions } from '../src/extend/packs/packExtensions'
import { PLAN_SAYS, planMembersOfInstall } from '../src/extend/packs/planMembers'
import gate from '../src/extend/rule/examples/gate-before-production.superglass-ext.json'
import { ONLY_THE_PERSON } from '../src/extend/shelf'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { portOf } from './commands/extend'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { resolveWhere } from './where'

/**
 * The adding of the members of packs through the shelf of a workspace folder with no server: the port of
 * `superglass extension`, what the folder holds as the plan of an install is handed it, and members that the
 * one maker of members made. The trade of these rows is a cooperage.
 */

const VIEW = { ...costs, id: 'x-staves-by-cask', name: 'Staves by cask' }
const RULE = { ...gate, id: 'x-hoops-before-heads', name: 'Hoops before heads' }
const [block] = costs.content.dock.blocks
/** The view with one more column. */
const VIEW_WIDER = { ...VIEW, content: { ...costs.content, dock: { ...costs.content.dock, blocks: [{ ...block, columns: [...block.columns, 'tokens'] }] } } }

const fileOf = (id: string): string => `${id}.superglass-ext.json`
const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex')

/** A member as the check of a pack makes it of the text of its file. */
function memberOf(extension: { id: string }): MemberAsRead {
  const text = JSON.stringify(extension)
  const [judged] = packExtensions([{ name: fileOf(extension.id), text }])
  if ('left' in judged) throw new Error(judged.left)
  return { member: judged.member, sha256: sha256(text) }
}

let root: string
let dir: string

beforeAll(async () => {
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
  root = await mkdtemp(path.join(tmpdir(), 'cooperage-adds-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  dir = await mkdtemp(path.join(root, 'yard-'))
})

function io(out: string[] = []): Io {
  return {
    out: (text) => out.push(text),
    err: (text) => out.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
}

/** `superglass extension <words> --dir <the folder of the row>`: its exit and what it printed. */
async function extension(...words: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const code = await run(['extension', ...words, '--dir', dir], io(out))
  return { code, out: out.join('\n') }
}

/** The function on the folder of the row: the port of the command, and what the folder holds as an install is handed it. */
async function add(packs: MemberAsRead[][], replace = false, port?: PackMembersAsk['port'], between: (id: string) => Promise<unknown> = async () => undefined): Promise<PackMembersAdded> {
  const { listing, read } = await heldForPlan(dir, packs.flat().map((one) => one.member.extension.id))
  // What is left at the showing is handed as added, so that the row meets the plan at the adding.
  const shown = planMembersOfInstall(packs.map((pack) => pack.map((one) => one.member)), listing, read, replace).map((plan) => plan.map(({ does }) => (does === 'left' ? 'add' : does)))
  return addPackMembers({
    port: port ?? (await portOf(await resolveWhere({ dir }, io()))),
    held: (ids) => heldForPlan(dir, ids),
    packs,
    shown,
    asShown: read,
    readAgain: async ({ pack, member, id }) => (await between(id), packs[pack][member]),
    replace,
  })
}

const became = (answer: PackMembersAdded): [string, string][] => answer.packs.flat().map((one) => [one.became, one.says])

/** Every file under the folder of extensions: its name from there, its size and the SHA-256 of its bytes. */
async function underExtensions(): Promise<Record<string, string>> {
  const folder = path.join(dir, 'extensions')
  const names = await readdir(folder, { recursive: true }).catch(() => [] as string[])
  const files: Record<string, string> = {}
  for (const name of names.sort()) {
    const at = path.join(folder, name)
    if (!(await stat(at)).isFile()) continue
    const bytes = await readFile(at)
    files[name] = `${bytes.length} ${sha256(bytes)}`
  }
  return files
}

const keptFile = (id: string): Promise<Buffer> => readFile(path.join(dir, 'extensions', fileOf(id)))

describe('the members of packs are added through the shelf of a workspace folder', () => {
  it('a view and a rule of two packs are both added: the shelf opened anew holds each as added by a person and on, and the command lists them under Added', async () => {
    const answer = await add([[memberOf(VIEW)], [memberOf(RULE)]])
    expect(became(answer)).toEqual([
      ['added', EXTENSION_WORDS.added('"Staves by cask"')],
      ['added', EXTENSION_WORDS.added('"Hoops before heads"')],
    ])
    const anew = new ExtensionShelf(dir)
    expect([VIEW.id, RULE.id].map((id) => anew.read(id)).map((kept) => [kept?.by, kept?.accepted, kept?.on])).toEqual([
      ['person', true, true],
      ['person', true, true],
    ])
    expect(Object.keys(await underExtensions())).toEqual([fileOf(RULE.id), fileOf(VIEW.id)])
    const listed = await extension('list')
    expect(listed.code).toBe(EXIT.ok)
    const underAdded = listed.out.slice(listed.out.indexOf('\nAdded:\n'))
    expect(underAdded).toContain('Staves by cask')
    expect(underAdded).toContain('Hoops before heads')
    expect(listed.out).not.toContain('Offered')
  })

  it('the same members a second time: each is the same, and no file under extensions is touched', async () => {
    const packs = [[memberOf(VIEW)], [memberOf(RULE)]]
    await add(packs)
    const before = await underExtensions()
    expect(became(await add(packs))).toEqual(Array(2).fill(['same', ADD_SAYS.same]))
    expect(became(await add(packs, true))).toEqual(Array(2).fill(['same', ADD_SAYS.same]))
    expect(await underExtensions()).toEqual(before)
  })

  it('another content without replace is not added and the kept file stays to the byte; with replace it is changed, and undo brings the old one back', async () => {
    await add([[memberOf(VIEW)]])
    const before = await keptFile(VIEW.id)
    expect(became(await add([[memberOf(VIEW_WIDER)]]))).toEqual([['notAdded', PLAN_SAYS.added]])
    expect((await keptFile(VIEW.id)).equals(before)).toBe(true)

    expect(became(await add([[memberOf(VIEW_WIDER)]], true))).toEqual([['changed', EXTENSION_WORDS.changed({ name: '"Staves by cask"', accepted: true, on: true })]])
    expect(new ExtensionShelf(dir).read(VIEW.id)?.content).toEqual(VIEW_WIDER.content)
    expect((await extension('undo', VIEW.id)).code).toBe(EXIT.ok)
    expect(new ExtensionShelf(dir).read(VIEW.id)?.content).toEqual(VIEW.content)
  })

  it('one that was taken out is not added again, and undo still puts the old one back', async () => {
    await add([[memberOf(VIEW)]])
    expect((await extension('remove', VIEW.id)).code).toBe(EXIT.ok)
    expect(became(await add([[memberOf(VIEW_WIDER)]], true))).toEqual([['notAdded', PLAN_SAYS.takenOut]])
    expect(await underExtensions().then((files) => Object.keys(files).includes(fileOf(VIEW.id)))).toBe(false)
    expect((await extension('undo', VIEW.id)).code).toBe(EXIT.ok)
    expect(new ExtensionShelf(dir).read(VIEW.id)).toMatchObject({ accepted: true, content: VIEW.content })
  })

  it('one that comes and is taken out between the plan and the put: not added, and undo still puts it back', async () => {
    const between = async (): Promise<void> => {
      new ExtensionShelf(dir).put(VIEW_WIDER, 'person', { accept: true })
      expect((await extension('remove', VIEW.id)).code).toBe(EXIT.ok)
    }
    expect(became(await add([[memberOf(VIEW)]], false, undefined, between))).toEqual([['notAdded', PLAN_SAYS.takenOut]])
    expect((await extension('undo', VIEW.id)).code).toBe(EXIT.ok)
    expect(new ExtensionShelf(dir).read(VIEW.id)).toMatchObject({ content: VIEW_WIDER.content })
  })

  it('a file that is laid by hand under the name between the plan and the put, whose text says another id: not added, and its bytes stay', async () => {
    const text = JSON.stringify({ ...VIEW, id: 'x-another' })
    const between = async (): Promise<void> => {
      await mkdir(path.join(dir, 'extensions'), { recursive: true })
      await writeFile(path.join(dir, 'extensions', fileOf(VIEW.id)), text)
    }
    expect(became(await add([[memberOf(VIEW)]], true, undefined, between))).toEqual([['notAdded', PLAN_SAYS.unread]])
    expect(await keptFile(VIEW.id)).toEqual(Buffer.from(text))
  })

  it('one whose name comes to be kept under another id between the plan and the put: not added, and the member after it is', async () => {
    const between = async (id: string): Promise<void> => {
      if (id === VIEW.id) new ExtensionShelf(dir).put({ ...VIEW, id: 'x-by-hand' }, 'person', { accept: true })
    }
    expect(became(await add([[memberOf(VIEW), memberOf(RULE)]], false, undefined, between))).toEqual([
      ['notAdded', PLAN_SAYS.keptName],
      ['added', EXTENSION_WORDS.added('"Hoops before heads"')],
    ])
  })

  it('a kept file of that id under other capitals of its name: not added, and that file stays to the byte', async () => {
    const capitals = path.join(dir, 'extensions', fileOf('X-Staves-By-Cask'))
    await mkdir(path.dirname(capitals), { recursive: true })
    await writeFile(capitals, JSON.stringify(VIEW_WIDER))
    const before = await underExtensions()
    expect(became(await add([[memberOf(VIEW)]], true))).toEqual([['notAdded', PLAN_SAYS.unread]])
    expect(await underExtensions()).toEqual(before)
  })

  it('a workspace that holds forty: not added', async () => {
    const shelf = new ExtensionShelf(dir)
    for (let at = 0; at < EXTENSION_LIMITS.extensions; at += 1) expect(shelf.put({ ...VIEW, id: `x-cask-${at}`, name: `Cask ${at}` }, 'person', { accept: true }).ok).toBe(true)
    expect(became(await add([[memberOf(VIEW)], [memberOf(RULE)]]))).toEqual(Array(2).fill(['notAdded', PLAN_SAYS.full]))
    expect(Object.keys(await underExtensions()).filter((name) => !name.includes(path.sep))).toHaveLength(EXTENSION_LIMITS.extensions)
  })

  it('the shelf asked as an agent: every member is not added in the sentence of the shelf, and no file is written', async () => {
    const shelf = await openExtensionShelf(dir)
    const asAnAgent: PackMembersAsk['port'] = {
      put: async (sent, options) => shelf.put(sent, 'agent', options),
    }
    expect(became(await add([[memberOf(VIEW)], [memberOf(RULE)]], false, asAnAgent))).toEqual(Array(2).fill(['notAdded', ONLY_THE_PERSON]))
    expect(await underExtensions()).toEqual({})
  })
})

describe('superglass extension on a workspace where a folder of the extensions is a link', () => {
  it.each(['extensions', 'extensions/.history', `extensions/.history/${VIEW.id}`])('%s: add says one sentence, remove says it too, undo finds nothing to put back, and the folder that the link leads to stays as it is', async (place) => {
    await add([[memberOf(VIEW)]])
    await add([[memberOf(VIEW_WIDER)]], true)
    const outside = path.join(await mkdtemp(path.join(root, 'outside-')), 'kept')
    await rename(path.join(dir, place), outside)
    await symlink(outside, path.join(dir, place))
    const files = async (): Promise<unknown> => [await readdir(outside, { recursive: true }), await underExtensions()]
    const before = await files()
    const source = path.join(root, `sent-${path.basename(dir)}.json`)
    await writeFile(source, JSON.stringify(VIEW))
    const sentence = `"${place}" in the workspace is a link, not a real folder, so nothing is kept there.`
    for (const words of [['add', source, '--accept'], ['remove', VIEW.id]]) {
      const answer = await extension(...words)
      expect([answer.code, answer.out]).toEqual([EXIT.refused, expect.stringContaining(sentence)])
    }
    expect((await extension('undo', VIEW.id)).code).toBe(EXIT.refused)
    expect(await files()).toEqual(before)
  })
})
