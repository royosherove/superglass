import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { coloursOfEveryConnector, longIdConnectors } from '../src/api/testing/longAnswers'
import { createDocument, createNode } from '../src/model/defaults'
import { marksRead } from '../src/model/formatMarks'
import type { ArchDocument } from '../src/model/types'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { answeringAlways, startServer } from './app'
import type { RunningServer } from './app'
import { exportReady, EXPORT_READY_MS } from './testing/exportReady'

/**
 * The server, end to end: started on a free port against a throwaway workspace folder and a stand-in for the
 * built web app, and driven over HTTP exactly as a client would.
 */

let root: string
let dir: string
let appDir: string
let running: RunningServer
let base: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-server-'))
  dir = path.join(root, 'diagrams')
  appDir = path.join(root, 'app')
  await mkdir(path.join(appDir, 'assets'), { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
  await writeFile(path.join(appDir, 'assets', 'app.js'), 'console.info("app")')
  running = await startServer({ dir, port: 0, appDir })
  base = running.url
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

interface Answer {
  status: number
  headers: Headers
  body: any
}

async function call(method: string, pathname: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const response = await fetch(base + pathname, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const type = response.headers.get('content-type') ?? ''
  return { status: response.status, headers: response.headers, body: type.includes('json') ? await response.json() : await response.text() }
}

const FLOW = [
  { op: 'addLayer', name: 'Agents' },
  { op: 'addLayer', name: 'Tools', where: 'below' },
  { op: 'addShape', concept: 'developer', label: 'Dev', layer: 'Agents' },
  { op: 'addShape', concept: 'orchestrator', label: 'Planner', layer: 'Agents' },
  { op: 'addShape', concept: 'mcp-server', label: 'Search', layer: 'Tools' },
  { op: 'connect', from: 'Dev', to: 'Planner', label: 'asks' },
  { op: 'connect', from: 'Planner', to: 'Search' },
  { op: 'layout' },
]

/** A stream of server-sent events, read one at a time. */
async function listen(pathname: string) {
  const stop = new AbortController()
  const response = await fetch(base + pathname, { signal: stop.signal })
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const next = async (): Promise<{ event: string; data: any }> => {
    for (;;) {
      const end = buffer.indexOf('\n\n')
      if (end >= 0) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const event = /^event: (.*)$/m.exec(block)?.[1]
        const data = /^data: (.*)$/m.exec(block)?.[1]
        if (event && data) return { event, data: JSON.parse(data) }
        continue
      }
      const { done, value } = await reader.read()
      if (done) throw new Error('the event stream ended')
      buffer += decoder.decode(value, { stream: true })
    }
  }
  return { status: response.status, type: response.headers.get('content-type'), next, close: () => stop.abort() }
}

describe('GET /api/health and /api/catalogue', () => {
  it('says who it is', async () => {
    const { status, body } = await call('GET', '/api/health')
    expect(status).toBe(200)
    expect(body).toMatchObject({ ok: true, name: TECH.word, api: 1, workspace: dir, app: true })
  })

  it('lists the kinds and the concepts', async () => {
    const { status, body } = await call('GET', '/api/catalogue')
    expect(status).toBe(200)
    expect(body.kinds.map((k: { kind: string }) => k.kind)).toContain('cylinder')
    expect(body.concepts.length).toBeGreaterThan(120)
    expect(body.concepts.find((c: { id: string }) => c.id === 'claude-code')).toMatchObject({ group: 'Harnesses', kind: 'box' })
    expect(body.ops).toContain('connect')
  })
})

describe('creating and reading diagrams', () => {
  it('creates an empty diagram, named and stored as a file', async () => {
    const { status, body, headers } = await call('POST', '/api/diagrams', { name: 'Empty one' })
    expect(status).toBe(201)
    expect(body).toMatchObject({ id: 'empty-one', name: 'Empty one', revision: 1, warnings: [] })
    expect(body.summary).toMatchObject({ layers: 1, shapes: 0 })
    expect(body.url).toBe(`${base}/?doc=empty-one`)
    expect(headers.get('location')).toBe('/api/diagrams/empty-one')
    expect(headers.get('etag')).toBe('"1"')
    const onDisk = parseDocument(await readFile(path.join(dir, 'empty-one.superglass.json'), 'utf8'))
    expect(onDisk.warnings).toEqual([])
    expect(onDisk.doc.name).toBe('Empty one')
  })

  it('creates a diagram from ops and reports what each op made', async () => {
    const { status, body } = await call('POST', '/api/diagrams', { name: 'Agent flow', ops: FLOW })
    expect(status).toBe(201)
    expect(body.id).toBe('agent-flow')
    expect(body.results.map((r: { id?: string }) => r.id).slice(0, 7)).toEqual(['l2', 'l3', 'n1', 'n2', 'n3', 'e1', 'e2'])
    expect(body.summary).toMatchObject({ layers: 2, shapes: 3, connectors: 2 })
    const read = await call('GET', '/api/diagrams/agent-flow')
    expect(read.status).toBe(200)
    expect(read.headers.get('etag')).toBe('"1"')
    expect(read.body).toMatchObject({ id: 'agent-flow', name: 'Agent flow', revision: 1 })
    const doc = read.body.document as ArchDocument
    expect(doc.layers.map((l) => l.name)).toEqual(['Tools', 'Agents'])
    expect(doc.nodes.n2).toMatchObject({ concept: 'orchestrator', label: 'Planner' })
    expect(Date.parse(read.body.modified)).toBeGreaterThan(Date.now() - 60_000)
  })

  it('creates a diagram from a full document, repairing what it can', async () => {
    const doc = createDocument('Imported')
    const { status, body } = await call('POST', '/api/diagrams', { document: { ...doc, surprise: true } })
    expect(status).toBe(201)
    expect(body.id).toBe('imported')
    expect(body.warnings).toEqual(['Ignored the unknown property "surprise" on the diagram.'])
    // A bare document works too, and a taken name gets a number.
    const again = await call('POST', '/api/diagrams', doc)
    expect(again.body.id).toBe('imported-2')
  })

  it('takes a bare document of either mark as a document, and makes no empty diagram of it', async () => {
    const doc = createDocument('Marked')
    const shape = createNode({ layerId: doc.layers[0].id, label: 'Kept' })
    doc.nodes[shape.id] = shape
    const shapesOf = async (id: string): Promise<string[]> => Object.keys((await call('GET', `/api/diagrams/${id}`)).body.document.nodes)
    for (const mark of marksRead('drawing')) {
      const made = await call('POST', '/api/diagrams', { ...doc, format: mark })
      expect([made.status, made.body.name, made.body.summary.shapes]).toEqual([201, 'Marked', 1])
      expect(await shapesOf(made.body.id)).toEqual([shape.id])
      // A bare document that itself holds a key "document" is the document: the key is one that a diagram does not have.
      const put = await call('PUT', `/api/diagrams/${made.body.id}`, { ...doc, name: 'Marked again', format: mark, document: createDocument('Inner') })
      expect([put.status, put.body.name]).toEqual([200, 'Marked again'])
      expect(put.body.warnings).toEqual(['Ignored the unknown property "document" on the diagram.'])
      expect(await shapesOf(made.body.id)).toEqual([shape.id])
    }
  })

  it('takes an id, and refuses one that is taken or unusable', async () => {
    expect((await call('POST', '/api/diagrams', { id: 'my_id-1', name: 'Named' })).body.id).toBe('my_id-1')
    const taken = await call('POST', '/api/diagrams', { id: 'my_id-1' })
    expect(taken.status).toBe(409)
    expect(taken.body.error).toMatch(/A diagram called "my_id-1" is in the workspace already/)
    const bad = await call('POST', '/api/diagrams', { id: '../evil' })
    expect(bad.status).toBe(400)
    expect(bad.body.error).toMatch(/"id" must be 1 to 80 lower-case letters/)
  })

  it('refuses a document that is not one, and ops that do not apply', async () => {
    const notOne = await call('POST', '/api/diagrams', { document: { hello: 'world' } })
    expect(notOne.status).toBe(400)
    expect(notOne.body.error).toMatch(/This is not a Superglass diagram/)
    const badOps = await call('POST', '/api/diagrams', { name: 'Never', ops: [{ op: 'addShape' }, { op: 'connect', from: 'a', to: 'b' }] })
    expect(badOps.status).toBe(400)
    expect(badOps.body).toMatchObject({ opIndex: 1 })
    expect(badOps.body.error).toMatch(/^ops\[1\] \(connect\): "from" "a" is not the id or the label of a shape/)
    expect((await call('GET', '/api/diagrams/never')).status).toBe(404)
  })

  it('lists the diagrams with their counts', async () => {
    const { status, body } = await call('GET', '/api/diagrams')
    expect(status).toBe(200)
    const flow = body.diagrams.find((d: { id: string }) => d.id === 'agent-flow')
    expect(flow).toMatchObject({ id: 'agent-flow', name: 'Agent flow', file: 'agent-flow.superglass.json', layers: 2, shapes: 3, connectors: 2, subDiagrams: 0, revision: 1 })
    expect(body.diagrams.map((d: { id: string }) => d.id)).toEqual([...body.diagrams.map((d: { id: string }) => d.id)].sort())
  })

  it('answers 404 for a diagram that is not there', async () => {
    const { status, body } = await call('GET', '/api/diagrams/nope')
    expect(status).toBe(404)
    expect(body).toEqual({ error: 'There is no diagram called "nope" in the workspace.', missing: 'nope' })
  })

  it('gives the outline as text, or as JSON with the counts', async () => {
    const text = await call('GET', '/api/diagrams/agent-flow/outline')
    expect(text.status).toBe(200)
    expect(text.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(text.body).toContain('Diagram "Agent flow"')
    expect(text.body).toContain('Layer "Agents" (l2) top, 2 shapes')
    expect(text.body).toContain('-> n2 "Planner" (e1 "asks")')
    // Into a tool that hands no work on: a call, and the outline says so.
    expect(text.body).toContain('-> n3 "Search" on "Tools" (e2, call)')
    const json = await call('GET', '/api/diagrams/agent-flow/outline?format=json')
    expect(json.body.outline).toBe(text.body)
    expect(json.body.summary).toMatchObject({ shapes: 3 })
  })
})

describe('changing diagrams', () => {
  it('applies ops, returns results and warnings, and counts revisions', async () => {
    await call('POST', '/api/diagrams', { id: 'ops', ops: FLOW })
    const { status, body, headers } = await call('POST', '/api/diagrams/ops/ops', {
      ops: [
        { op: 'addShape', concept: 'rag-db', label: 'Docs', layer: 'Tools' },
        { op: 'connect', from: 'Planner', to: 'Docs' },
        { op: 'connect', from: 'Planner', to: 'Docs' },
      ],
    })
    expect(status).toBe(200)
    expect(body).toMatchObject({ id: 'ops', revision: 2, results: [{ op: 'addShape', id: 'n4' }, { op: 'connect', id: 'e3' }, { op: 'connect', id: 'e4' }] })
    expect(body.warnings).toHaveLength(1)
    expect(body.warnings[0]).toMatch(/were already connected \(e3\)/)
    expect(body.summary).toMatchObject({ shapes: 4, connectors: 4 })
    expect(headers.get('etag')).toBe('"2"')
    // A bare list works as well.
    expect((await call('POST', '/api/diagrams/ops/ops', [{ op: 'rename', name: 'Renamed' }])).body.revision).toBe(3)
    expect((await call('GET', '/api/diagrams/ops')).body.name).toBe('Renamed')
  })

  it('refuses a bad batch whole, naming the op', async () => {
    const before = (await call('GET', '/api/diagrams/ops')).body
    const { status, body } = await call('POST', '/api/diagrams/ops/ops', { ops: [{ op: 'addShape', label: 'Kept out' }, { op: 'removeShape', shape: 'Nobody' }] })
    expect(status).toBe(400)
    expect(body.opIndex).toBe(1)
    expect(body.error).toMatch(/^ops\[1\] \(removeShape\): "shape" "Nobody" is not the id or the label of a shape/)
    const after = (await call('GET', '/api/diagrams/ops')).body
    expect(after.revision).toBe(before.revision)
    expect(after.document).toEqual(before.document)
    expect((await call('POST', '/api/diagrams/ops/ops', { nope: true })).status).toBe(400)
    expect((await call('POST', '/api/diagrams/missing/ops', { ops: [] })).status).toBe(404)
  })

  it('honours If-Match on ops', async () => {
    const stale = await call('POST', '/api/diagrams/ops/ops', { ops: [{ op: 'rename', name: 'Stale' }] }, { 'If-Match': '"1"' })
    expect(stale.status).toBe(409)
    expect(stale.body.revision).toBe(3)
    const fresh = await call('POST', '/api/diagrams/ops/ops', { ops: [{ op: 'rename', name: 'Fresh' }] }, { 'If-Match': '"3"' })
    expect(fresh.body.revision).toBe(4)
  })

  it('replaces a diagram, refusing a stale revision with 409 and the current one', async () => {
    await call('POST', '/api/diagrams', { id: 'put', ops: FLOW })
    const { document } = (await call('GET', '/api/diagrams/put')).body as { document: ArchDocument }
    document.name = 'Edited'
    document.nodes.n1.label = 'Developer'

    const saved = await call('PUT', '/api/diagrams/put', document, { 'If-Match': '"1"' })
    expect(saved.status).toBe(200)
    expect(saved.body).toMatchObject({ id: 'put', revision: 2, name: 'Edited', created: false, changed: true })
    expect(saved.headers.get('etag')).toBe('"2"')

    document.name = 'Too late'
    const conflict = await call('PUT', '/api/diagrams/put', { document }, { 'If-Match': '"1"' })
    expect(conflict.status).toBe(409)
    expect(conflict.body.revision).toBe(2)
    expect(conflict.body.error).toMatch(/"put" has changed since revision 1: it is at revision 2 now/)
    expect(conflict.headers.get('etag')).toBe('"2"')
    expect((await call('GET', '/api/diagrams/put')).body.name).toBe('Edited')

    // Without If-Match the last writer wins.
    expect((await call('PUT', '/api/diagrams/put', { document })).body).toMatchObject({ revision: 3, name: 'Too late' })
    // The same document again changes nothing.
    expect((await call('PUT', '/api/diagrams/put', { document })).body).toMatchObject({ revision: 3, changed: false })
    expect((await call('PUT', '/api/diagrams/put', { document }, { 'If-Match': 'seven' })).status).toBe(400)
  })

  it('creates the diagram on PUT when it is new, unless a revision was expected', async () => {
    const doc = createDocument('Put new')
    const made = await call('PUT', '/api/diagrams/put-new', doc)
    expect(made.status).toBe(201)
    expect(made.body).toMatchObject({ id: 'put-new', revision: 1, created: true })
    expect((await call('PUT', '/api/diagrams/put-gone', doc, { 'If-Match': '"4"' })).status).toBe(404)
    expect((await call('PUT', '/api/diagrams/put-new', { document: 'nonsense' })).status).toBe(400)
    expect((await call('PUT', '/api/diagrams/put-new')).status).toBe(400)
  })

  it('deletes a diagram and its file', async () => {
    await call('POST', '/api/diagrams', { id: 'doomed' })
    const { status, body } = await call('DELETE', '/api/diagrams/doomed')
    expect(status).toBe(200)
    expect(body).toEqual({ id: 'doomed', revision: 1, deleted: true })
    expect((await call('GET', '/api/diagrams/doomed')).status).toBe(404)
    expect((await call('DELETE', '/api/diagrams/doomed')).status).toBe(404)
    expect(await readdir(dir)).not.toContain('doomed.superglass.json')
  })

  it('writes files whole: valid, in the saved format, with no leftovers', async () => {
    await call('POST', '/api/diagrams', { id: 'atomic', ops: FLOW })
    await Promise.all(Array.from({ length: 12 }, (_, i) => call('POST', '/api/diagrams/atomic/ops', { ops: [{ op: 'addShape', label: `S${i}` }] })))
    const text = await readFile(path.join(dir, 'atomic.superglass.json'), 'utf8')
    const parsed = parseDocument(text)
    expect(parsed.warnings).toEqual([])
    expect(Object.keys(parsed.doc.nodes)).toHaveLength(15)
    expect(serializeDocument(parsed.doc)).toBe(text)
    expect((await call('GET', '/api/diagrams/atomic')).body.revision).toBe(13)
    expect((await readdir(dir)).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })

  it('notices a file that was changed on disk', async () => {
    await call('POST', '/api/diagrams', { id: 'disk', name: 'On disk' })
    const file = path.join(dir, 'disk.superglass.json')
    const doc = parseDocument(await readFile(file, 'utf8')).doc
    doc.name = 'Edited in an editor'
    await writeFile(file, serializeDocument(doc))
    const read = await call('GET', '/api/diagrams/disk')
    expect(read.body).toMatchObject({ name: 'Edited in an editor', revision: 2 })
    // A file that appears is a diagram; one that is not a diagram is listed with what is wrong.
    await writeFile(path.join(dir, 'dropped-in.superglass.json'), serializeDocument(createDocument('Dropped in')))
    await writeFile(path.join(dir, 'broken.superglass.json'), '{ not json')
    const { diagrams } = (await call('GET', '/api/diagrams')).body
    expect(diagrams.find((d: { id: string }) => d.id === 'dropped-in')).toMatchObject({ name: 'Dropped in', revision: 1 })
    expect(diagrams.find((d: { id: string }) => d.id === 'broken').error).toMatch(/cannot be opened: This is not a Superglass diagram/)
    const broken = await call('GET', '/api/diagrams/broken')
    expect(broken.status).toBe(422)
    await rm(path.join(dir, 'broken.superglass.json'))
  })

  it.skipIf(process.platform === 'win32')('lists a link that points at itself with what is wrong, beside the diagrams', async () => {
    await call('POST', '/api/diagrams', { id: 'beside', name: 'Beside' })
    await symlink('self.superglass.json', path.join(dir, 'self.superglass.json'))
    try {
      const [health, list, self] = [await call('GET', '/api/health'), await call('GET', '/api/diagrams'), await call('GET', '/api/diagrams/self')]
      expect([health.status, list.status, self.status]).toEqual([200, 200, 422])
      const listed = (id: string): { name: string; error?: string } => list.body.diagrams.find((d: { id: string }) => d.id === id)
      expect(listed('beside')).toMatchObject({ name: 'Beside', revision: 1 })
      expect(listed('self').error).toMatch(/^self\.superglass\.json cannot be opened: ELOOP: /)
      expect([self.body.error, listed('self').error?.includes(path.sep)]).toEqual([listed('self').error, false])
    } finally {
      await rm(path.join(dir, 'self.superglass.json'))
    }
  })

  const TEAL = [{ op: 'updateWhere', shapes: { layer: 'Agents' }, set: { style: { fill: 'teal' } } }]

  it('answers a dry run that would change nothing as a dry run, at the revision that stands', async () => {
    await call('POST', '/api/diagrams', { id: 'stands', ops: FLOW })
    const made = await call('POST', '/api/diagrams/stands/ops', { ops: TEAL })
    const again = await call('POST', '/api/diagrams/stands/ops', { ops: TEAL })
    const tried = await call('POST', '/api/diagrams/stands/ops?dryRun=1', { ops: TEAL })
    expect(tried.status).toBe(200)
    expect(tried.body).toEqual({ ...again.body, dryRun: true })
    expect(tried.body.revision).toBe(made.body.revision)
    expect((await call('POST', '/api/diagrams/stands/ops?dryRun=1', { ops: [] })).body).toMatchObject({ dryRun: true, revision: made.body.revision, results: [] })
  })

  it('answers a batch that changes nothing and is no dry run without the key "dryRun"', async () => {
    await call('POST', '/api/diagrams', { id: 'stood', ops: FLOW })
    const made = await call('POST', '/api/diagrams/stood/ops', { ops: TEAL })
    const again = await call('POST', '/api/diagrams/stood/ops', { ops: TEAL })
    expect(again.status).toBe(200)
    expect(Object.keys(again.body).sort()).toEqual(['changed', 'id', 'keptProperties', 'keptPropertiesCount', 'modified', 'results', 'revision', 'summary', 'warnings'])
    expect([again.body.revision, again.body.results]).toEqual([made.body.revision, made.body.results])
    expect([made.body.changed, again.body.changed]).toEqual([true, false])
    const none = await call('POST', '/api/diagrams/stood/ops', { ops: [] })
    expect(Object.keys(none.body).sort()).toEqual(Object.keys(again.body).sort())
  })
})

describe('GET /api/diagrams/:id/events', () => {
  it('says hello with the revision, then reports every change with who made it', async () => {
    await call('POST', '/api/diagrams', { id: 'live', name: 'Live' })
    const stream = await listen('/api/diagrams/live/events')
    expect(stream.status).toBe(200)
    expect(stream.type).toBe('text/event-stream; charset=utf-8')
    expect(await stream.next()).toEqual({ event: 'hello', data: { id: 'live', revision: 1 } })

    await call('POST', '/api/diagrams/live/ops', { ops: [{ op: 'addShape', label: 'A' }] }, { 'X-Superglass-Client': 'cli' })
    const first = await stream.next()
    expect(first.event).toBe('change')
    expect(first.data).toMatchObject({ id: 'live', kind: 'updated', revision: 2, by: 'cli' })
    expect(typeof first.data.modified).toBe('string')

    // Changes to other diagrams are not this stream's business: of a diagram that was made it hears the news alone.
    await call('POST', '/api/diagrams', { id: 'elsewhere' })
    expect(await stream.next()).toEqual({ event: 'made', data: { id: 'elsewhere', by: 'api' } })
    const { document } = (await call('GET', '/api/diagrams/live')).body
    document.name = 'Live, edited'
    await call('PUT', '/api/diagrams/live', document, { 'X-Superglass-Client': 'browser-abc123' })
    expect((await stream.next()).data).toMatchObject({ kind: 'updated', revision: 3, by: 'browser-abc123' })

    // A change made on disk is reported too.
    const file = path.join(dir, 'live.superglass.json')
    const doc = parseDocument(await readFile(file, 'utf8')).doc
    doc.name = 'Edited on disk'
    await writeFile(file, serializeDocument(doc))
    expect((await stream.next()).data).toMatchObject({ kind: 'updated', revision: 4, by: 'file' })

    await call('DELETE', '/api/diagrams/live')
    expect((await stream.next()).data).toMatchObject({ kind: 'deleted', by: 'api' })
    stream.close()
  })

  it('names who made a change by the header of today’s word, by the earlier one, and by today’s where both are sent', async () => {
    const [todays, earlier] = TECH.header.read.map((head) => `${head}client`)
    await call('POST', '/api/diagrams', { id: 'named', name: 'Named' })
    const stream = await listen('/api/diagrams/named/events')
    await stream.next()
    const madeBy = async (headers: Record<string, string>): Promise<unknown> => {
      await call('POST', '/api/diagrams/named/ops', { ops: [{ op: 'addShape', label: 'A' }] }, headers)
      return (await stream.next()).data.by
    }
    expect(await madeBy({ [todays]: 'todays-script' })).toBe('todays-script')
    expect(await madeBy({ [earlier]: 'earlier-script' })).toBe('earlier-script')
    expect(await madeBy({ [todays]: 'todays-script', [earlier]: 'earlier-script' })).toBe('todays-script')
    stream.close()
  })

  it('has a stream for the whole workspace, and none for a diagram that is not there', async () => {
    const all = await listen('/api/events')
    expect(await all.next()).toEqual({ event: 'hello', data: { api: 1 } })
    await call('POST', '/api/diagrams', { id: 'announced' })
    expect((await all.next()).data).toMatchObject({ id: 'announced', kind: 'created', revision: 1 })
    all.close()
    expect((await call('GET', '/api/diagrams/nope/events')).status).toBe(404)
  })
})

describe('POST /api/diagrams/:id/export', () => {
  beforeAll(exportReady, EXPORT_READY_MS)

  async function exported(id: string, body: unknown) {
    const response = await fetch(`${base}/api/diagrams/${id}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { status: response.status, headers: response.headers, bytes: new Uint8Array(await response.arrayBuffer()) }
  }

  it('answers an export with its renderer and its revision, and the outline with its revision, in the header of every word', async () => {
    const outline = await call('GET', '/api/diagrams/agent-flow/outline')
    const revision = /^"(\d+)"$/.exec(outline.headers.get('etag') ?? '')?.[1]
    expect(revision).toBeDefined()
    expect(TECH.header.read.map((head) => outline.headers.get(`${head}revision`))).toEqual(TECH.header.read.map(() => revision))
    const { headers } = await exported('agent-flow', { format: 'svg' })
    expect(TECH.header.read.map((head) => headers.get(`${head}renderer`))).toEqual(TECH.header.read.map(() => 'node'))
    expect(TECH.header.read.map((head) => headers.get(`${head}revision`))).toEqual(TECH.header.read.map(() => revision))
  })

  it('renders SVG in Node, with the labels and the font inside', async () => {
    const { status, headers, bytes } = await exported('agent-flow', { format: 'svg' })
    expect(status).toBe(200)
    expect(headers.get('content-type')).toBe('image/svg+xml')
    expect(headers.get('content-disposition')).toContain('filename="Agent flow.svg"')
    expect(headers.get('x-superglass-renderer')).toBe('node')
    const svg = new TextDecoder().decode(bytes)
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('Planner')
    expect(svg).toContain('@font-face')
    const plain = new TextDecoder().decode((await exported('agent-flow', { format: 'svg', options: { embedFont: false, background: 'transparent' } })).bytes)
    expect(plain).not.toContain('@font-face')
    expect(plain.length).toBeLessThan(svg.length)
  })

  it('renders PowerPoint in Node', async () => {
    const { status, headers, bytes } = await exported('agent-flow', { format: 'pptx' })
    expect(status).toBe(200)
    expect(headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation')
    expect(headers.get('content-disposition')).toContain('Agent flow.pptx')
    // A .pptx is a zip archive.
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])
    expect(bytes.length).toBeGreaterThan(10_000)
  })

  it('gives the document back as JSON', async () => {
    const { status, headers, bytes } = await exported('agent-flow', { format: 'json' })
    expect(status).toBe(200)
    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get('content-disposition')).toContain('Agent flow.superglass.json')
    expect(parseDocument(new TextDecoder().decode(bytes)).doc.name).toBe('Agent flow')
  })

  it('refuses a format it does not know, with the list of those it does', async () => {
    const response = await call('POST', '/api/diagrams/agent-flow/export', { format: 'bmp' })
    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/"format" must be one of json, svg, pptx, pdf, png, jpeg, webp, mp4, webm, gif, glb, md, yaml; got "bmp"\./)
    expect((await call('POST', '/api/diagrams/nope/export', { format: 'svg' })).status).toBe(404)
    expect((await call('POST', '/api/diagrams/agent-flow/export', { format: 'svg', options: { diagram: 'g9' } })).body.error).toMatch(/is not a sub-diagram/)
  })

  it('says what is missing when a picture is asked for and the web app is not built', async () => {
    const bare = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false })
    try {
      const response = await fetch(`${bare.url}/api/diagrams/agent-flow/export`, { method: 'POST', body: JSON.stringify({ format: 'png' }) })
      expect(response.status).toBe(503)
      expect((await response.json()).error).toMatch(/A png export is rendered by the web app, which has not been built yet\. Run "npm run build"/)
      const page = await fetch(`${bare.url}/`)
      expect(page.status).toBe(503)
      expect(await page.text()).toContain('has not been built yet')
    } finally {
      await bare.close()
    }
  })
})

describe('the web app', () => {
  it('is served at /, and for any page address such as /?doc=<id>', async () => {
    for (const address of ['/', '/?doc=agent-flow', '/some/page']) {
      const response = await fetch(base + address)
      expect(response.status, address).toBe(200)
      expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8')
      expect(response.headers.get('cache-control')).toBe('no-cache')
      // The page is marked, so the app knows a server is behind it, that it keeps extensions and that it reads packs, without asking.
      const marks = ['server', 'extensions', 'packs'].flatMap((mark) => TECH.pageMark.read.map((head) => `<meta name="${head}${mark}" content="1">`))
      expect(await response.text()).toBe(`<!doctype html><html><head>${marks.join('')}<title>Superglass test app</title></head><body></body></html>`)
    }
    const head = await fetch(base, { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
  })

  it('serves assets with their type, and 404 for one that is missing', async () => {
    const asset = await fetch(`${base}/assets/app.js`)
    expect(asset.status).toBe(200)
    expect(asset.headers.get('content-type')).toBe('text/javascript; charset=utf-8')
    expect(asset.headers.get('cache-control')).toContain('immutable')
    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404)
    expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405)
  })

  it('never serves a file from outside the app folder', async () => {
    await writeFile(path.join(root, 'secret.txt'), 'secret')
    for (const address of ['/../secret.txt', '/..%2fsecret.txt', '/assets/..%2f..%2fsecret.txt', '/%2e%2e/secret.txt']) {
      const text = await raw('GET', address)
      expect(text.body, address).not.toContain('secret')
    }
  })
})

/** A request written by hand, for what `fetch` will not send: odd paths and a forged Host header. */
function raw(method: string, pathname: string, headers: Record<string, string> = {}, port = running.port): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path: pathname, headers }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => (body += chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end()
  })
}

describe('errors and limits', () => {
  it('answers with JSON { error } for unknown addresses, wrong methods and bad JSON', async () => {
    const unknown = await call('GET', '/api/nothing')
    expect(unknown.status).toBe(404)
    expect(unknown.body.error).toMatch(/There is no GET \/api\/nothing/)
    const method = await call('DELETE', '/api/diagrams')
    expect(method.status).toBe(405)
    expect(method.headers.get('allow')).toBe('GET, POST')
    const json = await call('POST', '/api/diagrams', '{ "name": ')
    expect(json.status).toBe(400)
    expect(json.body.error).toMatch(/The request body is not valid JSON/)
    expect((await call('GET', '/api/diagrams/%E0%A4%A')).status).toBe(400)
  })

  it('refuses a body over the size limit', async () => {
    const small = await startServer({ dir, port: 0, appDir, maxBody: 2000, watch: false })
    try {
      const response = await fetch(`${small.url}/api/diagrams`, { method: 'POST', body: JSON.stringify({ name: 'x'.repeat(5000) }) })
      expect(response.status).toBe(413)
      expect((await response.json()).error).toMatch(/larger than this server accepts/)
    } finally {
      await small.close()
    }
  })

  it('takes an empty --agent-config as not given, not as the folder it was started in', async () => {
    // As a script passes it when its variable is unset: --agent-config=$CONFIG
    const started = await startServer({ dir, port: 0, appDir, agentConfig: '', watch: false })
    try {
      const response = await fetch(`${started.url}/api/agent/harnesses`)
      expect(response.status).toBe(200)
      expect(((await response.json()) as { configError?: string }).configError).toBeUndefined()
    } finally {
      await started.close()
    }
  })

  it('lets a page of this machine say who asks, and read what an answer says of itself, in the header of every word', async () => {
    const listed = (answer: Answer, header: string): string[] => (answer.headers.get(header) ?? '').toLowerCase().split(', ')
    const preflight = await call('OPTIONS', '/api/diagrams/x', undefined, { Origin: 'http://127.0.0.1:5173', 'Access-Control-Request-Method': 'PUT' })
    expect(listed(preflight, 'access-control-allow-headers')).toEqual(expect.arrayContaining(TECH.header.read.map((head) => `${head}client`)))
    const local = await call('GET', '/api/health', undefined, { Origin: 'http://localhost:5173' })
    const ofAnAnswer = TECH.header.read.flatMap((head) => ['revision', 'renderer', 'said', 'only', 'phase'].map((name) => `${head}${name}`))
    expect(listed(local, 'access-control-expose-headers')).toEqual(expect.arrayContaining(ofAnAnswer))
  })

  it('allows pages on this machine to call it, and no others', async () => {
    const local = await call('GET', '/api/health', undefined, { Origin: 'http://localhost:5173' })
    expect(local.status).toBe(200)
    expect(local.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
    expect(local.headers.get('vary')).toBe('Origin')

    const preflight = await call('OPTIONS', '/api/diagrams/x', undefined, { Origin: 'http://127.0.0.1:5173', 'Access-Control-Request-Method': 'PUT' })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-methods')).toContain('PUT')
    expect(preflight.headers.get('access-control-allow-headers')).toContain('If-Match')

    const foreign = await call('POST', '/api/diagrams', { name: 'From afar' }, { Origin: 'https://example.com' })
    expect(foreign.status).toBe(403)
    expect(foreign.headers.get('access-control-allow-origin')).toBeNull()
    expect((await call('GET', '/api/diagrams/from-afar')).status).toBe(404)
  })

  it('refuses what a page that was not served from this machine loads as a picture, a script or a frame', async () => {
    const loaded = { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'image' }
    const unnamed = await call('GET', '/api/health', undefined, loaded)
    expect(unnamed.status).toBe(403)
    expect(unnamed.body.error).toBe('Requests from a page of another site are not allowed: this API is for pages and programs on this machine.')
    const named = await call('GET', '/api/health', undefined, { ...loaded, Referer: 'https://example.com/page' })
    expect(named.status).toBe(403)
    expect(named.body.error).toBe('Requests from https://example.com are not allowed: this API is for pages and programs on this machine.')

    await call('POST', '/api/diagrams', { id: 'watched' })
    const stream = await fetch(`${base}/api/diagrams/watched/events?client=browser-1`, { headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'script' } })
    await stream.body?.cancel()
    expect(stream.status).toBe(403)
  })

  it('answers what a page of this machine loads under its other name, an address that a person opened, and a program', async () => {
    const otherName = await call('GET', '/api/health', undefined, { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'image', Referer: 'http://localhost:3000/board' })
    expect(otherName.status).toBe(200)
    expect(otherName.headers.get('access-control-allow-origin')).toBeNull()
    expect((await call('GET', '/api/health', undefined, { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'document', Referer: 'https://example.com/' })).status).toBe(200)
    expect((await call('GET', '/api/health', undefined, { 'Sec-Fetch-Site': 'cross-site', Origin: 'http://localhost:5173' })).status).toBe(200)
    expect((await call('GET', '/api/health')).status).toBe(200)
  })

  it('only answers requests addressed to this machine', async () => {
    const forged = await raw('GET', '/api/health', { Host: 'evil.example.com' })
    expect(forged.status).toBe(403)
    expect((await raw('GET', '/api/health', { Host: `localhost:${running.port}` })).status).toBe(200)
  })

  it.each(['//', '/\\', '/\\\\', '//?x'])('answers 400 to the address %s, which cannot be read, and goes on answering', async (address) => {
    const answer = await raw('GET', address)
    expect(answer.status).toBe(400)
    expect(JSON.parse(answer.body)).toEqual({ error: 'The address is not valid: it cannot be read.' })
    expect((await call('GET', '/api/health')).status).toBe(200)
  })

  it('refuses a forged Host before it reads the address', async () => {
    expect((await raw('GET', '//', { Host: 'evil.example.com' })).status).toBe(403)
  })

  it('listens on 127.0.0.1 unless told otherwise', () => {
    expect(running.host).toBe('127.0.0.1')
    expect(running.url).toBe(`http://127.0.0.1:${running.port}`)
  })

  it('refuses a batch whose answers together would be longer than one batch may answer, in earnest and as a dry run: the file is what it was and no page is told', async () => {
    const made = await call('POST', '/api/diagrams', { id: 'long-answers', document: longIdConnectors(2_000) })
    expect(made.status).toBe(201)
    const file = path.join(dir, 'long-answers.superglass.json')
    const written = await readFile(file)
    const stream = await listen('/api/diagrams/long-answers/events')
    expect(await stream.next()).toEqual({ event: 'hello', data: { id: 'long-answers', revision: made.body.revision } })
    // 602 colourings of every connector of this drawing are answered under the bound: the 603rd passes it.
    for (const dry of ['', '?dryRun=1']) {
      const refused = await call('POST', `/api/diagrams/long-answers/ops${dry}`, { ops: coloursOfEveryConnector(603) })
      expect(refused.status).toBe(400)
      expect(refused.body).toEqual({
        error: 'ops[602] (updateWhere): the answers of this batch would be longer than one batch may answer (100,000,000 characters). Send the operations before this one as one batch, and the rest after it. Nothing was changed.',
        opIndex: 602,
        changed: false,
      })
    }
    expect((await readFile(file)).equals(written)).toBe(true)
    // The first thing a page hears after the two refusals is the next change, at the next revision.
    const next = await call('POST', '/api/diagrams/long-answers/ops', { ops: coloursOfEveryConnector(1) })
    expect(next.body.revision).toBe(made.body.revision + 1)
    expect((await stream.next()).data).toMatchObject({ id: 'long-answers', kind: 'updated', revision: made.body.revision + 1 })
    stream.close()
  })
})

describe('a handler that fails in a way nothing foresaw', () => {
  type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

  /** A server of one handler on a free port, closed when the asking is done. */
  async function served<T>(handle: Handler, ask: (port: number) => Promise<T>): Promise<T> {
    const server = createServer(answeringAlways(handle))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      return await ask((server.address() as AddressInfo).port)
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  }

  /** A handler that fails as told the first time it is asked, and answers "fine" from then on. */
  function failingOnce(fail: (res: ServerResponse) => never): Handler {
    let asked = 0
    return async (_req, res) => {
      asked += 1
      if (asked === 1) fail(res)
      res.end('fine')
    }
  }

  it('answers 500 without a word of the failure, says it once in the log, and goes on answering', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const handle = failingOnce(() => {
        throw new Error('a word of the inside')
      })
      const [failed, next] = await served(handle, async (port) => [await raw('GET', '/', {}, port), await raw('GET', '/', {}, port)])
      expect(failed.status).toBe(500)
      expect(JSON.parse(failed.body)).toEqual({ error: 'Something went wrong on the server.' })
      expect(next).toEqual({ status: 200, body: 'fine' })
      expect(logged).toHaveBeenCalledTimes(1)
      expect(logged.mock.calls[0][1]).toEqual(new Error('a word of the inside'))
    } finally {
      logged.mockRestore()
    }
  })

  it('ends the connection when the answer had already begun, and goes on answering', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const handle = failingOnce((res) => {
        res.writeHead(200)
        res.write('half an answer')
        throw new Error('too late for a 500')
      })
      const next = await served(handle, async (port) => {
        await expect(raw('GET', '/', {}, port)).rejects.toThrow()
        return raw('GET', '/', {}, port)
      })
      expect(next).toEqual({ status: 200, body: 'fine' })
      expect(logged).toHaveBeenCalledTimes(1)
    } finally {
      logged.mockRestore()
    }
  })
})

