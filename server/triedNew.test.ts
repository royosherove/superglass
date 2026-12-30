import { existsSync } from 'node:fs'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NONE_CHANGED, NONE_MADE } from '../src/api/refusedEnds'
import { STRICT_NEEDS_OPS } from '../src/api/strictBatch'
import { startServer } from './app'
import type { RunningServer } from './app'
import type { ChangeEvent } from './workspace'

/** `POST /api/diagrams` with "dryRun", which writes nothing, and "strict" there and on `/ops`, which refuses a batch with a warning. */

let root: string
let running: RunningServer
let heard: ChangeEvent[]

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'tried-new-'))
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir: path.join(root, 'no-app'), watch: false })
  heard = []
  running.workspace.onChange((event) => heard.push(event))
})
afterEach(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function post(body: unknown, where = '/api/diagrams') {
  const response = await fetch(running.url + where, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, location: response.headers.get('location'), body: (await response.json()) as Record<string, any> }
}
const files = (): Promise<string[]> => (existsSync(running.workspace.dir) ? readdir(running.workspace.dir) : Promise.resolve([]))

const step = (id: string, label: string) => ({ op: 'addShape', id, concept: 'service', label })
const BAKERY = [step('order', 'Order'), step('bake', 'Bake'), { op: 'connect', from: 'order', to: 'bake' }]
const TWICE = [...BAKERY, step('bake2', 'Bake')]

describe('a new diagram that is only tried', () => {
  it('answers what it would hold and what it warns of, and makes no file and no event', async () => {
    const tried = await post({ name: 'Bakery', ops: TWICE, dryRun: true })
    expect(tried).toMatchObject({ status: 200, location: null, body: { id: 'bakery', dryRun: true, revision: 0, summary: { shapes: 3, connectors: 1 } } })
    expect(tried.body.results).toHaveLength(4)
    expect(tried.body.warnings).toHaveLength(1)
    expect(tried.body).not.toHaveProperty('url')
    expect(await files()).toEqual([])
    expect(heard).toEqual([])
  })

  it('counts and warns as the call in earnest does', async () => {
    const tried = await post({ name: 'Bakery', ops: TWICE, dryRun: true })
    const made = await post({ name: 'Bakery', ops: TWICE })
    expect(made.status).toBe(201)
    expect([tried.body.summary, tried.body.warnings, tried.body.results, tried.body.id]).toEqual([made.body.summary, made.body.warnings, made.body.results, made.body.id])
  })

  it('says which id it would get where the one of its name is taken, and refuses one that was asked for', async () => {
    await post({ name: 'Bakery' })
    expect((await post({ name: 'Bakery', dryRun: true })).body).toMatchObject({ id: 'bakery-2', taken: 'bakery' })
    expect(await post({ name: 'Bakery', id: 'bakery', dryRun: true })).toMatchObject({ status: 409, body: { made: false } })
    expect(await files()).toHaveLength(1)
  })
})

describe('"dryRun" and "strict" in the address', () => {
  it('?dryRun=1 tries a new diagram as "dryRun" in the body does', async () => {
    const { body } = await post({ name: 'Bakery', ops: TWICE, dryRun: true })
    expect(await post({ name: 'Bakery', ops: TWICE }, '/api/diagrams?dryRun=1')).toMatchObject({ status: 200, body: { dryRun: true, warnings: body.warnings, results: body.results, summary: body.summary } })
    expect(await files()).toEqual([])
  })

  it('a value that is neither yes nor no is refused at both doors, and nothing is written', async () => {
    await post({ name: 'Till' })
    for (const [body, where, end] of [
      [{ name: 'Bakery' }, '/api/diagrams?dryRun=yes', NONE_MADE],
      [{ name: 'Bakery', ops: [], strict: 1 }, '/api/diagrams', NONE_MADE],
      [{ ops: BAKERY }, '/api/diagrams/till/ops?dryRun=', NONE_CHANGED],
      [{ ops: BAKERY, strict: 'true' }, '/api/diagrams/till/ops', NONE_CHANGED],
      [{ ops: BAKERY, dryRun: 1 }, '/api/diagrams/till/ops', NONE_CHANGED],
    ] as const) {
      const refused = await post(body, where)
      expect(refused.status, where).toBe(400)
      expect(refused.body.error.endsWith(end), refused.body.error).toBe(true)
    }
    expect(await files()).toHaveLength(1)
    expect((await running.workspace.get('till')).revision).toBe(1)
    expect((await post({ ops: BAKERY }, '/api/diagrams/till/ops?dryRun=0')).body.revision).toBe(2)
  })
})

describe('"strict"', () => {
  it('refuses a new diagram that would have a warning, and makes it without one', async () => {
    const refused = await post({ name: 'Bakery', ops: TWICE, strict: true })
    expect(refused).toMatchObject({ status: 400, body: { opIndex: 3, made: false } })
    expect(refused.body.error).toMatch(/"strict" accepts none\. No diagram was made\.$/)
    expect(refused.body.error.endsWith(NONE_MADE)).toBe(true)
    expect(await files()).toEqual([])
    expect(await post({ name: 'Bakery', ops: BAKERY, strict: true })).toMatchObject({ status: 201, body: { strict: true } })
  })

  it.each([['in the body', '', { strict: true }], ['in the address', '?strict=1', {}]])('refuses a batch with a warning, %s, and writes nothing', async (_where, query, asked) => {
    await post({ name: 'Bakery', ops: BAKERY })
    const refused = await post({ ops: [step('bake2', 'Bake')], ...asked }, `/api/diagrams/bakery/ops${query}`)
    expect(refused).toMatchObject({ status: 400, body: { opIndex: 0, changed: false } })
    expect(refused.body.error.endsWith(NONE_CHANGED)).toBe(true)
    expect((await running.workspace.get('bakery')).revision).toBe(1)
    expect(await post({ ops: [step('till', 'Till')], ...asked }, `/api/diagrams/bakery/ops${query}`)).toMatchObject({ status: 200, body: { strict: true, revision: 2 } })
  })

  it('refuses a new diagram that would have a warning where the address asks for it', async () => {
    expect(await post({ name: 'Bakery', ops: TWICE }, '/api/diagrams?strict=1')).toMatchObject({ status: 400, body: { opIndex: 3, made: false } })
    expect(await files()).toEqual([])
    expect(await post({ name: 'Bakery', ops: BAKERY }, '/api/diagrams?strict=true')).toMatchObject({ status: 201, body: { strict: true } })
  })

  it('goes with operations, and is true or false', async () => {
    expect(await post({ name: 'Bakery', strict: true })).toMatchObject({ status: 400, body: { error: `${STRICT_NEEDS_OPS} ${NONE_MADE}` } })
    expect((await post({ name: 'Bakery', ops: [], strict: 'yes' })).status).toBe(400)
  })
})
