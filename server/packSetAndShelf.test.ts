import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import grammarSet from '../src/extend/icons/examples/blueprint-grammar.superglass-ext.json'
import type { PackIconSet, PackListing, PackRow } from '../src/extend/packs/manifest'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { startServer } from './app'
import type { RunningServer } from './app'
import { ExtensionShelf } from './extensions'
import { bytesOf, readPack, readStanding } from './packs'

/**
 * Two icon sets never share an id: the set of a pack that stands in a workspace goes by `x-` and its folder's
 * name, which an icon set on the shelf of extensions can have too. Judged at two places of the server, each
 * against a throwaway workspace: the reader of a pack leaves its set where the shelf holds that id as an icon
 * set, and the shelf keeps no icon set under the id of a pack's set that stands.
 */

const GRAMMAR = JSON.stringify({ paper: '#ffffff', ink: '#1b2a4a' })
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#2f6fde"/></svg>'
const LEFT_FOR_THE_SHELF = (id: string): string =>
  `The icon set of this pack was left: File, Extensions keeps an icon set under the id "${id}" (added, offered or taken out), and two icon sets cannot share an id. Give this pack's folder another name to use its icon set.`
const REFUSED = (id: string, pack: string): { error: string; problems: string[] } => ({
  error: 'This extension was not taken: it has 1 fault.',
  problems: [`The pack "${pack}" of this workspace brings an icon set, and it goes by the id "${id}". Choose another id for this icon set.`],
})

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pack-set-and-shelf-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  running = await startServer({ dir, port: 0, appDir })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(path.join(dir, 'packs'), { recursive: true, force: true })
  await rm(path.join(dir, 'extensions'), { recursive: true, force: true })
})

/** Lays a pack that brings pictures and an icon set into the workspace; `set` is its grammar, or a text that no set takes. */
async function pack(id: string, set = GRAMMAR): Promise<string> {
  const folder = path.join(dir, 'packs', id)
  const files = {
    'superglass-pack.json': JSON.stringify({ format: 'superglass-pack', version: 1, name: `Pack ${id}`, brings: { icons: { contract: 1 }, iconSet: { contract: 1 } } }),
    'icons/crate.svg': PICTURE,
    'iconSet/grammar.json': set,
  }
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true })
    await writeFile(path.join(folder, file), text)
  }
  return folder
}

const iconSet = (id: string): Record<string, unknown> => ({ ...grammarSet, id, name: `Set ${id}` })

