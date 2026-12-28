import * as fs from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ADD_SAYS } from '../../src/api/addPackMembers'
import { EXTENSION_WORDS } from '../../src/api/extensions'
import { EXTENSION_LIMITS } from '../../src/extend/format'
import { WITHOUT_ITS_PACK } from '../../src/extend/packs/addsSaid'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { PLAN_SAYS } from '../../src/extend/packs/planMembers'
import { checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead, fileNameWritten } from '../../src/model/fileEnds'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { PACKS_FOLDER } from '../packs'
import { EXTENSIONS_FOLDER } from '../shelfFiles'
import { follow } from '../testing/follow'
import type { StreamEvent } from '../testing/follow'
import { SVG, smallFile } from './testing/laid'

/**
 * The second request of `POST /api/pack-install` where a pack says `"extensions": true`: its views and rules are
 * added once the packs stand, as they were shown, on the shelf that the server holds. A real server on a free
 * port, a throwaway workspace and a stand-in in GitHub's place: no row here reaches a network. The trade of these
 * rows is a bakery.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

/** The pack at which the writer stops, where a row names one, and what a row does the moment a pack is written. */
const writer = vi.hoisted(() => ({ stopsAt: null as string | null, wrote: () => {} }))
vi.mock('./write', async (importOriginal) => {
  const real = await importOriginal<typeof import('./write')>()
  return {
    ...real,
    writePack: async (...handed: Parameters<typeof real.writePack>) => {
      if (handed[1].row.id === writer.stopsAt) return { ok: false, said: 'This pack could not be written.' }
      const written = await real.writePack(...handed)
      writer.wrote()
      return written
    },
  }
})

const HOUR = 60 * 60 * 1000
const [END] = fileEndsRead('extension')
type Said = Record<string, unknown>
type Listed = { pack: string; id: string; kind: string; name: string; says: string }[]

const bringing = (name: string, ...members: Said[]): Held => ({
  [PACK_FILE]: smallFile(name, 'icons', 'extensions'),
  icons: { 'loaf.svg': SVG },
  extensions: Object.fromEntries(members.map((member) => [`${String(member.id)}${END}`, JSON.stringify(member)])),
})
const LOAVES = firings('x-loaves', 'Loaves baked')
const PROVED: Said = { ...checkedFirst('x-proved'), name: 'Proved first' }
const TINS = firings('x-tins', 'Tins filled')
const OVEN = bringing('Oven', LOAVES, PROVED)
const SHELF = bringing('Shelf', TINS)

let root: string
let workspace: string
let server: RunningServer
let standIn: StandIn
const logged: string[] = []

