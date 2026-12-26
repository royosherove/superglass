import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ParseOptions } from '../src/extend/format'
import blueprint from '../src/extend/icons/examples/blueprint.superglass-ext.json'
import { known } from '../src/extend/known'
import gate from '../src/extend/rule/examples/gate-before-production.superglass-ext.json'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { fileNamesRead } from '../src/model/fileEnds'
import { startServer } from './app'
import type { RunningServer } from './app'

/**
 * A file of a view, a rule or an icon set that a person copied into the folder `extensions/` of a workspace by
 * hand, asked through the routes of a server on a free port: what its row says, that the copy adds nothing, and
 * that every other file of the folder says what it said.
 */

/** Every text that the door was asked to read, in the order of the asking. */
const asked = vi.hoisted(() => ({ texts: [] as unknown[] }))

vi.mock('../src/extend/format', async (original) => {
  const door = await original<typeof import('../src/extend/format')>()
  return {
    ...door,
    parseExtension: (input: unknown, options?: ParseOptions) => {
      asked.texts.push(input)
      return door.parseExtension(input, options)
    },
  }
})

const COPIED = 'This file was copied here and is not added. A person can move it out of this folder and add it with "Add from a file".'

let root: string
let folder: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'copied-extension-file-'))
  const dir = path.join(root, 'drawings')
  folder = path.join(dir, 'extensions')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>A page for the rows</title>')
  running = await startServer({ dir, port: 0, appDir })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(folder, { recursive: true, force: true })
  await mkdir(folder, { recursive: true })
})

interface Answer {
  status: number
  body: any
}