async function call(method: string, pathname: string, body?: unknown, label?: string): Promise<{ status: number; body: any }> {
  const response = await fetch(running.url + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(label === undefined ? {} : { 'X-Superglass-Client': label }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

/** The row of a pack in the list, and what the route of its icon set hands. */
async function asked(id: string): Promise<{ row: PackRow; handed: PackIconSet['iconSet'] }> {
  const listing = (await call('GET', '/api/packs')).body as PackListing
  const row = listing.packs.find((one) => one.id === id)
  if (!row) throw new Error(`The list has no pack "${id}"`)
  return { row, handed: ((await call('GET', `/api/packs/${id}/iconSet`)).body as PackIconSet).iconSet }
}

const onShelf = async (): Promise<string[]> => (await readdir(path.join(dir, 'extensions')).catch(() => [])).filter((name) => !name.startsWith('.'))

describe('the icon set of a pack whose id the shelf of extensions holds as an icon set', () => {
  it('is left in each state of the shelf (offered, added, switched off, taken out) with one sentence that says what to do, and the rest of the pack is taken', async () => {
    expect((await call('PUT', '/api/extensions/x-mine', iconSet('x-mine'), 'mcp')).status).toBe(200)
    await pack('mine')
    const steps: Array<[string, () => Promise<{ status: number }>]> = [
      ['offered', async () => ({ status: 200 })],
      ['added', () => call('POST', '/api/extensions/x-mine/state', { accepted: true })],
      ['switched off', () => call('POST', '/api/extensions/x-mine/state', { on: false })],
      ['taken out', () => call('DELETE', '/api/extensions/x-mine')],
    ]
    for (const [state, step] of steps) {
      expect((await step()).status, state).toBe(200)
      const { row, handed } = await asked('mine')
      expect(row, state).not.toHaveProperty('iconSet')
      expect(row.left, state).toEqual([LEFT_FOR_THE_SHELF('x-mine')])
      expect(row, state).toMatchObject({ icons: ['crate'], faults: [] })
      expect(handed, state).toBeNull()
    }
    expect(await onShelf()).toEqual([])
  })

  it('is taken again once the shelf keeps no state of that id, and the mark of the pack moves with it', async () => {
    await call('PUT', '/api/extensions/x-mine', iconSet('x-mine'))
    await pack('mine')
    const left = (await asked('mine')).row
    await call('DELETE', '/api/extensions/x-mine')
    await rm(path.join(dir, 'extensions', '.history', 'x-mine'), { recursive: true })
    const { row, handed } = await asked('mine')
    expect(row.iconSet).toMatch(/from its grammar\.$/)
    expect(row.left).toEqual([])
    expect(handed).not.toBeNull()
    expect(row.mark).not.toBe(left.mark)
  })

  it('is taken beside a view of that id and beside an icon set of another id: only an icon set of its own id leaves it', async () => {
    expect((await call('PUT', '/api/extensions/x-mine', { ...costs, id: 'x-mine' })).status).toBe(200)
    expect((await call('PUT', '/api/extensions/x-other', iconSet('x-other'))).status).toBe(200)
    await pack('mine')
    const { row } = await asked('mine')
    expect(row.iconSet).toMatch(/from its grammar\.$/)
    expect(row.left).toEqual([])
  })

  it('is left for a file of that id that says it is an icon set and does not pass the door: the file holds the place', async () => {
    await mkdir(path.join(dir, 'extensions'), { recursive: true })
    await writeFile(path.join(dir, 'extensions', 'x-mine.superglass-ext.json'), JSON.stringify({ id: 'x-mine', kind: 'icons' }))
    await pack('mine')
    expect((await asked('mine')).row.left).toEqual([LEFT_FOR_THE_SHELF('x-mine')])
  })

  it('opens no file of a set that is left for the shelf', async () => {
    await call('PUT', '/api/extensions/x-mine', iconSet('x-mine'))
    const folder = await pack('mine')
    const opened: string[] = []
    const read = readStanding(
      path.join(dir, 'packs'),
      { id: 'mine', fault: null, past: false },
      (file, most) => {
        opened.push(path.relative(folder, file))
        return bytesOf(file, most)
      },
      dir,
    )
    expect(read.row.left).toEqual([LEFT_FOR_THE_SHELF('x-mine')])
    expect(opened).toEqual(['superglass-pack.json'])
  })

  it('is read as before where a folder is read by itself: no shelf is asked for a pack that stands in no workspace', async () => {
    await call('PUT', '/api/extensions/x-mine', iconSet('x-mine'))
    const folder = await pack('mine')
    expect(readPack(folder, 'mine').row).toMatchObject({ iconSet: expect.stringMatching(/from its grammar\.$/), left: [] })
    expect(readStanding(path.join(dir, 'packs'), { id: 'mine', fault: null, past: false }).row.left).toEqual([])
  })
})

describe('a put of an icon set under the id of the set of a pack that stands', () => {
  it('is refused with one sentence for a person and for an agent, whole, merged and added at once, and nothing is written', async () => {
    await pack('mine')
    for (const [query, label] of [['', undefined], ['', 'mcp'], ['?merge=1', 'mcp'], ['?accept=1', undefined]] as const) {
      const answer = await call('PUT', `/api/extensions/x-mine${query}`, iconSet('x-mine'), label)
      expect(answer, `${query} ${label}`).toEqual({ status: 422, body: REFUSED('x-mine', 'mine') })
    }
    expect(await onShelf()).toEqual([])
    expect((await asked('mine')).row.iconSet).toMatch(/from its grammar\.$/)
  })

  it('is refused in the same sentence by a shelf that is opened on the folder with no server, as the command line opens it', async () => {
    await pack('mine')
    const shelf = new ExtensionShelf(dir)
    expect(shelf.put(iconSet('x-mine'), 'person', { accept: true })).toEqual({ ok: false, status: 422, ...REFUSED('x-mine', 'mine') })
    expect(shelf.put(iconSet('x-mine2'), 'person', { accept: true })).toMatchObject({ ok: true, what: 'accepted' })
    expect(await onShelf()).toEqual(['x-mine2.superglass-ext.json'])
  })

  it('is taken as before where no set stands under the id: another id, a view of that id, a pack whose set was left, and no pack', async () => {
    await pack('mine')
    await pack('faulty', '{ not a grammar')
    expect((await asked('faulty')).row).not.toHaveProperty('iconSet')
    expect(await call('PUT', '/api/extensions/x-mine2', iconSet('x-mine2'), 'mcp')).toMatchObject({ status: 200, body: { what: 'offered' } })
    expect(await call('PUT', '/api/extensions/x-mine', { ...costs, id: 'x-mine' }, 'mcp')).toMatchObject({ status: 200, body: { what: 'offered' } })
    expect(await call('PUT', '/api/extensions/x-faulty', iconSet('x-faulty'), 'mcp')).toMatchObject({ status: 200, body: { what: 'offered' } })
    expect(await call('PUT', '/api/extensions/x-none', iconSet('x-none'), 'mcp')).toMatchObject({ status: 200, body: { what: 'offered' } })
    expect((await onShelf()).sort()).toEqual(['x-faulty', 'x-mine', 'x-mine2', 'x-none'].map((id) => `${id}.superglass-ext.json`))
  })

  it('goes on for an icon set that was on the shelf before the pack came: a change, a switch, a taking out, a put back and a new offer', async () => {
    expect((await call('PUT', '/api/extensions/x-mine?accept=1', iconSet('x-mine'))).status).toBe(200)
    await pack('mine')
    expect(await call('PUT', '/api/extensions/x-mine', { ...iconSet('x-mine'), about: 'Changed.' }, 'mcp')).toMatchObject({ status: 200, body: { what: 'changed' } })
    expect((await call('POST', '/api/extensions/x-mine/state', { on: false }, 'mcp')).status).toBe(200)
    expect((await call('DELETE', '/api/extensions/x-mine', undefined, 'mcp')).status).toBe(200)
    expect(await call('POST', '/api/extensions/x-mine/undo')).toMatchObject({ status: 200, body: { what: 'back' } })
    expect((await call('DELETE', '/api/extensions/x-mine')).status).toBe(200)
    expect(await call('PUT', '/api/extensions/x-mine', iconSet('x-mine'), 'mcp')).toMatchObject({ status: 200, body: { what: 'offered' } })
    expect((await asked('mine')).row.left).toEqual([LEFT_FOR_THE_SHELF('x-mine')])
  })
})

describe('a put and a pack that come at the same moment', () => {
  it('end in one of two states and never with two sets under one id: the put was refused and the set stands, or the put was kept and the set is left', async () => {
    for (let turn = 0; turn < 12; turn += 1) {
      const id = `race${turn}`
      // The folder lands while the put is on its way: before it, during it or after it, by the turn.
      const [answer] = await Promise.all([call('PUT', `/api/extensions/x-${id}`, iconSet(`x-${id}`), 'mcp'), (turn % 3 === 0 ? Promise.resolve() : new Promise((done) => setImmediate(done))).then(() => pack(id))])
      const { row, handed } = await asked(id)
      const kept = (await onShelf()).includes(`x-${id}.superglass-ext.json`)
      expect([200, 422], id).toContain(answer.status)
      expect(kept, id).toBe(answer.status === 200)
      expect(handed !== null, id).toBe(!kept)
      expect(row.left, id).toEqual(kept ? [LEFT_FOR_THE_SHELF(`x-${id}`)] : [])
    }
  })
})

describe('an icon set of the shelf that was taken out beside a pack of its name', () => {
  /** What a put back answers: `back` where the person puts back what was added, `offered` for an agent or for what was never added. */
  const putBack = (what: 'back' | 'offered'): object => ({ status: 200, body: { what, extension: { id: 'x-mine', kind: 'icons' } } })
  const stillLeft = async (): Promise<void> => {
    const { row, handed } = await asked('mine')
    expect(row.left).toEqual([LEFT_FOR_THE_SHELF('x-mine')])
    expect(handed).toBeNull()
  }

  it('is put back when it was added, by the person and then by an agent, and the set of the pack stays left', async () => {
    expect((await call('PUT', '/api/extensions/x-mine?accept=1', iconSet('x-mine'))).status).toBe(200)
    await pack('mine')
    for (const label of [undefined, 'mcp']) {
      expect((await call('DELETE', '/api/extensions/x-mine', undefined, label)).status).toBe(200)
      await stillLeft()
      expect(await call('POST', '/api/extensions/x-mine/undo', undefined, label), `${label}`).toMatchObject(putBack(label === undefined ? 'back' : 'offered'))
      await stillLeft()
    }
    expect(await onShelf()).toEqual(['x-mine.superglass-ext.json'])
  })

  it('is put back when it was offered and never added', async () => {
    expect(await call('PUT', '/api/extensions/x-mine', iconSet('x-mine'), 'mcp')).toMatchObject({ status: 200, body: { what: 'offered' } })
    await pack('mine')
    expect((await call('DELETE', '/api/extensions/x-mine')).status).toBe(200)
    expect(await call('POST', '/api/extensions/x-mine/undo')).toMatchObject(putBack('offered'))
    await stillLeft()
  })

  it('is put back over a view that an agent offered under its id meanwhile', async () => {
    expect((await call('PUT', '/api/extensions/x-mine?accept=1', iconSet('x-mine'))).status).toBe(200)
    expect((await call('DELETE', '/api/extensions/x-mine')).status).toBe(200)
    await pack('mine')
    expect(await call('PUT', '/api/extensions/x-mine', { ...costs, id: 'x-mine' }, 'mcp')).toMatchObject({ status: 200, body: { what: 'offered' } })
    await stillLeft()
    expect(await call('POST', '/api/extensions/x-mine/undo')).toMatchObject(putBack('back'))
    await stillLeft()
  })

  it('is put back by a shelf that is opened on the folder with no server, as the command line opens it', async () => {
    const shelf = new ExtensionShelf(dir)
    expect(shelf.put(iconSet('x-mine'), 'person', { accept: true })).toMatchObject({ ok: true })
    await pack('mine')
    expect(shelf.remove('x-mine', 'person')).toMatchObject({ ok: true })
    expect(shelf.putBack('x-mine')).toMatchObject({ ok: true, what: 'back', extension: { kind: 'icons' } })
    await stillLeft()
  })
})

describe('a step under the id of the set of a pack that stands', () => {
  it('brings no icon set there: a view of that id is switched, taken out, put back twice and put newer, and a put of an icon set is refused all the while', async () => {
    await pack('mine')
    const steps: Array<[string, string, unknown?]> = [
      ['PUT', '/api/extensions/x-mine?accept=1', { ...costs, id: 'x-mine' }],
      ['POST', '/api/extensions/x-mine/state', { on: false }],
      ['DELETE', '/api/extensions/x-mine'],
      ['POST', '/api/extensions/x-mine/undo'],
      ['POST', '/api/extensions/x-mine/undo'],
      ['POST', '/api/extensions/x-mine/redo'],
    ]
    for (const [index, [method, address, body]] of steps.entries()) {
      expect(await call(method, address, body), `step ${index}`).toMatchObject({ status: 200, body: { extension: { kind: 'view' } } })
      expect(await call('PUT', '/api/extensions/x-mine?accept=1', iconSet('x-mine')), `step ${index}`).toMatchObject(index === 2 ? { status: 422, body: REFUSED('x-mine', 'mine') } : { status: 422 })
      expect((await asked('mine')).row.iconSet, `step ${index}`).toMatch(/from its grammar\.$/)
    }
  })
})

describe('a file of the shelf that was saved with a byte order mark in front', () => {
  /** Writes the file again as an editor that puts the mark in front would save it. */
  async function saveWithTheMark(file: string): Promise<void> {
    await writeFile(file, `${String.fromCharCode(0xfeff)}${await readFile(file, 'utf8')}`)
  }

  it('is the icon set of the person to the shelf and to the pack alike: the set of the pack is left, and the set of the person is switched', async () => {
    expect((await call('PUT', '/api/extensions/x-mine?accept=1', iconSet('x-mine'))).status).toBe(200)
    await saveWithTheMark(path.join(dir, 'extensions', 'x-mine.superglass-ext.json'))
    await pack('mine')
    expect((await call('GET', '/api/extensions')).body.extensions).toMatchObject([{ id: 'x-mine', kind: 'icons', accepted: true, on: true }])
    const { row, handed } = await asked('mine')
    expect(row.left).toEqual([LEFT_FOR_THE_SHELF('x-mine')])
    expect(handed).toBeNull()
    expect(await call('POST', '/api/extensions/x-mine/state', { on: false })).toMatchObject({ status: 200, body: { what: 'off' } })
  })

  it('holds the id as a state that was taken out too: the set of the pack is left, and the state is put back', async () => {
    expect((await call('PUT', '/api/extensions/x-mine?accept=1', iconSet('x-mine'))).status).toBe(200)
    expect((await call('DELETE', '/api/extensions/x-mine')).status).toBe(200)
    const pile = path.join(dir, 'extensions', '.history', 'x-mine')
    const states = await readdir(pile)
    expect(states).toHaveLength(1)
    await saveWithTheMark(path.join(pile, states[0]))
    await pack('mine')
    expect((await asked('mine')).row.left).toEqual([LEFT_FOR_THE_SHELF('x-mine')])
    expect(await call('POST', '/api/extensions/x-mine/undo')).toMatchObject({ status: 200, body: { what: 'back', extension: { kind: 'icons' } } })
    expect((await asked('mine')).row.left).toEqual([LEFT_FOR_THE_SHELF('x-mine')])
  })
})

describe('a try of an icon set under the id of the set of a pack that stands', () => {
  it('answers what the put answers, to a person and to an agent, and keeps nothing', async () => {
    await pack('mine')
    for (const label of [undefined, 'mcp']) {
      const put = await call('PUT', '/api/extensions/x-mine', iconSet('x-mine'), label)
      expect(put, `${label}`).toEqual({ status: 422, body: REFUSED('x-mine', 'mine') })
      expect(await call('PUT', '/api/extensions/x-mine?try=1', iconSet('x-mine'), label), `${label}`).toEqual(put)
    }
    expect(await onShelf()).toEqual([])
  })

  it('passes where the put is taken: another id, a view of that id, and the icon set that the shelf holds under that id', async () => {
    await pack('mine')
    expect(await call('PUT', '/api/extensions/x-mine2?try=1', iconSet('x-mine2'), 'mcp')).toMatchObject({ status: 200, body: { ok: true, id: 'x-mine2' } })
    expect(await call('PUT', '/api/extensions/x-mine?try=1', { ...costs, id: 'x-mine' }, 'mcp')).toMatchObject({ status: 200, body: { ok: true, id: 'x-mine' } })
    await rm(path.join(dir, 'packs'), { recursive: true })
    expect((await call('PUT', '/api/extensions/x-mine?accept=1', iconSet('x-mine'))).status).toBe(200)
    await pack('mine')
    expect(await call('PUT', '/api/extensions/x-mine?try=1', { ...iconSet('x-mine'), about: 'Changed.' }, 'mcp')).toMatchObject({ status: 200, body: { ok: true, id: 'x-mine' } })
  })
})