beforeAll(async () => {
  // The route counts its looks by the clock: each row begins two hours after the one before it.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation((...said: unknown[]) => void logged.push(said.join(' ')))
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-adds-members-'))
  const [appDir, dir, home, temporary] = ['app', 'workspace', 'home', 'temporary'].map((name) => path.join(root, name))
  for (const folder of [appDir, dir, home, temporary]) fs.mkdirSync(folder)
  workspace = dir
  vi.stubEnv('HOME', home)
  vi.stubEnv('TMPDIR', temporary)
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  server = await startServer({ dir, port: 0, appDir })
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

beforeEach(async () => {
  vi.setSystemTime(Date.now() + 2 * HOUR)
  for (const folder of [PACKS_FOLDER, EXTENSIONS_FOLDER]) {
    fs.rmSync(path.join(workspace, folder), { recursive: true, force: true })
    fs.mkdirSync(path.join(workspace, folder))
  }
  Object.assign(writer, { stopsAt: null, wrote: () => {} })
  standIn.reset()
  await serve({ oven: OVEN, shelf: SHELF })
  logged.length = 0
})

afterAll(async () => {
  await server.close()
  await standIn.close()
  vi.unstubAllEnvs()
  fs.rmSync(root, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** GitHub answers with the zip of a repository whose folder "sets" holds these packs, at one commit whatever they hold. */
async function serve(sets: Record<string, Held>): Promise<void> {
  const zip = Buffer.from(await (await repositoryZip({ sets })).arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(zip)
  })
}

/** What a request of the app's own page is answered; `label` is who it says that it is. */
function ask(method: string, at: string, body: unknown, label?: string): Promise<{ status: number; body: Said }> {
  const { hostname, port, host, origin } = new URL(server.url)
  const headers = { Host: host, Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json', ...(label !== undefined && { 'X-Superglass-Client': label }) }
  return new Promise((resolve, reject) => {
    const sent = request({ hostname, port, path: at, method, headers, agent: false }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        text += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(text) as Said }))
    })
    sent.on('error', reject)
    sent.end(JSON.stringify(body))
  })
}
const post = (body: Said, label?: string): Promise<{ status: number; body: Said }> => ask('POST', '/api/pack-install', body, label)

/** The first answer: its word, and its packs. */
async function look(): Promise<{ word: string; packs: Said[] }> {
  const { status, body } = await post({ address: 'octo/bakery/sets@main' })
  expect(status).toBe(200)
  return body as { word: string; packs: Said[] }
}
const adding = (id: string, extensions: unknown = true): Said => ({ id, does: 'install', extensions })
const plain = (id: string): Said => ({ id, does: 'install' })
const listed = (list: unknown): [string, string, string][] => (list as Listed).map(({ pack, id, says }) => [pack, id, says])
const kept = (): string[] => fs.readdirSync(path.join(workspace, EXTENSIONS_FOLDER)).filter((name) => !name.startsWith('.')).sort()
const packs = (): string[] => fs.readdirSync(path.join(workspace, PACKS_FOLDER)).filter((name) => !name.startsWith('.')).sort()
const fileOf = (id: string): string => fileNameWritten('extension', id)
const keep = (member: Said): void => expect(server.extensions.put(member, 'person', { accept: true })).toMatchObject({ ok: true })
const added = (name: string): string => EXTENSION_WORDS.added(`"${name}"`)

describe('an install that adds the views and rules of a pack', () => {
  it('says in the first answer which of each pack can be added, and says no more how such a file is added by hand', async () => {
    keep(LOAVES)
    keep({ ...TINS, about: 'Kept before.' })
    const { packs: shown } = await look()
    expect(shown.map((pack) => [pack.id, pack.extensionsToAdd])).toEqual([['oven', ['x-proved']], ['shelf', undefined]])
    expect(shown.map((pack) => (pack.left as string[]).some((line) => [1, 2].map(LEFT_SAYS.extensionsNotAdded).includes(line)))).toEqual([false, true])
    expect(JSON.stringify(shown)).not.toMatch(/sha256/)
  })

  it('adds those of the packs that ask for it, on the shelf of the server, switched on and as a person added them; those of another pack are not', async () => {
    const { word } = await look()
    const { status, body } = await post({ word, write: [adding('oven'), plain('shelf')] })
    expect([status, body.installed, listed(body.added), body.notAdded]).toEqual([200, ['oven', 'shelf'], [['oven', 'x-loaves', added('Loaves baked')], ['oven', 'x-proved', added('Proved first')]], []])
    expect((body.added as Listed)[1]).toEqual({ pack: 'oven', id: 'x-proved', kind: 'rule', name: 'Proved first', says: added('Proved first') })
    expect(kept()).toEqual([fileOf('x-loaves'), fileOf('x-proved')])
    expect(['x-loaves', 'x-proved'].map((id) => server.extensions.read(id))).toMatchObject([LOAVES, PROVED].map(({ kind, name, about }) => ({ accepted: true, on: true, by: 'person', kind, name, about })))
    expect(logged.at(-1)).toBe('Pack install: codeload.github.com: wrote 2 of 2 packs, added 2 of 2 views and rules.')
  })

  it('adds none where no pack asks for it, and the answer and the log then say nothing of views and rules', async () => {
    const { word } = await look()
    const { status, body } = await post({ word, write: [plain('oven'), plain('shelf')] })
    expect([status, body.installed, Object.keys(body).filter((key) => /added/i.test(key)), kept()]).toEqual([200, ['oven', 'shelf'], [], []])
    expect(logged.at(-1)).toBe('Pack install: codeload.github.com: wrote 2 of 2 packs.')
  })

  it('tells every open tab of each one that it adds', async () => {
    const { word } = await look()
    const tab = await follow(server.url, null)
    await post({ word, write: [adding('oven')] })
    const news: StreamEvent[] = []
    while (news.length < 2) {
      const next = await tab.next()
      if (next.event === 'extensions') news.push(next)
    }
    tab.close()
    expect(news.map(({ data }) => [data.id, data.what])).toEqual([['x-loaves', 'accepted'], ['x-proved', 'accepted']])
  })

  it.each([false, null, 1, 'true', ['x-loaves'], {}])('refuses %j in the place of true as a bad request, and asks GitHub nothing', async (extensions) => {
    const { word } = await look()
    const asked = standIn.got.length
    expect(await post({ word, write: [adding('oven', extensions)] })).toMatchObject({ status: 400, body: { code: 'bad-request' } })
    expect([standIn.got.length, packs(), kept()]).toEqual([asked, [], []])
  })

  it('refuses it of a pack that showed none to add, before GitHub is asked', async () => {
    keep(TINS)
    const { word } = await look()
    const asked = standIn.got.length
    expect(await post({ word, write: [adding('shelf')] })).toMatchObject({ status: 409, body: { code: 'not-as-shown' } })
    expect([standIn.got.length, packs()]).toEqual([asked, []])
  })

  describe('holds each to what was shown, and the pack stands', () => {
    it.each<[string, Held, [string, string][]]>([
      ['says another thing', bringing('Oven', { ...LOAVES, about: 'Another sentence.' }, PROVED), [['x-loaves', ADD_SAYS.readAgain]]],
      ['is another one under another id', bringing('Oven', { ...LOAVES, id: 'x-crumbs', name: 'Crumbs' }, PROVED), [['x-crumbs', ADD_SAYS.notShown], ['x-loaves', ADD_SAYS.readAgain]]],
    ])('one whose file %s by the install is left', async (_what, now, left) => {
      const { word } = await look()
      await serve({ oven: now, shelf: SHELF })
      const { status, body } = await post({ word, write: [adding('oven')] })
      expect([status, body.installed, listed(body.added)]).toEqual([200, ['oven'], [['oven', 'x-proved', added('Proved first')]]])
      expect(listed(body.notAdded)).toEqual(left.map(([id, says]) => ['oven', id, says]))
      expect(kept()).toEqual([fileOf('x-proved')])
    })

    it.each<[string, () => void, string]>([
      ['another one was added under its id', () => keep({ ...LOAVES, about: 'Kept meanwhile.' }), PLAN_SAYS.added],
      ['the same one was added', () => keep(LOAVES), ADD_SAYS.same],
      ['one of its id was added and taken out', () => { keep(LOAVES); server.extensions.remove('x-loaves', 'person') }, PLAN_SAYS.takenOut],
      ['a file that is not read lies under its id', () => fs.writeFileSync(path.join(workspace, EXTENSIONS_FOLDER, fileOf('x-loaves')), 'no json'), PLAN_SAYS.unread],
    ])('one is left where, since the list was shown, %s', async (_what, meanwhile, says) => {
      const { word } = await look()
      const lies = (): string[] => [fileOf('x-loaves'), path.join('.history', 'x-loaves')].map((name) => path.join(workspace, EXTENSIONS_FOLDER, name)).filter((name) => fs.existsSync(name)).map((name) => (fs.statSync(name).isFile() ? fs.readFileSync(name, 'utf8') : fs.readdirSync(name).join(' ')))
      let then: string[] = []
      writer.wrote = () => {
        meanwhile()
        then = lies()
      }
      const { status, body } = await post({ word, write: [adding('oven')] })
      expect([status, packs(), listed(body.notAdded), listed(body.added).map(([, id]) => id)]).toEqual([200, ['oven'], [['oven', 'x-loaves', says]], ['x-proved']])
      expect([then.length, lies()]).toEqual([1, then])
    })

    it.each<[string, () => void, string]>([
      ['the one that was in its way was taken out', () => server.extensions.remove('x-loaves', 'person'), PLAN_SAYS.takenOut],
      ['the one that was in its way became the same one', () => keep(LOAVES), ADD_SAYS.same],
      ['nothing changed', () => undefined, PLAN_SAYS.added],
    ])('one that was shown as left is said by what the workspace holds after the install: %s', async (_what, meanwhile, says) => {
      keep({ ...LOAVES, about: 'Kept before.' })
      const { word } = await look()
      meanwhile()
      const { body } = await post({ word, write: [adding('oven')] })
      expect([listed(body.added).map(([, id]) => id), listed(body.notAdded)]).toEqual([['x-proved'], [['oven', 'x-loaves', says]]])
    })

    it('one that an earlier pack of the list brings was shown as left: it is not added where its own pack alone is taken', async () => {
      await serve({ oven: OVEN, shelf: bringing('Shelf', TINS, { ...LOAVES, name: 'Loaves shelved' }) })
      const { word } = await look()
      const { body } = await post({ word, write: [adding('shelf')] })
      expect([listed(body.added).map(([, id]) => id), listed(body.notAdded)]).toEqual([['x-tins'], [['shelf', 'x-loaves', ADD_SAYS.freeNow]]])
    })

    it('one was shown as the same and stands still: it is in neither list', async () => {
      keep(LOAVES)
      const { word } = await look()
      const { body } = await post({ word, write: [adding('oven')] })
      expect([listed(body.added).map(([, id]) => id), body.notAdded]).toEqual([['x-proved'], []])
    })
  })

  it('never keeps more than the most of a workspace: with one place left the first is added and the second was shown as left', async () => {
    for (let at = 1; at < EXTENSION_LIMITS.extensions; at += 1) keep(firings(`x-shelved-${at}`, `Shelved ${at}`))
    const { word } = await look()
    const { body } = await post({ word, write: [adding('oven')] })
    expect([listed(body.added).map(([, id]) => id), listed(body.notAdded), kept().length]).toEqual([['x-loaves'], [['oven', 'x-proved', PLAN_SAYS.full]], EXTENSION_LIMITS.extensions])
  })

  it('where the install stops at a pack adds those of the packs that stand, and says of the others that their pack was not installed', async () => {
    const { word } = await look()
    writer.stopsAt = 'shelf'
    const { status, body } = await post({ word, write: [adding('oven'), adding('shelf')] })
    expect([status, body.code, body.installed, listed(body.added).map(([, id]) => id), listed(body.notAdded)]).toEqual([409, 'not-written', ['oven'], ['x-loaves', 'x-proved'], [['shelf', 'x-tins', WITHOUT_ITS_PACK]]])
    expect(logged.at(-1)).toBe('Pack install: codeload.github.com: wrote 1 of 2 packs, added 2 of 3 views and rules.')
  })

  it('says of one that the list showed as left that its pack was not installed, where it was not', async () => {
    keep({ ...TINS, about: 'Kept before.' })
    await serve({ oven: OVEN, shelf: bringing('Shelf', TINS, firings('x-racks', 'Racks')) })
    const { word } = await look()
    writer.stopsAt = 'shelf'
    const { body } = await post({ word, write: [adding('oven'), adding('shelf')] })
    expect(listed(body.notAdded)).toEqual(['x-racks', 'x-tins'].map((id) => ['shelf', id, WITHOUT_ITS_PACK]))
  })
})

describe('a workspace whose folder of extensions is a link', () => {
  it('is said beside each that would be added, none can be added, and nothing is written through the link', async () => {
    const real = path.join(root, `real-${path.basename(workspace)}`)
    fs.rmSync(path.join(workspace, EXTENSIONS_FOLDER), { recursive: true, force: true })
    fs.mkdirSync(real)
    fs.symlinkSync(real, path.join(workspace, EXTENSIONS_FOLDER))
    expect(server.extensions.put(LOAVES, 'person', { accept: true })).toMatchObject({ ok: false, error: PLAN_SAYS.linked })
    const { packs: planned } = await look()
    const members = planned.flatMap((pack) => pack.extensions as { says: string }[])
    expect([members.length, members.filter(({ says }) => !says.endsWith(` ${PLAN_SAYS.linked}`))]).toEqual([3, []])
    expect(planned.map((pack) => pack.extensionsToAdd)).toEqual(planned.map(() => undefined))
    expect(planned.flatMap((pack) => pack.left as string[]).filter((line) => line.includes('File, Extensions'))).toEqual([])
    expect(fs.readdirSync(real)).toEqual([])
  })
})

describe('a pack that is installed already', () => {
  const standing = (id: string): Said => ({ id, does: 'same', extensions: true })
  const shownOf = (shown: readonly Said[]) => shown.map((pack) => [pack.id, pack.does, pack.extensionsToAdd, (pack.extensions as Said[] | undefined)?.map(({ id }) => id)])
  const written = async (...ids: string[]): Promise<void> => {
    const { word } = await look()
    expect((await post({ word, write: ids.map(plain) })).status).toBe(200)
  }
  const treeOf = (folder: string): string[] => (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => `${name} ${fs.statSync(path.join(folder, name)).mtimeMs}`)

  it('names its views and rules where one of them can be added, and nothing where none can', async () => {
    await written('oven')
    expect(shownOf((await look()).packs)).toEqual([['oven', 'same', ['x-loaves', 'x-proved'], ['x-loaves', 'x-proved']], ['shelf', 'install', ['x-tins'], ['x-tins']]])
    keep(LOAVES)
    expect(shownOf((await look()).packs)[0]).toEqual(['oven', 'same', ['x-proved'], ['x-loaves', 'x-proved']])
    keep({ ...PROVED, about: 'Kept before.' })
    expect(shownOf((await look()).packs)[0]).toEqual(['oven', 'same', undefined, undefined])
  })

  it('has them added alone: no file of the pack is written again', async () => {
    await written('oven')
    const before = treeOf(path.join(workspace, PACKS_FOLDER))
    const { word } = await look()
    const { status, body } = await post({ word, write: [standing('oven')] })
    expect([status, body.installed, listed(body.added).map(([pack, id]) => [pack, id]), body.notAdded]).toEqual([200, [], [['oven', 'x-loaves'], ['oven', 'x-proved']], []])
    expect(treeOf(path.join(workspace, PACKS_FOLDER))).toEqual(before)
    expect(logged.at(-1)).toBe('Pack install: codeload.github.com: added 2 of 2 views and rules.')
  })

  it('goes with the install of another pack, and has its own added where that install stops', async () => {
    await written('oven')
    const { word } = await look()
    writer.stopsAt = 'shelf'
    const { status, body } = await post({ word, write: [standing('oven'), adding('shelf')] })
    expect([status, body.code, listed(body.added).map(([, id]) => id), listed(body.notAdded)]).toEqual([409, 'not-written', ['x-loaves', 'x-proved'], [['shelf', 'x-tins', WITHOUT_ITS_PACK]]])
  })

  it('gives way to a pack that an install would write where both bring one of an id', async () => {
    await written('oven')
    await serve({ oven: OVEN, shelf: bringing('Shelf', TINS, { ...LOAVES, name: 'Loaves shelved' }) })
    expect(shownOf((await look()).packs).map(([id, , toAdd]) => [id, toAdd])).toEqual([['oven', ['x-proved']], ['shelf', ['x-loaves', 'x-tins']]])
  })

  it('is named by a request for its views and rules alone, and only while it stands as it was shown', async () => {
    await written('oven')
    const { word } = await look()
    expect(await post({ word, write: [{ id: 'oven', does: 'same' }] })).toMatchObject({ status: 400, body: { code: 'bad-request' } })
    expect(await post({ word, write: [adding('oven')] })).toMatchObject({ status: 409, body: { code: 'not-as-shown' } })
    fs.renameSync(path.join(workspace, PACKS_FOLDER, 'oven'), path.join(root, `oven-away-${Date.now()}`))
    expect(await post({ word, write: [standing('oven')] })).toMatchObject({ status: 409, body: { code: 'not-as-shown' } })
    expect([packs(), kept()]).toEqual([[], []])
  })
})

describe('who may have views and rules added', () => {
  const LABELS = ['mcp', 'cli', 'api', 'browser-one', 'agent-of-mine', undefined]

  it.each(LABELS)('the label %s: refused where the shelf refuses it an accept, in its sentence and before GitHub is asked; else added', async (label) => {
    const accept = await ask('PUT', '/api/extensions/x-crusts?accept=1', { ...LOAVES, id: 'x-crusts', name: 'Crusts' }, label)
    const { word } = await look()
    const asked = standIn.got.length
    const { status, body } = await post({ word, write: [adding('oven')] }, label)
    if (accept.status === 200) expect([status, listed(body.added).length]).toEqual([200, 2])
    else expect([status, body, standIn.got.length, packs(), kept()]).toEqual([accept.status, { code: 'pack-install-needs-the-person', error: accept.body.error }, asked, [], []])
    expect(accept.status).toBe(label === 'mcp' ? 403 : 200)
  })

  it('a refusal uses up no word, and a request with that label that asks for no view and no rule is answered as before', async () => {
    const { word } = await look()
    expect((await post({ word, write: [adding('oven')] }, 'mcp')).status).toBe(403)
    expect(await post({ word, write: [plain('oven')] }, 'mcp')).toMatchObject({ status: 200, body: { installed: ['oven'] } })
    expect(kept()).toEqual([])
  })
})
