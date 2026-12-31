import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runScenario, withKeptRun } from '../src/api'
import { TECH } from '../src/name.mjs'
import { startServer } from './app'
import type { RunningServer } from './app'
import { notReplacedNotKept } from './history'
import type { ChangeEvent } from './workspace'

/**
 * `POST /api/diagrams` with "replace": true: a new drawing is laid in the place of the one that has the id. The
 * file of the one that stood changes in one write or not at all, and undo brings it back.
 */

let root: string
let running: RunningServer
let heard: ChangeEvent[]

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'replace-on-create-'))
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir: path.join(root, 'no-app'), watch: false })
  heard = []
  running.workspace.onChange((event) => heard.push(event))
})

afterEach(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function post(body: unknown, headers: Record<string, string> = {}, where = '/api/diagrams') {
  const response = await fetch(running.url + where, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
  return { status: response.status, etag: response.headers.get('etag'), body: (await response.json()) as Record<string, any> }
}

const BAKERY = [
  { op: 'addShape', concept: 'reviewer', id: 'baker', label: 'Baker' },
  { op: 'addShape', kind: 'box', id: 'oven', label: 'Oven' },
  { op: 'connect', from: 'baker', to: 'oven', label: 'loads' },
]
const BAKERY_AGAIN = [
  { op: 'addShape', kind: 'box', id: 'oven', label: 'Stone oven' },
  { op: 'addShape', kind: 'box', id: 'shelf', label: 'Shelf' },
  { op: 'addShape', kind: 'box', id: 'till', label: 'Till' },
  { op: 'connect', from: 'oven', to: 'shelf' },
  { op: 'connect', from: 'shelf', to: 'till' },
  { op: 'layout' },
]

const fileOf = (id: string): string => path.join(running.workspace.dir, `${id}${TECH.drawing.written}`)
const bytes = (id: string): Promise<string> => readFile(fileOf(id), 'utf8')
/** How many earlier states of a diagram are kept. */
const states = (id: string): Promise<number> => readdir(path.join(running.workspace.dir, '.history', id)).then((names) => names.length, () => 0)
const labels = async (id: string): Promise<string[]> => Object.values((await running.workspace.get(id)).document.nodes).map((node) => node.label).sort()

describe('a new drawing in the place of one that stands', () => {
  it('replaces the drawing, keeps the id of the document, and says how much it held', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const before = (await running.workspace.get('bakery')).document.id
    heard = []
    const answer = await post({ id: 'bakery', name: 'Bakery', ops: BAKERY_AGAIN, replace: true })
    expect(answer).toMatchObject({ status: 200, etag: '"2"', body: { id: 'bakery', revision: 2, created: false, changed: true, before: { shapes: 2, connectors: 1 }, summary: { shapes: 3, connectors: 2 }, tabsTold: 0 } })
    expect(answer.body.results).toHaveLength(BAKERY_AGAIN.length)
    expect(await labels('bakery')).toEqual(['Shelf', 'Stone oven', 'Till'])
    expect((await running.workspace.get('bakery')).document.id).toBe(before)
    expect(heard.map(({ id, kind, revision }) => ({ id, kind, revision }))).toEqual([{ id: 'bakery', kind: 'updated', revision: 2 }])
  })

  it('counts the stories and the explanations that the new drawing has not, and leaves the key out where it has them all', async () => {
    const story = { op: 'setScenario', scenario: 'Early bread' }
    await post({ name: 'Bakery', ops: [...BAKERY, story] })
    const all = await post({ name: 'Bakery', ops: [...BAKERY_AGAIN, story], replace: true })
    expect(all.body).toMatchObject({ created: false, changed: true })
    expect(all.body).not.toHaveProperty('gone')
    for (const dryRun of [true, false]) expect((await post({ name: 'Bakery', ops: BAKERY, replace: true, dryRun })).body.gone).toEqual({ stories: 1, explanations: 0 })
  })

  it('makes the diagram where the id is free, and says that it was made', async () => {
    const answer = await post({ id: 'bakery', name: 'Bakery', ops: BAKERY, replace: true })
    expect(answer).toMatchObject({ status: 201, body: { id: 'bakery', revision: 1, created: true, changed: true } })
    expect(answer.body).not.toHaveProperty('before')
    expect(await states('bakery')).toBe(0)
    expect(heard.map((event) => event.kind)).toEqual(['created'])
  })

  it('without an id replaces the diagram whose id the name makes, and makes no second one', async () => {
    await post({ name: 'Bike shop', ops: BAKERY })
    expect(await post({ name: 'Bike shop', ops: BAKERY_AGAIN, replace: true })).toMatchObject({ status: 200, body: { id: 'bike-shop', created: false } })
    expect((await running.workspace.list()).map((one) => one.id)).toEqual(['bike-shop'])
  })

  it('undo gives the first bytes back, and the one after it the state before', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const first = await bytes('bakery')
    await post({ name: 'Bakery', ops: BAKERY_AGAIN, replace: true })
    expect(await bytes('bakery')).not.toBe(first)
    await running.workspace.undo('bakery')
    expect(await bytes('bakery')).toBe(first)
    expect(await states('bakery')).toBe(0)
  })

  it('keeps the runs of the drawing that stood, one of a scenario that the new drawing has not too, through the replace and through its undo', async () => {
    await post({ name: 'Bakery', ops: [...BAKERY, { op: 'setScenario', scenario: 'Early rush', about: 'The first hour' }] })
    for (const asked of [{ keep: 'Before the oven' }, { keep: 'The rush', scenario: 'Early rush' }]) {
      await running.workspace.keepRun('bakery', runScenario((await running.workspace.get('bakery')).document, asked).kept!)
    }
    const first = await bytes('bakery')
    await post({ name: 'Bakery', ops: BAKERY_AGAIN, replace: true })
    expect((await running.workspace.get('bakery')).document.factory?.kept.map((run) => run.name)).toEqual(['Before the oven', 'The rush'])
    await running.workspace.undo('bakery')
    expect(await bytes('bakery')).toBe(first)
  })

  it('keeps the runs that a sent drawing brings where the one that stood has none', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const { document } = await running.workspace.get('bakery')
    await post({ id: 'bakery', document: withKeptRun(document, runScenario(document, { keep: 'Of the copy' }).kept!), replace: true })
    expect((await running.workspace.get('bakery')).document.factory?.kept.map((run) => run.name)).toEqual(['Of the copy'])
  })

  it('the same drawing again writes nothing, keeps no state and tells nobody', async () => {
    await post({ name: 'Bakery', ops: BAKERY_AGAIN })
    const first = await bytes('bakery')
    heard = []
    expect(await post({ name: 'Bakery', ops: BAKERY_AGAIN, replace: true })).toMatchObject({ status: 200, etag: '"1"', body: { revision: 1, created: false, changed: false } })
    expect(await bytes('bakery')).toBe(first)
    expect(await states('bakery')).toBe(0)
    expect(heard).toEqual([])
  })

  it('a batch that is refused leaves the drawing that stands byte for byte', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const first = await bytes('bakery')
    heard = []
    const refused = await post({ name: 'Bakery', ops: [...BAKERY_AGAIN, { op: 'connect', from: 'till', to: 'nobody' }], replace: true })
    expect(refused).toMatchObject({ status: 400, body: { opIndex: BAKERY_AGAIN.length } })
    expect(await bytes('bakery')).toBe(first)
    expect(await states('bakery')).toBe(0)
    expect(heard).toEqual([])
  })

  it('hears If-Match: another revision is refused with the one it is at, and a free id with a revision is not made', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const first = await bytes('bakery')
    expect(await post({ name: 'Bakery', ops: BAKERY_AGAIN, replace: true }, { 'If-Match': '"7"' })).toMatchObject({ status: 409, body: { revision: 1 } })
    expect(await bytes('bakery')).toBe(first)
    expect(await post({ name: 'Bakery', ops: BAKERY_AGAIN, replace: true }, { 'If-Match': '"1"' })).toMatchObject({ status: 200, body: { revision: 2 } })
    expect(await post({ name: 'Mill', replace: true }, { 'If-Match': '"1"' })).toMatchObject({ status: 404 })
    expect((await running.workspace.list()).map((one) => one.id)).toEqual(['bakery'])
  })

  it('refuses an If-Match whose number is larger than a revision can be', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const refused = await post({ name: 'Bakery', replace: true }, { 'If-Match': `"${'9'.repeat(400)}"` })
    expect(refused).toMatchObject({ status: 400, body: { error: expect.stringMatching(/^If-Match must carry a revision number/) } })
    expect(refused.body.error.length).toBeLessThan(200)
  })

  it('does not replace a file that cannot be read, nor an id that has two files', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    await writeFile(fileOf('mill'), 'not a drawing')
    expect(await post({ id: 'mill', name: 'Mill', ops: BAKERY, replace: true })).toMatchObject({ status: 422 })
    expect(await bytes('mill')).toBe('not a drawing')
    const other = path.join(running.workspace.dir, `bakery${TECH.drawing.read.find((end) => end !== TECH.drawing.written)}`)
    await writeFile(other, await bytes('bakery'))
    expect((await post({ name: 'Bakery', ops: BAKERY_AGAIN, replace: true })).body.error).toContain('has 2 files in the workspace')
    expect(await readFile(other, 'utf8')).toBe(await bytes('bakery'))
  })

  it('without the word a taken id is refused, and the refusal says how to replace', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const first = await bytes('bakery')
    for (const replace of [undefined, false]) {
      expect(await post({ id: 'bakery', name: 'Bakery', ops: BAKERY_AGAIN, replace })).toMatchObject({
        status: 409,
        body: {
          error: 'A diagram called "bakery" is in the workspace already. Send "replace": true to put this one in its place: POST /api/diagrams/bakery/undo then brings the earlier one back (PUT replaces it with a whole document). Or give another "id". No diagram was made.',
          taken: 'bakery',
        },
      })
    }
    expect(await bytes('bakery')).toBe(first)
    const second = await post({ name: 'Bakery', ops: BAKERY_AGAIN })
    expect(second).toMatchObject({ status: 201, body: { id: 'bakery-2' } })
    for (const word of ['created', 'changed', 'before']) expect(second.body).not.toHaveProperty(word)
  })

  it.each([
    ['two names in Hebrew letters', '\u05dc\u05d7\u05dd', '\u05d7\u05dc\u05d1', 'diagram'],
    ['two names that differ in their marks', 'C++', 'C#', 'c'],
  ])('without an id %s are two diagrams: the refusal names the one that stands, its id and a free one', async (_, stands, sent, id) => {
    await post({ name: stands, ops: BAKERY })
    const first = await bytes(id)
    const refused = await post({ name: sent, ops: BAKERY_AGAIN, replace: true })
    expect(refused).toMatchObject({
      status: 409,
      body: {
        error: `The id "${id}" is that of another diagram, "${stands}". To replace it send "id": "${id}" with "replace": true. To make a new one send "id": "${id}-2". No diagram was made or replaced.`,
        made: false,
        standing: { id, name: stands, freeId: `${id}-2` },
      },
    })
    expect(await bytes(id)).toBe(first)
    expect(await states(id)).toBe(0)
    expect(await post({ name: sent, ops: BAKERY_AGAIN, id, replace: true })).toMatchObject({ status: 200, body: { id, name: sent, before: { name: stands } } })
    expect(await post({ name: stands, ops: BAKERY, id: `${id}-2` })).toMatchObject({ status: 201 })
    // The first free one is said, whatever stands.
    expect((await post({ name: stands, replace: true })).body.standing).toEqual({ id, name: sent, freeId: `${id}-3` })
  })

  it('without an id a name that differs in capitals and in blanks at its ends alone is the same one', async () => {
    await post({ name: 'Bike shop', ops: BAKERY })
    expect(await post({ name: '  BIKE Shop ', ops: BAKERY_AGAIN, replace: true })).toMatchObject({ status: 200, body: { id: 'bike-shop', created: false } })
  })

  it('a dry run answers what would become of the diagram, or the refusal, and writes nothing', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const first = await bytes('bakery')
    heard = []
    const ask = (more: Record<string, unknown>, headers?: Record<string, string>) => post({ name: 'Bakery', ops: BAKERY_AGAIN, replace: true, dryRun: true, ...more }, headers)
    expect(await ask({})).toMatchObject({ status: 200, body: { id: 'bakery', dryRun: true, created: false, changed: true, before: { shapes: 2 }, summary: { shapes: 3 } } })
    expect(await ask({ name: 'Mill' })).toMatchObject({ status: 200, body: { id: 'mill', dryRun: true, created: true, changed: true } })
    expect(await ask({}, { 'If-Match': '"7"' })).toMatchObject({ status: 409, body: { revision: 1 } })
    await writeFile(path.join(running.workspace.dir, '.history'), 'flour')
    expect(await ask({})).toMatchObject({ status: 409, body: { error: `${notReplacedNotKept('')} No diagram was made or replaced.` } })
    expect(await ask({ replace: undefined })).toMatchObject({ status: 200, body: { id: 'bakery-2', taken: 'bakery', dryRun: true } })
    expect(await ask({ dryRun: 'yes' })).toMatchObject({ status: 400, body: { error: '"dryRun" must be true or false. No diagram was made.' } })
    expect((await running.workspace.list()).map((one) => one.id)).toEqual(['bakery'])
    expect(await bytes('bakery')).toBe(first)
    expect(heard).toEqual([])
  })

  it('refuses a "replace" that is neither true nor false', async () => {
    expect(await post({ name: 'Bakery', replace: 'yes' })).toMatchObject({ status: 400, body: { error: '"replace" must be true or false. No diagram was made.' } })
    expect(await running.workspace.list()).toEqual([])
  })

  it('a pattern made under a taken id is told to give another one, and of no way that its door has not', async () => {
    await post({ name: 'Bakery', ops: BAKERY })
    const refused = await post({ id: 'bakery' }, {}, '/api/patterns/mailbox-to-reply/make')
    expect(refused).toMatchObject({ status: 409, body: { error: 'A diagram called "bakery" is in the workspace already. Give another id. No diagram was made.' } })
  })
})
