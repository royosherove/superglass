import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'

/** What the server says where a diagram is refused: what stands, and what would pass. */

let root: string
let running: RunningServer

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'refused-says-'))
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir: path.join(root, 'no-app'), watch: false })
})
afterEach(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

async function call(method: string, where: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(running.url + where, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: (await response.json()) as Record<string, any> }
}

const RULE = '"id" must be 1 to 80 lower-case letters, digits, "-" or "_", starting with a letter or digit; got '

describe('an id that a new diagram cannot have', () => {
  it.each([
    ['Bike-Shop', 'bike-shop'],
    ['Bike shop 2', 'bike-shop-2'],
    ['-till', 'till'],
    ['Diagram', 'diagram'],
    ['b'.repeat(81), 'b'.repeat(60)],
  ])('is refused with the one that would pass: %s', async (id, passes) => {
    const refused = await call('POST', '/api/diagrams', { id })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toContain(`. Use "${passes}".`)
    expect((await call('POST', '/api/diagrams', { id: passes })).status).toBe(201)
  })

  it.each([['of no letter or digit', '???'], ['that is no text', 5], ['longer than any id', 'B'.repeat(121)]])('offers none for one %s', async (_what, id) => {
    const refused = await call('POST', '/api/diagrams', { id })
    expect(refused.body.error.startsWith(RULE)).toBe(true)
    expect(refused.body.error).not.toContain('Use "')
  })

  it('offers the next free one where that one is taken, and that one itself to a drawing that may replace it', async () => {
    await call('POST', '/api/diagrams', { id: 'bike-shop' })
    expect((await call('POST', '/api/diagrams', { id: 'Bike-Shop' })).body.error).toContain('. Use "bike-shop-2": "bike-shop" is taken.')
    expect((await call('POST', '/api/diagrams', { id: 'Bike-Shop', replace: true })).body.error).toContain('. Use "bike-shop".')
  })

  it('is refused so by the making of a pattern, and by a document that is put under it', async () => {
    expect((await call('POST', '/api/patterns/mailbox-to-reply/make', { id: 'Bike-Shop' })).body.error).toContain(`${RULE}"Bike-Shop". Use "bike-shop".`)
    const { document } = (await call('POST', '/api/diagrams', { id: 'till' }).then(() => call('GET', '/api/diagrams/till'))).body
    expect((await call('PUT', '/api/diagrams/Bike%20shop', document)).body.error).toBe('"Bike shop" cannot be used as a new diagram id: use lower-case letters, digits, "-" and "_". Use "bike-shop".')
  })
})

describe('a name that another diagram has', () => {
  it('is answered with the id that was taken where none was sent, and with nothing more where it was free or sent', async () => {
    expect((await call('POST', '/api/diagrams', { name: 'Bakery' })).body.taken).toBeUndefined()
    expect((await call('POST', '/api/diagrams', { name: 'Bakery' })).body).toMatchObject({ id: 'bakery-2', taken: 'bakery' })
    expect((await call('POST', '/api/diagrams', { name: 'Bakery', id: 'till' })).body.taken).toBeUndefined()
    expect((await call('POST', '/api/diagrams', { name: 'Bakery', replace: true })).body).toMatchObject({ id: 'bakery', created: false })
  })
})

describe('a diagram that is not there', () => {
  it('is answered with its id, and with the one of a diagram that is a letter away', async () => {
    for (const id of ['bakery', 'bike-shop']) await call('POST', '/api/diagrams', { id })
    expect((await call('GET', '/api/diagrams/bakerY')).body).toEqual({ error: 'There is no diagram called "bakerY" in the workspace. Did you mean "bakery"?', missing: 'bakerY', near: 'bakery' })
    expect((await call('GET', '/api/diagrams/florist')).body).toEqual({ error: 'There is no diagram called "florist" in the workspace.', missing: 'florist' })
    // One whose name holds a mark that nobody sees could not be typed from the answer.
    await writeFile(path.join(root, 'diagrams', 'flor\u200bist.superglass.json'), '{}')
    expect((await call('GET', '/api/diagrams/florist')).body.near).toBeUndefined()
    // Two letters away is another diagram.
    expect((await call('GET', '/api/diagrams/baker-1')).body.near).toBeUndefined()
  })
})

describe('what came of a refusal', () => {
  const NOT_APPLIED = [{ op: 'addShape', kind: 'box', id: 'oven', label: 'Oven' }, { op: 'connect', from: 'oven', to: 'shelf' }]

  it('a refused new diagram ends with that none was made, as a sentence and as a field, whatever refused it', async () => {
    await call('POST', '/api/diagrams', { id: 'bakery' })
    for (const body of [{ name: 'Till', ops: NOT_APPLIED }, { name: 'Till', ops: 3 }, { id: 'Till' }, { id: 'bakery' }, { name: 'Till', document: { hello: 'world' } }, []]) {
      const refused = await call('POST', '/api/diagrams', body)
      expect([refused.body.made, refused.body.error.endsWith('. No diagram was made.')], JSON.stringify(body)).toEqual([false, true])
    }
    expect((await call('GET', '/api/diagrams')).body.diagrams).toHaveLength(1)
  })

  it('one that was to replace says that none was replaced either', async () => {
    await call('POST', '/api/diagrams', { id: 'bakery' })
    const refused = await call('POST', '/api/diagrams', { id: 'bakery', replace: true, ops: NOT_APPLIED })
    expect(refused.body).toMatchObject({ made: false, opIndex: 1, error: expect.stringMatching(/\. No diagram was made or replaced\.$/) })
    expect((await call('GET', '/api/diagrams/bakery')).body.revision).toBe(1)
  })

  it('a refused batch ends with that nothing was changed, as a sentence and as a field', async () => {
    await call('POST', '/api/diagrams', { id: 'bakery' })
    for (const [body, headers] of [[{ ops: NOT_APPLIED }, {}], [{ ops: 3 }, {}], [{ ops: [NOT_APPLIED[0]] }, { 'If-Match': '"9"' }]] as const) {
      const refused = await call('POST', '/api/diagrams/bakery/ops', body, headers)
      expect([refused.body.changed, refused.body.error.endsWith('. Nothing was changed.')], JSON.stringify(body)).toEqual([false, true])
    }
    expect((await call('GET', '/api/diagrams/bakery')).body.revision).toBe(1)
  })

  it('a batch for a diagram that is not there changed nothing, and its sentence speaks of no drawing', async () => {
    const refused = await call('POST', '/api/diagrams/till/ops', { ops: [NOT_APPLIED[0]] })
    expect([refused.status, refused.body.changed]).toEqual([404, false])
    expect(refused.body.error).not.toContain('Nothing was changed')
  })
})