async function call(method: string, pathname: string, body?: unknown, label?: string): Promise<Answer> {
  const response = await fetch(running.url + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(label === undefined ? {} : { 'X-Superglass-Client': label }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

/** The examples as `superglass extension try` takes them, each under an id of these rows: no stamp of a shelf in any. */
const VIEW = { ...costs, id: 'x-ledger', name: 'Ledger', about: 'What each desk spends in a run.' }
const RULE = { ...gate, id: 'x-two-keys' }
const ICONS = { ...blueprint, id: 'x-harbour' }

/** The name that a file of an id is written with, and the earlier one that is still read. */
const [written, earlier] = [0, 1].map((which) => (id: string): string => fileNamesRead('extension', id)[which])
const lay = (name: string, said: unknown): Promise<void> => writeFile(path.join(folder, name), typeof said === 'string' ? said : JSON.stringify(said))
const bytesOf = (name: string): Promise<string> => readFile(path.join(folder, name), 'utf8')
const names = async (): Promise<string[]> => (await readdir(folder)).sort()
const listed = async (): Promise<any[]> => (await call('GET', '/api/extensions')).body.extensions
/** The row of a file that is not read, as the list writes it. */
const notRead = (id: string, fault: string): object => ({ id, kind: null, name: id, about: '', by: null, made: '', changed: '', accepted: false, on: false, fault, canPutBack: false, canPutNewer: false })
const refusedOver = (id: string, fault: string): Answer => ({ status: 409, body: { error: `"${id}" is kept here as a file that this app does not read: ${fault} Mend that file or remove it, then send this again.` } })
/** One that the shelf keeps: added by a person, with its five stamps. */
const added = async (said: { id: string }): Promise<Record<string, unknown>> => (await call('PUT', `/api/extensions/${said.id}?accept=1`, said, 'cli')).body.extension

describe('a file that was never added and lies in the folder of extensions', () => {
  it.each([
    ['a view', VIEW, written],
    ['a rule', RULE, written],
    ['an icon set', ICONS, written],
    ['a view under the earlier ending of the name', VIEW, earlier],
    ['a rule under the earlier ending of the name', RULE, earlier],
  ])('is listed as not added, with what to do: %s', async (_what, said, nameOf) => {
    await lay(nameOf(said.id), said)
    expect(await listed()).toEqual([notRead(said.id, COPIED)])
  })

  it.each([
    ['capitals', 'X-Ledger'],
    ['a blank', 'ledger copy'],
    ['another id than the file says', 'x-day-book'],
  ])('is listed under the name that it lies under where that name is not its id: %s', async (_what, stem) => {
    await lay(written(stem), VIEW)
    expect(await listed()).toEqual([notRead(stem, COPIED)])
  })

  it('adds nothing and writes nothing, and asks the door of an unchanged copy once', async () => {
    // A text of this row alone: the door is asked of it nowhere else.
    const text = JSON.stringify({ ...VIEW, about: 'What each desk spent last month.' })
    await lay(written(VIEW.id), text)
    await lay(written(RULE.id), RULE)
    const readings = (of: string): number => asked.texts.filter((one) => one === of).length
    expect(await listed()).toEqual([notRead(VIEW.id, COPIED), notRead(RULE.id, COPIED)])
    const first = readings(text)
    expect(first).toBe(2)
    expect(await listed()).toHaveLength(2)
    expect(readings(text)).toBe(first)
    expect(await bytesOf(written(VIEW.id))).toBe(text)
    expect(await names()).toEqual([written(VIEW.id), written(RULE.id)].sort())
    expect(known().filter((entry) => entry.extension !== null)).toEqual([])
    // A copy that changed is read anew, as a kept file and as a sent one, and no more.
    const changed = `${text}\n`
    await lay(written(VIEW.id), changed)
    expect(await listed()).toHaveLength(2)
    expect(await listed()).toHaveLength(2)
    expect(readings(changed)).toBe(2)
  })

  it('is not written over by a person or by an agent, and is added by a person once it is moved out', async () => {
    const text = JSON.stringify(VIEW, null, 2)
    await lay(written(VIEW.id), text)
    expect(await call('PUT', `/api/extensions/${VIEW.id}?accept=1`, VIEW, 'cli')).toEqual(refusedOver(VIEW.id, COPIED))
    expect(await call('PUT', `/api/extensions/${VIEW.id}`, VIEW, 'mcp')).toEqual(refusedOver(VIEW.id, COPIED))
    expect(await bytesOf(written(VIEW.id))).toBe(text)
    expect(await names()).toEqual([written(VIEW.id)])
    await rename(path.join(folder, written(VIEW.id)), path.join(root, 'moved-out.json'))
    const taken = await call('PUT', `/api/extensions/${VIEW.id}?accept=1`, VIEW, 'cli')
    expect(taken.status).toBe(200)
    expect(await listed()).toEqual([expect.objectContaining({ id: VIEW.id, kind: 'view', name: 'Ledger', by: 'person', accepted: true, on: true })])
  })

  it('says the same plain sentence of a copy whose name, sentence and content hold marks that are not seen', async () => {
    const unseen = String.fromCodePoint(0x200d, 0x2060, 0xad)
    await lay(written(VIEW.id), { ...VIEW, name: `Led${unseen}ger`, about: `What each desk${unseen} spends.`, content: { ...VIEW.content, hint: `Click a row${unseen}.` } })
    const [row] = await listed()
    expect(row).toEqual(notRead(VIEW.id, COPIED))
    expect([...JSON.stringify(row)].filter((letter) => letter.charCodeAt(0) > 126)).toEqual([])
  })
})

describe('a file of the folder that is not read for another reason', () => {
  it.each<[string, () => unknown, string]>([
    ['a text that is no JSON', () => '{ "format": ', 'This is not an extension: the text is not JSON.'],
    ['a kind that the app does not read', () => ({ ...VIEW, kind: 'x-chart' }), '"kind" must be a kind this app reads (view, icons, rule); it is "x-chart".'],
    ['a name of 25 letters', () => ({ ...VIEW, name: 'L'.repeat(25) }), '"name" must be its name, a text of 1 to 24 characters; it has 25.'],
    ['a file with one stamp', () => ({ ...VIEW, by: 'person' }), '"made" must be a time like "2026-11-24T07:10:00Z"; it is not there.'],
  ])('keeps its fault: %s', async (_what, said, fault) => {
    await lay(written(VIEW.id), said())
    expect(await listed()).toEqual([notRead(VIEW.id, fault)])
  })

  it('keeps its fault: a kept file whose stamp of who added it names the app', async () => {
    const kept = await added(VIEW)
    await lay(written(VIEW.id), { ...kept, by: 'arch3d' })
    expect(await listed()).toEqual([notRead(VIEW.id, '"by" must be "agent" or "person"; it is "arch3d".')])
  })

  it('keeps its fault: an id that has a file under both endings', async () => {
    await lay(written(VIEW.id), VIEW)
    await lay(earlier(VIEW.id), VIEW)
    expect(await listed()).toEqual([
      notRead(VIEW.id, `It has 2 files in the workspace's folder "extensions", ${written(VIEW.id)} and ${earlier(VIEW.id)}: the app reads none of them until only one is left (move the others out or rename them).`),
    ])
  })

  it('keeps its fault: a file one byte longer than the door reads at all, while a copy of the longest that it reads is listed as not added', async () => {
    await lay(written(VIEW.id), JSON.stringify(VIEW).padEnd(2_400_001))
    expect(await listed()).toEqual([notRead(VIEW.id, 'This is 2,400,001 bytes long, more than this app reads. The most an extension may be, in characters: view 20,000, icon set 600,000, rule 20,000.')])
    await lay(written(VIEW.id), JSON.stringify(VIEW).padEnd(2_400_000))
    expect(await listed()).toEqual([notRead(VIEW.id, COPIED)])
  })
})

describe('a file that the shelf wrote', () => {
  it('is read with its five stamps, under either ending and as a copy under the name of its id', async () => {
    const kept = await added(VIEW)
    const row = expect.objectContaining({ id: VIEW.id, kind: 'view', name: 'Ledger', by: 'person', accepted: true, on: true })
    expect(await listed()).toEqual([row])
    await rename(path.join(folder, written(VIEW.id)), path.join(folder, earlier(VIEW.id)))
    expect(await listed()).toEqual([row])
    await lay(written('x-day-book'), { ...kept, id: 'x-day-book', name: 'Day book' })
    // Two of one moment stand in the order of their ids.
    expect(await listed()).toEqual([expect.objectContaining({ id: 'x-day-book', kind: 'view', name: 'Day book', accepted: true, on: true }), row])
  })

  it('is put back from the folder of earlier states as before', async () => {
    await added(VIEW)
    await call('PUT', `/api/extensions/${VIEW.id}`, { ...VIEW, about: 'Changed since.' }, 'cli')
    expect((await call('POST', `/api/extensions/${VIEW.id}/undo`)).status).toBe(200)
    expect(await listed()).toEqual([expect.objectContaining({ id: VIEW.id, about: VIEW.about })])
  })
})