describe('a connector from a shape to itself', () => {
  it('is made by the operation that joins two shapes, said in the answer and kept in the diagram', async () => {
    await call('POST', '/api/diagrams', { id: 'loops', ops: FLOW })
    const { status, body } = await call('POST', '/api/diagrams/loops/ops', { ops: [{ op: 'connect', from: 'Planner', to: 'Planner' }] })
    expect(status).toBe(200)
    expect(body.results).toEqual([
      { op: 'connect', id: 'e3', say: 'Connected "Planner" to itself (e3). Nothing travels round it in a run yet: it is a relation unless its "factory" says a "role" ("flow" for a hand-off, "call" for a call).' },
    ])
    expect((await call('GET', '/api/diagrams/loops')).body.document.edges.e3).toMatchObject({ source: { nodeId: 'n2', side: 'auto' }, target: { nodeId: 'n2', side: 'auto' } })
  })

  it('says its logic by an operation: a dry run changes nothing, the word is kept with what makes a run go round, changed and taken off again', async () => {
    await call('POST', '/api/diagrams', { id: 'whiles', ops: FLOW })
    const before = (await call('GET', '/api/diagrams/whiles')).body
    const loop = [{ op: 'connect', from: 'Planner', to: 'Planner', logic: 'while' }]
    const tried = await call('POST', '/api/diagrams/whiles/ops?dryRun=1', { ops: loop })
    expect(tried.status).toBe(200)
    expect(tried.body.results[0].say).toContain('Connected "Planner" to itself (e3): it says "while". The connector is a hand-off now: work comes round again when "Planner" (n2) ends as ')
    expect((await call('GET', '/api/diagrams/whiles')).body).toEqual(before)

    const made = await call('POST', '/api/diagrams/whiles/ops', { ops: loop })
    expect(made.body.results).toEqual(tried.body.results)
    const edge = async () => (await call('GET', '/api/diagrams/whiles')).body.document.edges.e3
    expect(await edge()).toMatchObject({ logic: 'while', factory: { role: 'flow' } })
    const changed = await call('POST', '/api/diagrams/whiles/ops', { ops: [{ op: 'updateConnector', connector: 'e3', logic: 'recursive' }] })
    expect(changed.body.results[0].say).toContain('Updated e3 ("Planner" to itself): it says "recursive". The connector is a relation again: its hand-off and its "When" (')
    expect(await edge()).toMatchObject({ logic: 'recursive' })
    expect((await edge()).factory).toBeUndefined()
    await call('POST', '/api/diagrams/whiles/ops', { ops: [{ op: 'updateConnector', connector: 'e3', logic: null }] })
    expect(Object.hasOwn(await edge(), 'logic')).toBe(false)

    const refused = await call('POST', '/api/diagrams/whiles/ops', { ops: [{ op: 'updateConnector', connector: 'e1', logic: 'while' }] })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toContain('"logic" cannot be said here: e1 joins two shapes')
  })
})
